<?php

namespace App\Services\Sites;

use App\Models\GovApp;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\Promises\SpeakerDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Support\CanonicalHost;
use App\Support\Facts;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Live `/sites` directory projection combining:
 *  1. Active non-people `OfficialEntity` organizations (`socials['website']`)
 *  2. Active `GovApp` portals (`links['official']`) not already emitted by Source 1
 *  3. Active `SyrianSite` curated rows not duplicating a projected root host
 */
class SyrianSitesDirectory
{
    public const CACHE_SECONDS = 300;

    /** @var list<string> */
    public const PEOPLE_CATEGORIES = SpeakerDirectory::PEOPLE_CATEGORIES;

    /**
     * @var array<string, array{category: string, tags: list<string>}>
     */
    private const ENTITY_CATEGORY_MAP = [
        'ministries' => [
            'category' => 'موقع حكومي',
            'tags' => ['حكومة', 'وزارة', 'رسمي'],
        ],
        'governorates' => [
            'category' => 'موقع حكومي',
            'tags' => ['حكومة', 'محافظة', 'رسمي'],
        ],
        'authorities_agencies' => [
            'category' => 'موقع حكومي',
            'tags' => ['حكومة', 'هيئة رسمية', 'رسمي'],
        ],
        'embassies' => [
            'category' => 'موقع حكومي',
            'tags' => ['حكومة', 'سفارة', 'رسمي'],
        ],
        'universities' => [
            'category' => 'جامعة',
            'tags' => ['جامعة', 'تعليم عالي', 'رسمي'],
        ],
        'media_organizations' => [
            'category' => 'صحافة وأخبار',
            'tags' => ['إعلام رسمي', 'أخبار', 'رسمي'],
        ],
    ];

    /**
     * All active projected site payloads, cached under `SyrianSite::CACHE_KEY`.
     *
     * @return list<array{
     *     id: int,
     *     slug: string,
     *     name: string,
     *     description: string|null,
     *     url: string,
     *     category: string|null,
     *     type: string|null,
     *     tags: list<string>,
     *     icon_url: string|null,
     *     sort_order: int,
     *     source: 'site'|'official_entity'|'gov_app',
     *     source_id: string
     * }>
     */
    public function all(bool $throwOnFailure = false): array
    {
        try {
            $cached = Cache::get(SyrianSite::CACHE_KEY);
            if (is_array($cached)) {
                return $cached;
            }
        } catch (\Throwable $e) {
            Log::warning('syrian_sites projection cache read failed', ['error' => $e->getMessage()]);
        }

        try {
            $items = $this->buildProjectedPayloads();
        } catch (\Throwable $e) {
            if ($throwOnFailure) {
                throw $e;
            }

            Log::warning('syrian_sites projection read failed', ['error' => $e->getMessage()]);

            return [];
        }

        if ($items !== []) {
            try {
                Cache::put(SyrianSite::CACHE_KEY, $items, self::CACHE_SECONDS);
            } catch (\Throwable $e) {
                Log::warning('syrian_sites projection cache write failed', ['error' => $e->getMessage()]);
            }
        }

        return $items;
    }

    /**
     * Shape projected payloads for the `/sites` Inertia page (`Website`).
     *
     * @param  list<array<string, mixed>>  $payloads
     * @return list<array{id: string, name: string, url: string, type: string, description: string, tags: list<string>, icon_url: string|null, source: string, source_id: string}>
     */
    public function toFrontendRows(array $payloads): array
    {
        return array_values(array_map(static fn (array $item): array => [
            'id' => (string) $item['slug'],
            'name' => (string) $item['name'],
            'url' => (string) $item['url'],
            'type' => (string) ($item['category'] ?? ''),
            'description' => (string) ($item['description'] ?? ''),
            'tags' => is_array($item['tags'] ?? null) ? array_values(array_map('strval', $item['tags'])) : [],
            'icon_url' => is_string($item['icon_url'] ?? null) ? $item['icon_url'] : null,
            'source' => isset($item['source']) && is_string($item['source']) ? $item['source'] : 'site',
            'source_id' => isset($item['source_id']) ? (string) $item['source_id'] : (string) $item['slug'],
        ], $payloads));
    }

