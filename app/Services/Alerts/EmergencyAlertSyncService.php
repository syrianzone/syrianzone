<?php

namespace App\Services\Alerts;

use App\Models\EmergencyAlert;
use App\Models\EmergencyAlertSource;
use App\Support\ArabicSearch;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Synchronizes official CAP 1.2 emergency alerts from Syria's ClimWeb RSS feed
 * (and supports offline historical CAP XML imports).
 *
 * Guarantees:
 * - Idempotent deduplication by CAP `identifier`.
 * - Strict filtering of non-Actual / non-Public / Ack / Error messages.
 * - Full version retention across Alert -> Update -> Cancel chains.
 * - Honest source health tracking so upstream outages are never hidden.
 */
final class EmergencyAlertSyncService
{
    public const WRITE_LOCK = 'alerts:ingest';

    public function __construct(private readonly CapDocumentFetcher $fetcher) {}

    /**
     * Run one sync cycle against the official CAP RSS feed.
     *
     * @return array{ok: bool, not_modified: bool, seen: int, ingested: int, updated: int, skipped: int, truncated: int, errors: list<string>, source_status: string}
     */
    public function sync(?string $feedUrl = null, bool $force = false): array
    {
        $timeout = (int) config('alerts.http_timeout_seconds');
        $maxItems = (int) config('alerts.max_items_per_sync');
        $lock = Cache::lock(self::WRITE_LOCK, ($maxItems + 1) * $timeout + 300);
        if (! $lock->get()) {
            return [
                'ok' => false,
                'not_modified' => false,
                'seen' => 0,
                'ingested' => 0,
                'updated' => 0,
                'skipped' => 0,
                'truncated' => 0,
                'errors' => ['Another alert sync or import is running.'],
                'source_status' => app(EmergencyAlertDirectory::class)->syncStatus()['status'],
            ];
        }

        try {
            return $this->syncFeed($feedUrl, $force, $timeout, $maxItems);
        } finally {
            $lock->release();
        }
    }

