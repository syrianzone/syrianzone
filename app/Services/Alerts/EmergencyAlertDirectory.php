<?php

namespace App\Services\Alerts;

use App\Models\EmergencyAlert;
use App\Models\EmergencyAlertSource;
use App\Services\Edge\CloudflareEdgePurge;
use App\Support\ApiDocs\FreeFormJson;
use App\Support\ArabicSearch;
use Illuminate\Support\Carbon;

/**
 * Single public read-only reader for the Early Warning & Emergency Alerts system.
 * Both Inertia pages, the JSON API, and SEO/OG resolvers read from here so they
 * never disagree on lifecycle status, ordering, or sync health.
 */
final class EmergencyAlertDirectory
{
    public static function purgePublicCache(): void
    {
        CloudflareEdgePurge::purgePaths(['/alerts', '/api/v1/alerts', '/api/v1/alerts/active']);
    }

    /**
     * Compact active & upcoming payload for the homepage banner and live widgets.
     *
     * @return array{active_count: int, upcoming_count: int, total_current: int, highest_severity: string|null, alerts: list<array{slug: string, identifier: string, headline: string, event: string, category: string, severity: string, urgency: string, certainty: string, msg_type: string, lifecycle_status: string, sender_name: string, area_summary: string|null, governorates: list<string>, is_nationwide: bool, bbox: list<float>|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null, instruction_excerpt: string|null}>, sync: array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}}
     */
    public function activeBannerPayload(?Carbon $now = null): array
    {
        $now = ($now ?? now())->copy()->utc();
        $rows = EmergencyAlert::publicActual()
            ->where('is_latest_in_chain', true)
            ->whereIn('msg_type', [EmergencyAlert::MSG_ALERT, EmergencyAlert::MSG_UPDATE])
            ->where(function ($query) use ($now): void {
                $query->where('expires_at', '>', $now)
                    ->orWhere(fn ($query) => $query->whereNull('expires_at')
                        ->where('sent_at', '>', $now->copy()->subHours(72)));
            })
            ->get([
                'slug', 'identifier', 'headline', 'event', 'category', 'severity',
                'urgency', 'certainty', 'msg_type', 'cancelled_by_id', 'superseded_by_id',
                'sender_name', 'area_summary', 'governorates', 'is_nationwide', 'bbox',
                'sent_at', 'effective_at', 'onset_at', 'expires_at', 'instruction',
            ]);

        $current = [];
        $activeCount = 0;
        $upcomingCount = 0;

        foreach ($rows as $alert) {
            $lifecycle = $alert->lifecycleStatus($now);
            if ($lifecycle !== EmergencyAlert::LIFECYCLE_ACTIVE && $lifecycle !== EmergencyAlert::LIFECYCLE_UPCOMING) {
                continue;
            }

            if ($lifecycle === EmergencyAlert::LIFECYCLE_ACTIVE) {
                $activeCount++;
            } else {
                $upcomingCount++;
            }

            $current[] = $alert;
        }

        // Order: active before upcoming, highest severity first, newest sent first.
        usort($current, static function (EmergencyAlert $a, EmergencyAlert $b) use ($now): int {
            $aActive = $a->lifecycleStatus($now) === EmergencyAlert::LIFECYCLE_ACTIVE ? 0 : 1;
            $bActive = $b->lifecycleStatus($now) === EmergencyAlert::LIFECYCLE_ACTIVE ? 0 : 1;

            return [$aActive, -$a->severityRank(), -($a->sent_at?->getTimestamp() ?? 0)]
                <=> [$bActive, -$b->severityRank(), -($b->sent_at?->getTimestamp() ?? 0)];
        });

        $highestSeverity = null;
        $bestRank = -1;
        foreach ($current as $alert) {
            if ($alert->severityRank() > $bestRank) {
                $bestRank = $alert->severityRank();
                $highestSeverity = $alert->severity;
            }
        }

        $items = array_map(
            static fn (EmergencyAlert $alert): array => [
                'slug' => $alert->slug,
                'identifier' => $alert->identifier,
                'headline' => $alert->headline,
                'event' => $alert->event,
                'category' => $alert->category,
                'severity' => $alert->severity,
                'urgency' => $alert->urgency,
                'certainty' => $alert->certainty,
                'msg_type' => $alert->msg_type,
                'lifecycle_status' => $alert->lifecycleStatus($now),
                'sender_name' => $alert->sender_name ?: (string) config('alerts.source_name'),
                'area_summary' => $alert->area_summary,
                'governorates' => is_array($alert->governorates) ? array_values($alert->governorates) : [],
                'is_nationwide' => (bool) $alert->is_nationwide,
                'bbox' => self::normalizeBbox($alert->bbox),
                'sent_at' => $alert->sent_at->toIso8601String(),
                'effective_at' => $alert->effective_at?->toIso8601String(),
                'onset_at' => $alert->onset_at?->toIso8601String(),
                'expires_at' => $alert->expires_at?->toIso8601String(),
                'instruction_excerpt' => self::excerpt($alert->instruction, 160),
            ],
            $current,
        );

        return [
            'active_count' => $activeCount,
            'upcoming_count' => $upcomingCount,
            'total_current' => count($items),
            'highest_severity' => $highestSeverity,
            'alerts' => $items,
            'sync' => $this->syncStatus($now),
        ];
    }