    /**
     * Whether any managed directory table (`syrian_sites`, `official_entities`, or `gov_apps`)
     * holds at least one record (active, inactive, or soft-deleted). Distinguishes a genuinely
     * unseeded database from a seeded directory where every item is currently hidden or trashed.
     */
    public function hasAnyManagedRecords(): bool
    {
        if (Schema::hasTable('syrian_sites') && SyrianSite::query()->exists()) {
            return true;
        }
        if (Schema::hasTable('official_entities') && OfficialEntity::query()->exists()) {
            return true;
        }
        if (Schema::hasTable('gov_apps') && GovApp::withTrashed()->exists()) {
            return true;
        }

        return false;
    }

    /**
     * Latest `updated_at` timestamp across the three active source tables.
     */
    public function latestUpdatedAt(): ?string
    {
        $candidates = [];

        if (Schema::hasTable('syrian_sites')) {
            $candidates[] = SyrianSite::active()->max('updated_at');
        }
        if (Schema::hasTable('official_entities') && Schema::hasTable('official_categories')) {
            $candidates[] = OfficialEntity::query()
                ->where('is_active', true)
                ->whereNotIn('category_id', self::PEOPLE_CATEGORIES)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->max('updated_at');
        }
        if (Schema::hasTable('gov_apps')) {
            $candidates[] = GovApp::query()
                ->where('is_active', true)
                ->max('updated_at');
        }

        $parsed = [];
        foreach (array_filter($candidates) as $ts) {
            try {
                $parsed[] = Carbon::parse($ts);
            } catch (\Throwable) {
                // ignore unparseable timestamp
            }
        }

        if ($parsed === []) {
            return null;
        }

        /** @var Carbon $latest */
        $latest = max($parsed);

        return $latest->toIso8601String();
    }

    /**
     * Map of canonical hosts owned by active non-people `OfficialEntity` websites
     * and active `GovApp` official URLs (Source 1 takes priority over Source 2).
     *
     * @return array<string, array{source: 'official_entity'|'gov_app', source_id: string, name: string, url: string}>
     */
    public function authoritativeProjectedHosts(): array
    {
        $hosts = [];

        if (Schema::hasTable('official_entities') && Schema::hasTable('official_categories')) {
            $entities = OfficialEntity::query()
                ->where('is_active', true)
                ->whereNotIn('category_id', self::PEOPLE_CATEGORIES)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name', 'name_ar', 'socials']);

            foreach ($entities as $entity) {
                $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '' || isset($hosts[$host])) {
                    continue;
                }

                $hosts[$host] = [
                    'source' => 'official_entity',
                    'source_id' => (string) $entity->id,
                    'name' => trim((string) ($entity->name_ar ?: $entity->name)),
                    'url' => $url,
                ];
            }
        }