    private function syncFeed(?string $feedUrl, bool $force, int $timeout, int $maxItems): array
    {
        $sourceKey = (string) config('alerts.source_key', 'climweb_syria');
        $resolvedFeedUrl = $feedUrl ?: (string) config('alerts.feed_url');
        $approvedFeedUrl = EmergencyAlertRules::sourceUrl($resolvedFeedUrl, maxLength: 500);
        $portalUrl = (string) config('alerts.portal_url', 'https://climweb.med.gov.sy/');
        $sourceName = (string) config('alerts.source_name', 'وزارة الطوارئ وإدارة الكوارث');

        $source = EmergencyAlertSource::query()->firstOrCreate(
            ['source_key' => $sourceKey],
            [
                'name' => $sourceName,
                'portal_url' => $portalUrl,
                'feed_url' => $approvedFeedUrl ?? '',
            ],
        );

        $source->last_attempted_at = now();

        if ($approvedFeedUrl === null) {
            $error = 'Feed URL host is not in the configured allowlist.';
            $this->recordFailure($source, $error, null);

            return [
                'ok' => false,
                'not_modified' => false,
                'seen' => 0,
                'ingested' => 0,
                'updated' => 0,
                'skipped' => 0,
                'truncated' => 0,
                'errors' => [$error],
                'source_status' => $source->healthStatus(),
            ];
        }

        if ($source->feed_url !== $approvedFeedUrl) {
            $source->feed_url = $approvedFeedUrl;
            $source->last_etag = null;
            $source->last_modified_header = null;
        }
        $useValidators = ! $force && $source->last_error === null;
        $headers = [
            'Accept' => 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
        ];

        if ($useValidators && $source->last_etag) {
            $headers['If-None-Match'] = $source->last_etag;
        }
        if ($useValidators && $source->last_modified_header) {
            $headers['If-Modified-Since'] = $source->last_modified_header;
        }

        try {
            $response = $this->fetcher->fetch($approvedFeedUrl, $timeout, $headers);
        } catch (\Throwable $e) {
            $this->recordFailure($source, $e->getMessage(), null);

            return [
                'ok' => false,
                'not_modified' => false,
                'seen' => 0,
                'ingested' => 0,
                'updated' => 0,
                'skipped' => 0,
                'truncated' => 0,
                'errors' => [$e->getMessage()],
                'source_status' => $source->healthStatus(),
            ];
        }

        $statusCode = $response->status();
        $source->last_http_status = $statusCode;

        if ($statusCode === 304 && (isset($headers['If-None-Match']) || isset($headers['If-Modified-Since']))) {
            $source->last_succeeded_at = now();
            $source->consecutive_failures = 0;
            $source->last_error = null;
            $source->save();

            return [
                'ok' => true,
                'not_modified' => true,
                'seen' => 0,
                'ingested' => 0,
                'updated' => 0,
                'skipped' => 0,
                'truncated' => 0,
                'errors' => [],
                'source_status' => $source->healthStatus(),
            ];
        }

        if (! $response->successful()) {
            $error = "Feed HTTP {$statusCode}";
            $this->recordFailure($source, $error, $statusCode);

            return [
                'ok' => false,
                'not_modified' => false,
                'seen' => 0,
                'ingested' => 0,
                'updated' => 0,
                'skipped' => 0,
                'truncated' => 0,
                'errors' => [$error],
                'source_status' => $source->healthStatus(),
            ];
        }

        try {
            $rssItems = CapParser::parseRss($response->body());
        } catch (\Throwable $e) {
            $this->recordFailure($source, $e->getMessage(), $statusCode);

            return [
                'ok' => false,
                'not_modified' => false,
                'seen' => 0,
                'ingested' => 0,
                'updated' => 0,
                'skipped' => 0,
                'truncated' => 0,
                'errors' => [$e->getMessage()],
                'source_status' => $source->healthStatus(),
            ];
        }

        $orderedItems = array_reverse(array_slice($rssItems, 0, $maxItems));
        $seen = count($rssItems);
        $truncated = max(0, $seen - count($orderedItems));
        $skipped = $truncated;
        $errors = [];
        $documents = [];

        if ($truncated > 0) {
            Log::warning('Emergency alerts feed exceeded max_items_per_sync; processing newest items only.', [
                'source_key' => $sourceKey,
                'seen' => $seen,
                'limit' => $maxItems,
                'truncated' => $truncated,
            ]);
        }

        foreach ($orderedItems as $item) {
            $link = $item['link'];

            if (EmergencyAlertRules::sourceUrl($link, maxLength: 500) === null) {
                $skipped++;
                $errors[] = 'Skipped an RSS document outside the HTTPS allowlist.';

                continue;
            }

            try {
                $capResponse = $this->fetcher->fetch($link, $timeout, [
                    'Accept' => 'application/xml, text/xml;q=0.9, */*;q=0.8',
                ]);
            } catch (\Throwable $e) {
                $errors[] = "{$link}: {$e->getMessage()}";

                continue;
            }

            if (! $capResponse->successful()) {
                $errors[] = "{$link}: HTTP {$capResponse->status()}";

                continue;
            }

            $documents[] = [$capResponse->body(), $link, $item['guid']];
        }

        try {
            [$ingested, $updated, $ignored, $publicationErrors] = $this->publishDocuments($documents, $sourceKey, $force);
            $skipped += $ignored;
            $errors = [...$errors, ...$publicationErrors];
        } catch (\Throwable $e) {
            report($e);
            $ingested = 0;
            $updated = 0;
            $errors[] = 'Could not publish the CAP batch.';
        }

        $source->last_items_seen = $seen;
        $source->last_items_ingested = $ingested + $updated;
        $source->last_items_skipped = $skipped;
        $ok = $errors === [];
        if ($ok) {
            $source->last_succeeded_at = now();
            $source->consecutive_failures = 0;
            $source->last_error = null;
            $source->last_etag = $this->headerValue($response->header('ETag'));
            $source->last_modified_header = $this->headerValue($response->header('Last-Modified'));
            $source->save();
        } else {
            $source->last_etag = null;
            $source->last_modified_header = null;
            $this->recordFailure($source, implode('; ', array_slice($errors, 0, 5)), $statusCode);
        }
        EmergencyAlertDirectory::purgePublicCache();

        return [
            'ok' => $ok,
            'not_modified' => false,
            'seen' => $seen,
            'ingested' => $ingested,
            'updated' => $updated,
            'skipped' => $skipped,
            'truncated' => $truncated,
            'errors' => $errors,
            'source_status' => $source->healthStatus(),
        ];
    }

    /**
     * Publish warnings and their reconciled lifecycles in one transaction.
     *
     * @param  list<array{string, string, ?string}>  $documents
     * @return array{int, int, int, list<string>}
     */
    private function publishDocuments(array $documents, string $sourceKey, bool $force): array
    {
        return DB::transaction(function () use ($documents, $sourceKey, $force): array {
            $ingested = 0;
            $updated = 0;
            $skipped = 0;
            $errors = [];
            foreach ($documents as [$xml, $link, $guid]) {
                $result = $this->ingestCapXml($xml, $link, $guid, $sourceKey);
                $reason = (string) $result['reason'];
                if ($result['action'] === 'created') {
                    $ingested++;
                } elseif ($result['action'] === 'updated') {
                    $updated++;
                } elseif ($result['action'] === 'skipped' || self::isNonPublicMessage($reason)) {
                    $skipped++;
                } else {
                    $errors[] = "{$link}: {$reason}";
                }
            }
            if ($force || $ingested + $updated > 0) {
                $this->reconcileChains();
            }

            return [$ingested, $updated, $skipped, $errors];
        });
    }