    /**
     * Full queryable directory payload for `/alerts` and `GET /api/v1/alerts`.
     *
     * @param  array{scope?: string|null, severity?: string|null, category?: string|null, governorate?: string|null, status?: string|null, from?: string|null, to?: string|null, q?: string|null, include_superseded?: bool|null}  $filters
     * @return array{alerts: list<array{slug: string, identifier: string, chain_key: string, is_latest_in_chain: bool, version_count: int, msg_type: string, lifecycle_status: string, category: string, categories: list<string>, event: string, event_code: string|null, severity: string, urgency: string, certainty: string, headline: string, description: string|null, instruction: string|null, audience: string|null, sender_name: string, area_summary: string|null, governorates: list<string>, is_nationwide: bool, centroid_lat: float|null, centroid_lng: float|null, bbox: list<float>|null, geojson: FreeFormJson|null, source_web_url: string|null, source_xml_url: string|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null}>, counts: array{active: int, upcoming: int, expired: int, cancelled: int, archive: int, total: int}, sync: array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}}
     */
    public function list(array $filters = [], ?Carbon $now = null): array
    {
        $now ??= now();
        $rows = $this->allAlertModels();

        // Count versions per chain so cards can show "تحديثان" / "3 إصدارات".
        $chainCounts = [];
        foreach ($rows as $row) {
            $chainCounts[$row->chain_key] = ($chainCounts[$row->chain_key] ?? 0) + 1;
        }

        // Default: hide superseded intermediate revisions from top-level lists (they remain
        // accessible in each alert's timeline and permanent detail page), unless requested.
        $includeSuperseded = (bool) ($filters['include_superseded'] ?? false)
            || ($filters['status'] ?? null) === EmergencyAlert::LIFECYCLE_SUPERSEDED;

        $counts = [
            'active' => 0,
            'upcoming' => 0,
            'expired' => 0,
            'cancelled' => 0,
            'archive' => 0,
            'total' => 0,
        ];

        $candidates = [];
        foreach ($rows as $alert) {
            $lifecycle = $alert->lifecycleStatus($now);

            if ($alert->is_latest_in_chain) {
                $counts['total']++;
                if ($lifecycle === EmergencyAlert::LIFECYCLE_ACTIVE) {
                    $counts['active']++;
                } elseif ($lifecycle === EmergencyAlert::LIFECYCLE_UPCOMING) {
                    $counts['upcoming']++;
                } elseif ($lifecycle === EmergencyAlert::LIFECYCLE_CANCELLED) {
                    $counts['cancelled']++;
                    $counts['archive']++;
                } else {
                    $counts['expired']++;
                    $counts['archive']++;
                }
            }

            if (! $includeSuperseded && ! $alert->is_latest_in_chain) {
                continue;
            }

            $candidates[] = ['alert' => $alert, 'lifecycle' => $lifecycle];
        }

        $scope = $filters['scope'] ?? 'all';
        $severity = $filters['severity'] ?? null;
        $category = $filters['category'] ?? null;
        $governorate = $filters['governorate'] ?? null;
        $statusFilter = $filters['status'] ?? null;
        $fromDate = $filters['from'] ?? null;
        $toDate = $filters['to'] ?? null;
        $needle = ArabicSearch::fold((string) ($filters['q'] ?? ''));

        $filtered = array_values(array_filter($candidates, static function (array $entry) use (
            $scope,
            $severity,
            $category,
            $governorate,
            $statusFilter,
            $fromDate,
            $toDate,
            $needle,
        ): bool {
            /** @var EmergencyAlert $alert */
            $alert = $entry['alert'];
            $lifecycle = $entry['lifecycle'];

            if ($scope === 'active' && ! in_array($lifecycle, [EmergencyAlert::LIFECYCLE_ACTIVE, EmergencyAlert::LIFECYCLE_UPCOMING], true)) {
                return false;
            }
            if ($scope === 'archive' && in_array($lifecycle, [EmergencyAlert::LIFECYCLE_ACTIVE, EmergencyAlert::LIFECYCLE_UPCOMING], true)) {
                return false;
            }

            if ($statusFilter !== null && $lifecycle !== $statusFilter) {
                return false;
            }

            if ($severity !== null && $alert->severity !== $severity) {
                return false;
            }

            if ($category !== null) {
                $cats = is_array($alert->categories) ? $alert->categories : [$alert->category];
                if ($alert->category !== $category && ! in_array($category, $cats, true)) {
                    return false;
                }
            }

            if ($governorate !== null) {
                $govs = is_array($alert->governorates) ? $alert->governorates : [];
                if ($governorate === 'nationwide') {
                    if (! $alert->is_nationwide) {
                        return false;
                    }
                } elseif (! in_array($governorate, $govs, true) && ! $alert->is_nationwide) {
                    return false;
                }
            }

            $sentDamascusDate = $alert->sent_at->copy()->timezone('Asia/Damascus')->toDateString();
            if ($fromDate !== null && $sentDamascusDate < $fromDate) {
                return false;
            }
            if ($toDate !== null && $sentDamascusDate > $toDate) {
                return false;
            }

            if ($needle !== '') {
                $haystack = $alert->search_fold ?: ArabicSearch::fold(implode(' ', array_filter([
                    $alert->headline,
                    $alert->event,
                    $alert->area_summary,
                    $alert->description,
                    $alert->instruction,
                ])));
                if (! str_contains($haystack, $needle)) {
                    return false;
                }
            }

            return true;
        }));

        // Order: active -> upcoming -> archive; within active/upcoming sort by severity desc then sent desc;
        // within archive sort by sent desc.
        usort($filtered, static function (array $a, array $b): int {
            $bucket = static fn (string $l): int => match ($l) {
                EmergencyAlert::LIFECYCLE_ACTIVE => 0,
                EmergencyAlert::LIFECYCLE_UPCOMING => 1,
                default => 2,
            };

            $ba = $bucket($a['lifecycle']);
            $bb = $bucket($b['lifecycle']);
            if ($ba !== $bb) {
                return $ba <=> $bb;
            }

            /** @var EmergencyAlert $aa */
            $aa = $a['alert'];
            /** @var EmergencyAlert $ab */
            $ab = $b['alert'];

            if ($ba < 2) {
                return [-$aa->severityRank(), -($aa->sent_at?->getTimestamp() ?? 0), -$aa->id]
                    <=> [-$ab->severityRank(), -($ab->sent_at?->getTimestamp() ?? 0), -$ab->id];
            }

            return [-($aa->sent_at?->getTimestamp() ?? 0), -$aa->id]
                <=> [-($ab->sent_at?->getTimestamp() ?? 0), -$ab->id];
        });

        $serialized = array_map(
            static fn (array $entry): array => self::serializeSummary(
                $entry['alert'],
                $entry['lifecycle'],
                $chainCounts[$entry['alert']->chain_key] ?? 1,
            ),
            $filtered,
        );

        return [
            'alerts' => $serialized,
            'counts' => $counts,
            'sync' => $this->syncStatus($now),
        ];
    }

