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
    public const PAGE_SIZE = 18;

    public static function purgePublicCache(): void
    {
        CloudflareEdgePurge::purgePaths(['/alerts', '/api/v1/alerts', '/api/v1/alerts/active']);
    }

    /**
     * Compact active & upcoming payload for the homepage banner and live widgets.
     *
     * @return array{active_count: int, upcoming_count: int, total_current: int, highest_severity: string|null, alerts: list<array{slug: string, identifier: string, headline: string, event: string, category: string, severity: string, urgency: string, certainty: string, msg_type: string, lifecycle_status: string, sender_name: string, area_summary: string|null, governorates: list<string>, is_nationwide: bool, bbox: list<float>|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null, instruction_excerpt: string|null, zones: list<array{headline: string, severity: string, area_summary: string|null, governorates: list<string>, is_nationwide: bool, bbox: list<float>|null, effective_at: string|null, onset_at: string|null, expires_at: string|null, instruction_excerpt: string|null}>}>, sync: array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}}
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
                'sent_at', 'effective_at', 'onset_at', 'expires_at', 'instruction', 'info_blocks',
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
                'zones' => array_map(static fn (array $block): array => [
                    'headline' => $block['headline'],
                    'severity' => $block['severity'],
                    'area_summary' => $block['area_summary'],
                    'governorates' => $block['governorates'],
                    'is_nationwide' => $block['is_nationwide'],
                    'bbox' => self::normalizeBbox($block['bbox'] ?? null),
                    'effective_at' => $block['effective_at'],
                    'onset_at' => $block['onset_at'],
                    'expires_at' => $block['expires_at'],
                    'instruction_excerpt' => self::excerpt($block['instruction'], 160),
                ], $alert->info_blocks ?? []),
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
     * @param  array<string, mixed>  $filters
     * @return array{alerts: list<array{slug: string, identifier: string, chain_key: string, is_latest_in_chain: bool, version_count: int, msg_type: string, lifecycle_status: string, category: string, categories: list<string>, event: string, event_code: string|null, severity: string, urgency: string, certainty: string, headline: string, description: string|null, instruction: string|null, audience: string|null, sender_name: string, area_summary: string|null, governorates: list<string>, is_nationwide: bool, centroid_lat: float|null, centroid_lng: float|null, bbox: list<float>|null, geojson: FreeFormJson|null, source_web_url: string|null, source_xml_url: string|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null}>, total: int, page: int, per_page: int, counts: array{active: int, upcoming: int, expired: int, cancelled: int, archive: int, total: int}, sync: array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}}
     */
    public function list(array $filters = [], ?Carbon $now = null, bool $preferCurrent = false): array
    {
        $now = ($now ?? now())->copy()->utc();
        $lifecycle = "CASE
            WHEN msg_type = 'Cancel' OR cancelled_by_id IS NOT NULL THEN 'cancelled'
            WHEN superseded_by_id IS NOT NULL THEN 'superseded'
            WHEN expires_at <= ? OR (expires_at IS NULL AND sent_at <= ?) THEN 'expired'
            WHEN onset_at > ? OR effective_at > ? OR sent_at > ? THEN 'upcoming'
            ELSE 'active' END";
        $classified = EmergencyAlert::publicActual()->select([
            'id', 'sent_at', 'is_latest_in_chain', 'severity', 'category', 'categories',
            'is_nationwide', 'governorates', 'search_fold',
        ])
            ->selectRaw($lifecycle.' as lifecycle_status', [$now, $now->copy()->subHours(72), $now, $now, $now]);
        $query = EmergencyAlert::query()->fromSub($classified, 'emergency_alerts');

        $byStatus = (clone $query)->where('is_latest_in_chain', true)
            ->selectRaw('lifecycle_status, count(*) as quantity')->groupBy('lifecycle_status')
            ->pluck('quantity', 'lifecycle_status');
        $counts = [
            'active' => (int) ($byStatus['active'] ?? 0),
            'upcoming' => (int) ($byStatus['upcoming'] ?? 0),
            'cancelled' => (int) ($byStatus['cancelled'] ?? 0),
            'expired' => (int) ($byStatus['expired'] ?? 0) + (int) ($byStatus['superseded'] ?? 0),
        ];
        $counts['archive'] = $counts['expired'] + $counts['cancelled'];
        $counts['total'] = $counts['active'] + $counts['upcoming'] + $counts['archive'];

        $scope = $filters['scope'] ?? ($preferCurrent && $counts['active'] + $counts['upcoming'] > 0 ? 'active' : 'all');
        $statuses = self::filterValues($filters, 'status', 'statuses');
        $current = [EmergencyAlert::LIFECYCLE_ACTIVE, EmergencyAlert::LIFECYCLE_UPCOMING];
        if ($scope === 'active') {
            $query->whereIn('lifecycle_status', $current);
        } elseif ($scope === 'archive') {
            $query->whereNotIn('lifecycle_status', $current);
        }
        if (! ($filters['include_superseded'] ?? false) && ! in_array('superseded', $statuses, true)) {
            $query->where('is_latest_in_chain', true);
        }
        if ($statuses !== []) {
            $query->whereIn('lifecycle_status', $statuses);
        }

        $severities = self::filterValues($filters, 'severity', 'severities');
        if ($severities !== []) {
            $query->whereIn('severity', $severities);
        }
        $categories = self::filterValues($filters, 'category', 'categories');
        if ($categories !== []) {
            $query->where(function ($query) use ($categories): void {
                $query->whereIn('category', $categories);
                foreach ($categories as $category) {
                    $query->orWhereJsonContains('categories', $category);
                }
            });
        }
        $governorates = self::filterValues($filters, 'governorate', 'governorates');
        if ($governorates !== []) {
            $query->where(function ($query) use ($governorates): void {
                $query->where('is_nationwide', true);
                foreach (array_diff($governorates, ['nationwide']) as $governorate) {
                    $query->orWhereJsonContains('governorates', $governorate);
                }
            });
        }
        if (isset($filters['from'])) {
            $query->where('sent_at', '>=', Carbon::parse($filters['from'], 'Asia/Damascus')->startOfDay()->utc());
        }
        if (isset($filters['to'])) {
            $query->where('sent_at', '<', Carbon::parse($filters['to'], 'Asia/Damascus')->addDay()->startOfDay()->utc());
        }
        $needle = ArabicSearch::fold((string) ($filters['q'] ?? ''));
        if ($needle !== '') {
            $escaped = strtr($needle, ['!' => '!!', '%' => '!%', '_' => '!_']);
            $query->whereRaw("search_fold LIKE ? ESCAPE '!'", ['%'.$escaped.'%']);
        }

        $total = (clone $query)->count();
        $perPage = (int) ($filters['per_page'] ?? self::PAGE_SIZE);
        $lastPage = max(1, (int) ceil($total / $perPage));
        $page = min((int) ($filters['page'] ?? 1), $lastPage);
        $ordered = $query
            ->orderByRaw("CASE lifecycle_status WHEN 'active' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END")
            ->orderByRaw("CASE WHEN lifecycle_status IN ('active', 'upcoming') THEN
                CASE severity WHEN 'Extreme' THEN 4 WHEN 'Severe' THEN 3 WHEN 'Moderate' THEN 2 WHEN 'Minor' THEN 1 ELSE 0 END
                ELSE 0 END DESC")
            ->orderByDesc('sent_at')->orderByDesc('id')
            ->forPage($page, $perPage)->get(['id', 'lifecycle_status']);
        $rows = EmergencyAlert::publicActual()->whereIn('id', $ordered->modelKeys())->get([
            'id', 'slug', 'identifier', 'chain_key', 'is_latest_in_chain', 'sender_name', 'sent_at',
            'msg_type', 'category', 'categories', 'event', 'event_code', 'urgency', 'severity',
            'certainty', 'audience', 'headline', 'description', 'instruction', 'area_summary',
            'governorates', 'is_nationwide', 'centroid_lat', 'centroid_lng', 'bbox', 'geojson',
            'source_web_url', 'source_xml_url', 'effective_at', 'onset_at', 'expires_at',
        ])->keyBy('id');
        $chainCounts = EmergencyAlert::publicActual()->whereIn('chain_key', $rows->pluck('chain_key')->unique()->all())
            ->selectRaw('chain_key, count(*) as quantity')->groupBy('chain_key')->pluck('quantity', 'chain_key');
        $alerts = [];
        foreach ($ordered as $entry) {
            $alert = $rows->get($entry->id);
            if ($alert !== null) {
                $alerts[] = self::serializeSummary($alert, $entry->lifecycle_status, (int) ($chainCounts[$alert->chain_key] ?? 1));
            }
        }

        return [
            'alerts' => $alerts,
            'total' => $total,
            'page' => $page,
            'per_page' => $perPage,
            'counts' => $counts,
            'sync' => $this->syncStatus($now),
        ];
    }

    /** @param array<string, mixed> $filters
     *  @return list<string>
     */
    private static function filterValues(array $filters, string $single, string $multiple): array
    {
        return $filters[$multiple] ?? (isset($filters[$single]) ? [$filters[$single]] : []);
    }

    public function find(string $slug): ?EmergencyAlert
    {
        return EmergencyAlert::publicActual()->where('slug', $slug)->first();
    }

    public function show(string $slug, ?Carbon $now = null): ?array
    {
        $alert = $this->find($slug);

        return $alert === null ? null : $this->detail($alert, $now);
    }

    /**
     * Full detail payload for `/alerts/{slug}` and `GET /api/v1/alerts/{slug}`.
     *
     * @return array{alert: array{slug: string, identifier: string, chain_key: string, is_latest_in_chain: bool, version_count: int, msg_type: string, lifecycle_status: string, category: string, categories: list<string>, event: string, event_code: string|null, response_types: list<string>, severity: string, urgency: string, certainty: string, headline: string, description: string|null, instruction: string|null, audience: string|null, sender: string, sender_name: string, contact: string|null, area_summary: string|null, areas: list<array{desc: string, polygon_count: int, circles: list<array{lat: float, lng: float, radius_km: float}>, geocodes: list<array{name: string, value: string}>}>, governorates: list<string>, is_nationwide: bool, centroid_lat: float|null, centroid_lng: float|null, bbox: list<float>|null, geojson: FreeFormJson|null, info_blocks: list<array{headline: string, event: string, severity: string, urgency: string, certainty: string, description: string|null, instruction: string|null, audience: string|null, area_summary: string|null, governorates: list<string>, is_nationwide: bool, effective_at: string|null, onset_at: string|null, expires_at: string|null}>, source_web_url: string|null, source_xml_url: string|null, sent_at: string, effective_at: string|null, onset_at: string|null, expires_at: string|null, latest_version_slug: string|null, cancelled_by_slug: string|null}, timeline: list<array{slug: string, identifier: string, msg_type: string, lifecycle_status: string, severity: string, urgency: string, headline: string, area_summary: string|null, sent_at: string, expires_at: string|null, is_current_view: bool, is_latest: bool}>, sync: array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}}
     */
    public function detail(EmergencyAlert $alert, ?Carbon $now = null): array
    {
        $now ??= now();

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
                'info_blocks' => array_map(static fn (array $block): array => array_intersect_key($block, array_flip([
                    'headline', 'event', 'severity', 'urgency', 'certainty', 'description', 'instruction',
                    'audience', 'area_summary', 'governorates', 'is_nationwide', 'effective_at', 'onset_at', 'expires_at',
                ])), $alert->info_blocks ?? []),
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