    private static function isNonPublicMessage(string $reason): bool
    {
        return in_array(strtolower($reason), [
            'non_actual_status:exercise', 'non_actual_status:system',
            'non_actual_status:test', 'non_actual_status:draft',
            'non_public_scope:restricted', 'non_public_scope:private',
            'unsupported_msg_type:ack', 'unsupported_msg_type:error',
        ], true);
    }

    /**
     * Ingest a single CAP 1.2 XML string (used by both live RSS sync and offline historical imports).
     *
     * @return array{action: 'created'|'updated'|'skipped'|'rejected', identifier: string|null, slug: string|null, reason: string|null}
     */
    public function ingestCapXml(
        string $xml,
        ?string $sourceXmlUrl = null,
        ?string $sourceGuid = null,
        ?string $sourceKey = null,
        bool $reconcileImmediately = false,
    ): array {
        if ($reconcileImmediately) {
            $result = DB::transaction(function () use ($xml, $sourceXmlUrl, $sourceGuid, $sourceKey): array {
                $result = $this->ingestCapXml($xml, $sourceXmlUrl, $sourceGuid, $sourceKey);
                if (in_array($result['action'], ['created', 'updated'], true)) {
                    $this->reconcileChains();
                }

                return $result;
            });
            if (in_array($result['action'], ['created', 'updated'], true)) {
                EmergencyAlertDirectory::purgePublicCache();
            }

            return $result;
        }

        $parsed = CapParser::parseAlert($xml);
        if (! $parsed['accepted']) {
            return [
                'action' => 'rejected',
                'identifier' => $parsed['identifier'] ?? null,
                'slug' => null,
                'reason' => $parsed['reason'] ?? 'rejected',
            ];
        }

        $data = $parsed['data'];
        $identifier = (string) $data['identifier'];
        $contentHash = hash('sha256', trim($xml));
        $resolvedSourceKey = $sourceKey ?? (string) config('alerts.source_key', 'climweb_syria');

        $existing = EmergencyAlert::query()->where('identifier', $identifier)->first();
        if ($existing !== null && $existing->sender !== $data['sender']) {
            return [
                'action' => 'rejected',
                'identifier' => $identifier,
                'slug' => null,
                'reason' => 'identifier_already_used_by_another_sender',
            ];
        }
        $slug = $existing?->slug ?? self::slugFor($identifier, $data['sent_at']);
        $searchFold = ArabicSearch::fold(implode(' ', array_filter([
            $data['headline'],
            $data['event'],
            $data['area_summary'],
            $data['sender_name'],
            $data['audience'],
            $data['description'],
            $data['instruction'],
            ...array_column($data['info_blocks'], 'headline'),
            ...array_column($data['info_blocks'], 'description'),
            ...array_column($data['info_blocks'], 'instruction'),
        ])));

        $payload = [
            'slug' => $slug,
            'identifier' => $identifier,
            'source_key' => $resolvedSourceKey,
            'source_guid' => $sourceGuid !== null && mb_strlen($sourceGuid) <= 255
                ? $sourceGuid : ($existing?->source_guid ?? $identifier),
            'source_xml_url' => EmergencyAlertRules::sourceUrl($sourceXmlUrl, maxLength: 500) ?? $existing?->source_xml_url,
            'source_web_url' => $data['source_web_url'],
            'content_hash' => $contentHash,
            'chain_key' => $existing?->chain_key ?? $identifier,
            'sender' => $data['sender'],
            'sender_name' => $data['sender_name'],
            'sent_at' => $data['sent_at'],
            'status' => $data['status'],
            'msg_type' => $data['msg_type'],
            'scope' => $data['scope'],
            'references_raw' => $data['references_raw'],
            'referenced_identifiers' => $data['referenced_identifiers'],
            'language' => $data['language'],
            'info_blocks' => $data['info_blocks'],
            'category' => $data['category'],
            'categories' => $data['categories'],
            'event' => $data['event'],
            'event_code' => $data['event_code'],
            'response_types' => $data['response_types'],
            'urgency' => $data['urgency'],
            'severity' => $data['severity'],
            'certainty' => $data['certainty'],
            'audience' => $data['audience'],
            'headline' => $data['headline'],
            'description' => $data['description'],
            'instruction' => $data['instruction'],
            'contact' => $data['contact'],
            'effective_at' => $data['effective_at'],
            'onset_at' => $data['onset_at'],
            'expires_at' => $data['expires_at'],
            'areas' => $data['areas'],
            'geojson' => $data['geojson'],
            'governorates' => $data['governorates'],
            'is_nationwide' => $data['is_nationwide'],
            'area_summary' => $data['area_summary'],
            'centroid_lat' => $data['centroid_lat'],
            'centroid_lng' => $data['centroid_lng'],
            'bbox' => $data['bbox'],
            'raw_xml' => trim($xml),
            'search_fold' => $searchFold,
        ];

        if ($existing !== null) {
            $existing->fill($payload);
            if (! $existing->isDirty()) {
                return [
                    'action' => 'skipped',
                    'identifier' => $identifier,
                    'slug' => $slug,
                    'reason' => 'unchanged',
                ];
            }
            $existing->ingested_at = now();
            $existing->save();
            $action = 'updated';
        } else {
            EmergencyAlert::query()->create($payload + ['ingested_at' => now()]);
            $action = 'created';
        }

        return [
            'action' => $action,
            'identifier' => $identifier,
            'slug' => $slug,
            'reason' => null,
        ];
    }