    /**
     * Full detail payload for `/alerts/{slug}` and `GET /api/v1/alerts/{slug}`.
     *
     * @return array{alert: array{slug: string, identifier: string, chain_key: string, is_latest_in_chain: bool, version_count: int, msg_type: string, lifecycle_status: string, category: string, categories: list<string>, event: string, event_code: string|null, response_types: list<string>, severity: string, urgency: string, certainty: string, headline: string, description: string|null, instruction: string|null, audience: string|null, sender: string, sender_name: string, contact: string|null, area_summary: string|null, areas: list<array{desc: string, polygon_count: int, circles: list<array{lat: float, lng: float, radius_km: float}>, geocodes: list<array{name: string, value: string}>}>, governorates: list<string>, is_nationwide: bool, centroid_lat: float|null, centroid_lng: float|null, bbox: list<float>|null, geojson: FreeFormJson|null, source_web_url: string|null, source_xml_url: string|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null, latest_version_slug: string|null, cancelled_by_slug: string|null}, timeline: list<array{slug: string, identifier: string, msg_type: string, lifecycle_status: string, severity: string, urgency: string, headline: string, area_summary: string|null, sent_at: string, expires_at: string|null, is_current_view: bool, is_latest: bool}>, sync: array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}}|null
     */
    public function show(string $slug, ?Carbon $now = null): ?array
    {
        $now ??= now();
        $alert = EmergencyAlert::publicActual()
            ->where('slug', $slug)
            ->first();

        if ($alert === null) {
            return null;
        }

        $chain = EmergencyAlert::publicActual()
            ->where('chain_key', $alert->chain_key)
            ->orderBy('sent_at')
            ->orderBy('id')
            ->get(['id', 'slug', 'identifier', 'msg_type', 'severity', 'urgency', 'headline',
                'area_summary', 'sent_at', 'expires_at', 'effective_at', 'onset_at',
                'cancelled_by_id', 'superseded_by_id', 'is_latest_in_chain']);

        $versions = $chain->keyBy('id');
        $cancelledBy = $versions->get($alert->cancelled_by_id);
        $latest = $alert;
        $visited = [$alert->id => true];
        while ($next = $versions->get($latest->cancelled_by_id ?? $latest->superseded_by_id)) {
            if (isset($visited[$next->id])) {
                break;
            }
            $visited[$next->id] = true;
            $latest = $next;
        }

        $timeline = $chain->map(static fn (EmergencyAlert $version): array => [
            'slug' => $version->slug,
            'identifier' => $version->identifier,
            'msg_type' => $version->msg_type,
            'lifecycle_status' => $version->lifecycleStatus($now),
            'severity' => $version->severity,
            'urgency' => $version->urgency,
            'headline' => $version->headline,
            'area_summary' => $version->area_summary,
            'sent_at' => $version->sent_at->toIso8601String(),
            'expires_at' => $version->expires_at?->toIso8601String(),
            'is_current_view' => $version->id === $alert->id,
            'is_latest' => $version->is_latest_in_chain,
        ])->values()->all();

        $lifecycle = $alert->lifecycleStatus($now);

        return [
            'alert' => [
                'slug' => $alert->slug,
                'identifier' => $alert->identifier,
                'chain_key' => $alert->chain_key,
                'is_latest_in_chain' => (bool) $alert->is_latest_in_chain,
                'version_count' => $chain->count(),
                'msg_type' => $alert->msg_type,
                'lifecycle_status' => $lifecycle,
                'category' => $alert->category,
                'categories' => is_array($alert->categories) ? array_values($alert->categories) : [$alert->category],
                'event' => $alert->event,
                'event_code' => $alert->event_code,
                'response_types' => is_array($alert->response_types) ? array_values($alert->response_types) : [],
                'severity' => $alert->severity,
                'urgency' => $alert->urgency,
                'certainty' => $alert->certainty,
                'headline' => $alert->headline,
                'description' => $alert->description,
                'instruction' => $alert->instruction,
                'audience' => $alert->audience,
                'sender' => $alert->sender,
                'sender_name' => $alert->sender_name ?: (string) config('alerts.source_name'),
                'contact' => $alert->contact,
                'area_summary' => $alert->area_summary,
                'areas' => self::normalizeAreas($alert->areas),
                'governorates' => is_array($alert->governorates) ? array_values($alert->governorates) : [],
                'is_nationwide' => (bool) $alert->is_nationwide,
                'centroid_lat' => $alert->centroid_lat,
                'centroid_lng' => $alert->centroid_lng,
                'bbox' => self::normalizeBbox($alert->bbox),
                'geojson' => is_array($alert->geojson) ? $alert->geojson : null,
                'source_web_url' => EmergencyAlertRules::sourceUrl($alert->source_web_url),
                'source_xml_url' => EmergencyAlertRules::sourceUrl($alert->source_xml_url, maxLength: 500),
                'sent_at' => $alert->sent_at->toIso8601String(),
                'effective_at' => $alert->effective_at?->toIso8601String(),
                'onset_at' => $alert->onset_at?->toIso8601String(),
                'expires_at' => $alert->expires_at?->toIso8601String(),
                'latest_version_slug' => $latest->id !== $alert->id ? $latest->slug : null,
                'cancelled_by_slug' => $cancelledBy?->slug,
            ],
            'timeline' => $timeline,
            'sync' => $this->syncStatus($now),
        ];
    }