        if (Schema::hasTable('gov_apps')) {
            $apps = GovApp::query()
                ->where('is_active', true)
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name', 'name_ar', 'links']);

            foreach ($apps as $app) {
                $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
                $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '' || isset($hosts[$host])) {
                    continue;
                }

                $hosts[$host] = [
                    'source' => 'gov_app',
                    'source_id' => (string) $app->id,
                    'name' => trim((string) ($app->name_ar ?: $app->name)),
                    'url' => $url,
                ];
            }
        }

        return $hosts;
    }

    /**
     * Whether a URL carries a distinct non-root path or query string.
     */
    public static function hasMeaningfulSubPath(string $url): bool
    {
        $query = parse_url($url, PHP_URL_QUERY);
        if (is_string($query) && trim($query) !== '') {
            return true;
        }

        $path = parse_url($url, PHP_URL_PATH);
        if (! is_string($path)) {
            return false;
        }

        return trim($path, '/') !== '';
    }

    /**
     * Given two URLs on the same canonical host, determine whether `$candidateUrl`
     * duplicates `$authoritativeUrl` (root/empty path, or identical path+query).
     */
    public static function isDuplicateOfProjected(string $candidateUrl, string $authoritativeUrl): bool
    {
        if (! self::hasMeaningfulSubPath($candidateUrl)) {
            return true;
        }

        return self::normalizedPathAndQuery($candidateUrl) === self::normalizedPathAndQuery($authoritativeUrl);
    }

    private static function normalizedPathAndQuery(string $url): string
    {
        $path = parse_url($url, PHP_URL_PATH);
        $trimmedPath = is_string($path) ? trim($path, '/') : '';
        $query = parse_url($url, PHP_URL_QUERY);
        $trimmedQuery = is_string($query) ? trim($query) : '';

        return $trimmedQuery === '' ? $trimmedPath : $trimmedPath.'?'.$trimmedQuery;
    }

    /**
     * @return list<array{
     *     id: int,
     *     slug: string,
     *     name: string,
     *     description: string|null,
     *     url: string,
     *     category: string|null,
     *     type: string|null,
     *     tags: list<string>,
     *     icon_url: string|null,
     *     sort_order: int,
     *     source: 'site'|'official_entity'|'gov_app',
     *     source_id: string
     * }>
     */
    private function buildProjectedPayloads(): array
    {
        $entries = [];
        $usedSlugs = [];
        /** @var array<string, true> $reservedSiteSlugs */
        $reservedSiteSlugs = [];
        $source1Hosts = [];
        /** @var array<string, string> $projectedUrlByHost */
        $projectedUrlByHost = [];

        // Reserve ALL existing stored syrian_sites.slug values before assigning projected
        // slugs (`official-*`, `govapp-*`) so adding an OfficialEntity or GovApp can never
        // hijack or rename an existing curated site's public slug.
        $hasSyrianSites = Schema::hasTable('syrian_sites');
        if ($hasSyrianSites) {
            foreach (SyrianSite::query()->pluck('slug') as $storedSlug) {
                $slugStr = (string) $storedSlug;
                if ($slugStr !== '') {
                    $reservedSiteSlugs[$slugStr] = true;
                    $usedSlugs[$slugStr] = true;
                }
            }
        }

        // Source 1: Active OfficialEntity organizations with valid socials['website']
        if (Schema::hasTable('official_entities') && Schema::hasTable('official_categories')) {
            $entities = OfficialEntity::query()
                ->where('is_active', true)
                ->whereNotIn('category_id', self::PEOPLE_CATEGORIES)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->orderBy('order_column')
                ->orderBy('id')
                ->get();

            foreach ($entities as $entity) {
                $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '') {
                    continue;
                }

                $source1Hosts[$host] = true;
                $projectedUrlByHost[$host] ??= $url;

                $mapped = self::ENTITY_CATEGORY_MAP[(string) $entity->category_id] ?? [
                    'category' => 'موقع حكومي',
                    'tags' => ['رسمي'],
                ];

                $slugPart = Str::slug((string) $entity->id) ?: substr(sha1((string) $entity->id), 0, 8);
                $slug = $this->uniqueSlug('official-'.$slugPart, $usedSlugs);

                $entries[] = [
                    'id' => CanonicalHost::deterministicProjectedId('official_entity', (string) $entity->id),
                    'slug' => $slug,
                    'name' => trim((string) ($entity->name_ar ?: $entity->name)),
                    'description' => $this->nullableTrim($entity->description_ar) ?? $this->nullableTrim($entity->description),
                    'url' => $url,
                    'category' => $mapped['category'],
                    'type' => $mapped['category'],
                    'tags' => $mapped['tags'],
                    'icon_url' => $this->resolveEntityIcon($entity->image),
                    'sort_order' => 10000 + (int) $entity->order_column,
                    'source' => 'official_entity',
                    'source_id' => (string) $entity->id,
                ];
            }
        }

        // Source 2: Active GovApp rows with valid links['official'] not emitted by Source 1
        if (Schema::hasTable('gov_apps')) {
            $apps = GovApp::query()
                ->where('is_active', true)
                ->orderBy('order_column')
                ->orderBy('id')
                ->get();

            foreach ($apps as $app) {
                $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
                $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '' || isset($source1Hosts[$host])) {
                    continue;
                }

                $projectedUrlByHost[$host] ??= $url;

                $slugPart = Str::slug((string) $app->id) ?: substr(sha1((string) $app->id), 0, 8);
                $slug = $this->uniqueSlug('govapp-'.$slugPart, $usedSlugs);

                $entries[] = [
                    'id' => CanonicalHost::deterministicProjectedId('gov_app', (string) $app->id),
                    'slug' => $slug,
                    'name' => trim((string) ($app->name_ar ?: $app->name)),
                    'description' => $this->nullableTrim($app->description_ar) ?? $this->nullableTrim($app->description),
                    'url' => $url,
                    'category' => 'منصة خدمية',
                    'type' => 'منصة خدمية',
                    'tags' => ['تطبيق حكومي', 'خدمات إلكترونية', 'رسمي'],
                    'icon_url' => $this->resolveGovAppIcon($app->icon),
                    'sort_order' => 20000 + (int) $app->order_column,
                    'source' => 'gov_app',
                    'source_id' => (string) $app->id,
                ];
            }
        }

        // Source 3: Active SyrianSite rows not duplicating an authoritative projected host
        if ($hasSyrianSites) {
            $sites = SyrianSite::active()->ordered()->get();

            foreach ($sites as $site) {
                $host = $site->canonical_host ?: CanonicalHost::extract($site->url);
                if (
                    $host !== ''
                    && isset($projectedUrlByHost[$host])
                    && self::isDuplicateOfProjected($site->url, $projectedUrlByHost[$host])
                ) {
                    continue;
                }

                $payload = $site->toPublicPayload();
                $rawSlug = (string) $payload['slug'];
                if ($rawSlug !== '' && isset($reservedSiteSlugs[$rawSlug])) {
                    unset($reservedSiteSlugs[$rawSlug]);
                    $payload['slug'] = $rawSlug;
                } else {
                    $payload['slug'] = $this->uniqueSlug($rawSlug !== '' ? $rawSlug : 'site', $usedSlugs);
                }
                $payload['source'] = 'site';
                $payload['source_id'] = (string) $site->id;

                $entries[] = $payload;
            }
        }

        // Stable sort by sort_order ascending (preserving emission order on ties).
        $indexed = [];
        foreach ($entries as $idx => $entry) {
            $indexed[] = ['idx' => $idx, 'entry' => $entry];
        }

        usort($indexed, static function (array $a, array $b): int {
            $orderCmp = ((int) $a['entry']['sort_order']) <=> ((int) $b['entry']['sort_order']);

            return $orderCmp !== 0 ? $orderCmp : ($a['idx'] <=> $b['idx']);
        });

        return array_values(array_map(static fn (array $row): array => $row['entry'], $indexed));
    }

    /**
     * @param  array<string, true>  $usedSlugs
     */
    private function uniqueSlug(string $base, array &$usedSlugs): string
    {
        $candidate = $base;
        $counter = 2;
        while (isset($usedSlugs[$candidate])) {
            $candidate = $base.'-'.$counter;
            $counter++;
        }
        $usedSlugs[$candidate] = true;

        return $candidate;
    }

    private function resolveEntityIcon(?string $image): ?string
    {
        if ($image === null) {
            return null;
        }

        $trimmed = trim($image);
        if ($trimmed === '') {
            return null;
        }

        $placeholder = ltrim(SyOfficialDirectoryService::PLACEHOLDER_IMAGE, '/');
        if (ltrim($trimmed, '/') === $placeholder || str_ends_with(strtolower($trimmed), '/placeholder.webp')) {
            return null;
        }

        $resolved = SyOfficialPresenter::resolvePublicImage($trimmed);
        if ($resolved === null) {
            return null;
        }

        if (str_starts_with($resolved, '/')) {
            $appUrl = rtrim((string) config('app.url', ''), '/');

            return $appUrl !== '' ? CanonicalHost::normalizeHttpUrl($appUrl.$resolved) : null;
        }

        return CanonicalHost::normalizeHttpUrl($resolved);
    }

    private function resolveGovAppIcon(?string $icon): ?string
    {
        if ($icon === null) {
            return null;
        }

        $trimmed = trim($icon);
        if ($trimmed === '') {
            return null;
        }

        if (str_starts_with($trimmed, 'http://') || str_starts_with($trimmed, 'https://')) {
            return CanonicalHost::normalizeHttpUrl($trimmed);
        }

        if (str_starts_with($trimmed, '/')) {
            $appUrl = rtrim((string) config('app.url', ''), '/');

            return $appUrl !== '' ? CanonicalHost::normalizeHttpUrl($appUrl.$trimmed) : null;
        }

        $r2Url = config('filesystems.disks.r2.url') ?: Facts::media()['public_base'];

        return CanonicalHost::normalizeHttpUrl(rtrim((string) $r2Url, '/').'/'.ltrim($trimmed, '/'));
    }

    private function nullableTrim(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