    /**
     * Reconcile timelines and lifecycle transitions from the CAP references.
     * A timeline can have multiple branches. Only a referenced message is
     * superseded or cancelled, even when it shares a timeline with others.
     */
    public function reconcileChains(): void
    {
        $alerts = EmergencyAlert::publicActual()
            ->select([
                'id', 'identifier', 'sender', 'sent_at', 'msg_type', 'references_raw',
                'chain_key', 'superseded_by_id', 'cancelled_by_id', 'is_latest_in_chain',
            ])
            ->orderBy('sent_at')
            ->orderBy('id')
            ->get();
        $byIdentifier = $alerts->keyBy('identifier');

        $parents = [];
        foreach ($alerts as $alert) {
            $parents[$alert->id] = $alert->id;
        }

        $find = static function (int $id) use (&$parents): int {
            while ($parents[$id] !== $id) {
                $parents[$id] = $parents[$parents[$id]];
                $id = $parents[$id];
            }

            return $id;
        };

        $supersededBy = [];
        $cancelledBy = [];
        foreach ($alerts as $alert) {
            if ($alert->msg_type === EmergencyAlert::MSG_ALERT) {
                continue;
            }

            foreach (CapParser::parseReferences($alert->references_raw) as $reference) {
                $target = $byIdentifier->get($reference['identifier']);
                if ($target === null || $target->id === $alert->id
                    || $target->sender !== $reference['sender']
                    || $target->sent_at->getTimestamp() !== $reference['sent']->getTimestamp()
                    || $target->sent_at->gt($alert->sent_at)) {
                    continue;
                }

                $parents[$find($target->id)] = $find($alert->id);
                if ($alert->msg_type === EmergencyAlert::MSG_CANCEL) {
                    $cancelledBy[$target->id] = $alert->id;
                } else {
                    $supersededBy[$target->id] = $alert->id;
                }
            }
        }

        DB::transaction(function () use ($alerts, $find, $supersededBy, $cancelledBy): void {
            $canonicalKeys = [];
            foreach ($alerts as $alert) {
                $root = $find($alert->id);
                $canonicalKey = $canonicalKeys[$root] ??= $alert->identifier;
                $supersededById = $supersededBy[$alert->id] ?? null;
                $cancelledById = $cancelledBy[$alert->id] ?? null;
                $isLatest = $supersededById === null && $cancelledById === null;

                $alert->fill([
                    'chain_key' => $canonicalKey,
                    'superseded_by_id' => $supersededById,
                    'cancelled_by_id' => $cancelledById,
                    'is_latest_in_chain' => $isLatest,
                ]);
                if ($alert->isDirty()) {
                    $alert->save();
                }
            }
        });
    }

    /**
     * Generate a deterministic, URL-safe ASCII slug (`YYYY-MM-DD-<8-char-hash>`).
     */
    public static function slugFor(string $identifier, ?Carbon $sentAt = null): string
    {
        $date = ($sentAt ?? now())->copy()->timezone('Asia/Damascus')->format('Y-m-d');
        $shortHash = substr(hash('sha256', $identifier), 0, 8);

        return "{$date}-{$shortHash}";
    }

    private function recordFailure(EmergencyAlertSource $source, string $error, ?int $httpStatus): void
    {
        $source->last_failed_at = now();
        $source->consecutive_failures = ((int) $source->consecutive_failures) + 1;
        $source->last_http_status = $httpStatus;
        $source->last_error = mb_substr($error, 0, 1000);
        $source->save();
    }

    private function headerValue(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed !== '' ? mb_substr($trimmed, 0, 255) : null;
    }
}