    /**
     * @return array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}
     */
    public function syncStatus(?Carbon $now = null): array
    {
        $sourceKey = (string) config('alerts.source_key', 'climweb_syria');
        $source = EmergencyAlertSource::query()->where('source_key', $sourceKey)->first();

        return $source !== null
            ? $source->toPublicStatus($now)
            : EmergencyAlertSource::defaultPublicStatus();
    }

    /**
     * @return list<EmergencyAlert>
     */
    private function allAlertModels(): array
    {
        return EmergencyAlert::publicActual()
            ->select([
                'id', 'slug', 'identifier', 'chain_key', 'superseded_by_id', 'cancelled_by_id',
                'is_latest_in_chain', 'sender', 'sender_name', 'sent_at', 'status', 'msg_type',
                'scope', 'category', 'categories', 'event', 'event_code', 'urgency', 'severity',
                'certainty', 'audience', 'headline', 'description', 'instruction', 'area_summary',
                'governorates', 'is_nationwide', 'centroid_lat', 'centroid_lng', 'bbox', 'geojson',
                'source_web_url', 'source_xml_url', 'effective_at', 'onset_at', 'expires_at',
                'search_fold', 'updated_at',
            ])
            ->orderByDesc('sent_at')
            ->orderByDesc('id')
            ->get()
            ->all();
    }

    /**
     * @return array{slug: string, identifier: string, chain_key: string, is_latest_in_chain: bool, version_count: int, msg_type: string, lifecycle_status: string, category: string, categories: list<string>, event: string, event_code: string|null, severity: string, urgency: string, certainty: string, headline: string, description: string|null, instruction: string|null, audience: string|null, sender_name: string, area_summary: string|null, governorates: list<string>, is_nationwide: bool, centroid_lat: float|null, centroid_lng: float|null, bbox: list<float>|null, geojson: array<string, mixed>|null, source_web_url: string|null, source_xml_url: string|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null}
     */
    private static function serializeSummary(EmergencyAlert $alert, string $lifecycle, int $versionCount): array
    {
        return [
            'slug' => $alert->slug,
            'identifier' => $alert->identifier,
            'chain_key' => $alert->chain_key,
            'is_latest_in_chain' => (bool) $alert->is_latest_in_chain,
            'version_count' => $versionCount,
            'msg_type' => $alert->msg_type,
            'lifecycle_status' => $lifecycle,
            'category' => $alert->category,
            'categories' => is_array($alert->categories) ? array_values($alert->categories) : [$alert->category],
            'event' => $alert->event,
            'event_code' => $alert->event_code,
            'severity' => $alert->severity,
            'urgency' => $alert->urgency,
            'certainty' => $alert->certainty,
            'headline' => $alert->headline,
            'description' => $alert->description,
            'instruction' => $alert->instruction,
            'audience' => $alert->audience,
            'sender_name' => $alert->sender_name ?: (string) config('alerts.source_name'),
            'area_summary' => $alert->area_summary,
            'governorates' => is_array($alert->governorates) ? array_values($alert->governorates) : [],
            'is_nationwide' => (bool) $alert->is_nationwide,
            'centroid_lat' => $alert->centroid_lat,
            'centroid_lng' => $alert->centroid_lng,
            'bbox' => self::normalizeBbox($alert->bbox),
            'geojson' => is_array($alert->geojson) ? $alert->geojson : null,
            'source_web_url' => EmergencyAlertRules::sourceUrl($alert->source_web_url),
            'source_xml_url' => EmergencyAlertRules::sourceUrl($alert->source_xml_url, maxLength: 500),
            'sent_at' => $alert->sent_at->toIso8601String(),
            'effective_at' => $alert->effective_at?->toIso8601String(),
            'onset_at' => $alert->onset_at?->toIso8601String(),
            'expires_at' => $alert->expires_at?->toIso8601String(),
        ];
    }

    /**
     * @return list<float>|null
     */
    private static function normalizeBbox(mixed $raw): ?array
    {
        if (! is_array($raw) || count($raw) !== 4) {
            return null;
        }

        return array_map(static fn (mixed $v): float => (float) $v, array_values($raw));
    }

    /**
     * @return list<array{desc: string, polygon_count: int, circles: list<array{lat: float, lng: float, radius_km: float}>, geocodes: list<array{name: string, value: string}>}>
     */
    private static function normalizeAreas(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }

        $out = [];
        foreach ($raw as $entry) {
            if (! is_array($entry)) {
                continue;
            }
            $circles = [];
            foreach ((array) ($entry['circles'] ?? []) as $circle) {
                if (is_array($circle) && isset($circle['lat'], $circle['lng'])) {
                    $circles[] = [
                        'lat' => (float) $circle['lat'],
                        'lng' => (float) $circle['lng'],
                        'radius_km' => (float) ($circle['radius_km'] ?? 0),
                    ];
                }
            }
            $geocodes = [];
            foreach ((array) ($entry['geocodes'] ?? []) as $geo) {
                if (is_array($geo) && isset($geo['name'], $geo['value'])) {
                    $geocodes[] = [
                        'name' => (string) $geo['name'],
                        'value' => (string) $geo['value'],
                    ];
                }
            }
            $out[] = [
                'desc' => (string) ($entry['desc'] ?? ''),
                'polygon_count' => (int) ($entry['polygon_count'] ?? 0),
                'circles' => $circles,
                'geocodes' => $geocodes,
            ];
        }

        return $out;
    }

    private static function excerpt(?string $text, int $maxLength): ?string
    {
        if ($text === null) {
            return null;
        }

        $clean = trim((string) preg_replace('/\s+/u', ' ', $text));
        if ($clean === '') {
            return null;
        }

        if (mb_strlen($clean) <= $maxLength) {
            return $clean;
        }

        return rtrim(mb_substr($clean, 0, $maxLength - 1)).'…';
    }
}
