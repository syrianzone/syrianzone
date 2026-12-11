<?php

namespace App\Services\GovWeb;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\GovApp;
use App\Models\GovWebAudit;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\Facts;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Core domain service for the Government Website Observatory (`/gov-web`):
 * directory sync, site management, audit recording, manual check overrides,
 * and public Inertia / JSON API payloads.
 */
final class GovWebService
{
    private const ENTITY_CATEGORY_MAP = [
        'ministries' => 'ministry',
        'governorates' => 'governorate',
        'authorities_agencies' => 'authority',
        'universities' => 'university',
        'media_organizations' => 'media',
        'embassies' => 'embassy',
    ];

    public function __construct(
        private readonly GovWebCatalog $catalog,
        private readonly GovWebPresenter $presenter,
    ) {}

    /**
     * List tracked sites for admin / MCP inspection with optional filters.
     *
     * @return Collection<int, GovWebSite>
     */
    public function listSites(
        ?string $category = null,
        ?string $healthStatus = null,
        ?bool $isActive = null,
        ?string $q = null,
    ): Collection {
        $query = GovWebSite::query()
            ->with('latestAudit')
            ->orderByDesc('latest_score')
            ->orderBy('name_ar');

        if ($category !== null && $category !== '') {
            $query->where('category', $category);
        }

        if ($healthStatus !== null && $healthStatus !== '') {
            $query->where('latest_health_status', $healthStatus);
        }

        if ($isActive !== null) {
            $query->where('is_active', $isActive);
        }

        $rows = $query->get();

        $needle = trim((string) $q);
        if ($needle !== '') {
            $folded = ArabicSearch::fold($needle);
            $rows = $rows->filter(static function (GovWebSite $site) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    $site->slug,
                    $site->name_ar,
                    $site->name_en,
                    $site->canonical_host,
                    $site->url,
                    $site->ministry_slug,
                ])));

                return str_contains($haystack, $folded);
            })->values();
        }

        return $rows;
    }

    public function findBySlugOrId(string $identifier): ?GovWebSite
    {
        $key = trim($identifier);
        if ($key === '') {
            return null;
        }

        return GovWebSite::query()
            ->with('latestAudit')
            ->where('slug', $key)
            ->orWhere('id', $key)
            ->first();
    }

    /**
     * Create or update a tracked government website.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     * @throws DirectoryActionException
     */
    public function upsertSite(Actor $actor, ?GovWebSite $site, array $data): GovWebSite
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_EDIT);

        $url = trim((string) $data['url']);
        $host = self::extractCanonicalHost($url);
        if ($host === '') {
            throw DirectoryActionException::idRequired('GovWebSite');
        }

        $slugInput = trim((string) ($data['slug'] ?? ''));
        if ($slugInput === '') {
            $seed = trim((string) ($data['name_en'] ?? '')) ?: str_replace('.', '-', $host);
            $slugInput = rtrim(substr(Str::slug($seed), 0, 140), '-');
        }
        $slug = strtolower($slugInput);

        if ($slug === '') {
            throw DirectoryActionException::idRequired('GovWebSite');
        }

        $target = $site ?? GovWebSite::query()->where('slug', $slug)->first();

        if ($target !== null && $site !== null && $target->slug !== $slug) {
            $conflict = GovWebSite::query()
                ->where('slug', $slug)
                ->where('id', '!=', $target->id)
                ->exists();
            if ($conflict) {
                throw DirectoryActionException::idTaken($slug, 'GovWebSite');
            }
        }

        $attributes = [
            'slug' => $slug,
            'name_ar' => trim((string) $data['name_ar']),
            'name_en' => isset($data['name_en']) && trim((string) $data['name_en']) !== '' ? trim((string) $data['name_en']) : null,
            'url' => $url,
            'canonical_host' => $host,
            'category' => (string) $data['category'],
            'official_entity_id' => isset($data['official_entity_id']) && trim((string) $data['official_entity_id']) !== '' ? trim((string) $data['official_entity_id']) : null,
            'gov_app_id' => isset($data['gov_app_id']) && trim((string) $data['gov_app_id']) !== '' ? trim((string) $data['gov_app_id']) : null,
            'ministry_slug' => isset($data['ministry_slug']) && trim((string) $data['ministry_slug']) !== '' ? strtolower(trim((string) $data['ministry_slug'])) : null,
            'is_gov_sy' => self::isGovSyHost($host),
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : ($target?->is_active ?? true),
            'notes_ar' => array_key_exists('notes_ar', $data)
                ? (trim((string) $data['notes_ar']) !== '' ? trim((string) $data['notes_ar']) : null)
                : $target?->notes_ar,
        ];

        if ($target !== null) {
            return DB::transaction(function () use ($target, $attributes): GovWebSite {
                /** @var GovWebSite $locked */
                $locked = GovWebSite::query()->whereKey($target->id)->lockForUpdate()->firstOrFail();
                $urlChanged = $locked->url !== $attributes['url'];
                $locked->fill($attributes);
                if ($urlChanged) {
                    $this->resetLatestSnapshot($locked);
                }
                $locked->save();

                return $locked->fresh(['latestAudit']) ?? $locked;
            });
        }

        $created = GovWebSite::create($attributes + [
            'latest_health_status' => 'unchecked',
        ]);

        return $created->fresh(['latestAudit']) ?? $created;
    }

    /**
     * Sync tracked websites from active OfficialEntity (`socials['website']`)
     * and GovApp (`links['official']`) rows without overwriting manual checks or audit history.
     *
     * @return array{created: int, updated: int, skipped: int, total: int}
     *
     * @throws ActionNotAllowed
     */
    public function syncFromDirectories(Actor $actor): array
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_SCAN);

        $created = 0;
        $updated = 0;
        $skipped = 0;

        // Prefer current ministries/sovereign bodies when an official_entity_id
        // is shared with a historical (merged/split/abolished) portfolio.
        $ministryByEntityId = [];
        $ministryStatusByEntityId = [];
        foreach (Facts::ministries()['ministries'] ?? [] as $ministry) {
            $entityId = $ministry['official_entity_id'] ?? null;
            $slug = $ministry['slug'] ?? null;
            $status = (string) ($ministry['status'] ?? 'current');
            if (! is_string($entityId) || $entityId === '' || ! is_string($slug) || $slug === '') {
                continue;
            }
            if (! isset($ministryByEntityId[$entityId]) || ($status === 'current' && ($ministryStatusByEntityId[$entityId] ?? '') !== 'current')) {
                $ministryByEntityId[$entityId] = $slug;
                $ministryStatusByEntityId[$entityId] = $status;
            }
        }

        $entities = OfficialEntity::query()
            ->where('is_active', true)
            ->orderBy('order_column')
            ->get();

        foreach ($entities as $entity) {
            $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
            $url = is_string($rawUrl) ? $this->normalizeHttpUrl($rawUrl) : null;
            if ($url === null) {
                $skipped++;

                continue;
            }

            $host = self::extractCanonicalHost($url);
            if ($host === '') {
                $skipped++;

                continue;
            }

            $category = self::ENTITY_CATEGORY_MAP[(string) $entity->category_id] ?? 'other';
            $ministrySlug = $ministryByEntityId[(string) $entity->id] ?? null;

            $existing = GovWebSite::query()
                ->where('official_entity_id', (string) $entity->id)
                ->first();

            if ($existing === null) {
                $existing = GovWebSite::query()
                    ->where('canonical_host', $host)
                    ->whereNull('official_entity_id')
                    ->first();
            }

            if ($existing !== null) {
                $didUpdate = DB::transaction(function () use ($existing, $entity, $url, $host, $category, $ministrySlug): bool {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked === null) {
                        return false;
                    }

                    $locked->fill([
                        'name_ar' => trim((string) ($entity->name_ar ?: $entity->name)),
                        'name_en' => trim((string) $entity->name) !== '' ? trim((string) $entity->name) : $locked->name_en,
                        'url' => $url,
                        'canonical_host' => $host,
                        'category' => $category,
                        'official_entity_id' => (string) $entity->id,
                        'ministry_slug' => $ministrySlug ?? $locked->ministry_slug,
                        'is_gov_sy' => self::isGovSyHost($host),
                    ]);

                    if (! $locked->isDirty()) {
                        return false;
                    }

                    if ($locked->isDirty('url')) {
                        $this->resetLatestSnapshot($locked);
                    }
                    $locked->save();

                    return true;
                }, 5);

                if ($didUpdate) {
                    $updated++;
                } else {
                    $skipped++;
                }

                continue;
            }

            $slug = $this->uniqueSlug($ministrySlug ?: Str::slug((string) $entity->id) ?: str_replace('.', '-', $host));

            GovWebSite::create([
                'slug' => $slug,
                'name_ar' => trim((string) ($entity->name_ar ?: $entity->name)),
                'name_en' => trim((string) $entity->name) !== '' ? trim((string) $entity->name) : null,
                'url' => $url,
                'canonical_host' => $host,
                'category' => $category,
                'official_entity_id' => (string) $entity->id,
                'ministry_slug' => $ministrySlug,
                'is_gov_sy' => self::isGovSyHost($host),
                'is_active' => true,
                'latest_health_status' => 'unchecked',
            ]);
            $created++;
        }

        $apps = GovApp::query()
            ->where('is_active', true)
            ->orderBy('order_column')
            ->get();

        foreach ($apps as $app) {
            $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
            $url = is_string($rawUrl) ? $this->normalizeHttpUrl($rawUrl) : null;
            if ($url === null) {
                $skipped++;

                continue;
            }

            $host = self::extractCanonicalHost($url);
            if ($host === '') {
                $skipped++;

                continue;
            }

            $ministrySlug = is_string($app->official_entity_id)
                ? ($ministryByEntityId[$app->official_entity_id] ?? null)
                : null;

            $existing = GovWebSite::query()
                ->where('gov_app_id', (string) $app->id)
                ->first();

            // If this app was previously linked onto an entity-owned site (e.g. a ministry
            // website sharing the same host): preserve the ministry row while hosts still match,
            // but detach the association if the app moved to a different host so the new host
            // gets tracked separately.
            if ($existing !== null && $existing->official_entity_id !== null && $existing->category !== 'govapp') {
                if ($existing->canonical_host === $host) {
                    $skipped++;

                    continue;
                }

                DB::transaction(function () use ($existing, $app): void {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked !== null && $locked->gov_app_id === (string) $app->id) {
                        $locked->gov_app_id = null;
                        $locked->save();
                    }
                }, 5);
                $existing = null;
            }

            if ($existing === null) {
                // If an OfficialEntity already tracks the exact same host, link gov_app_id onto it
                // rather than creating a duplicate host entry. Recheck canonical_host under lock in
                // case a concurrent edit moved the selected row to another host.
                $existingByHost = GovWebSite::query()
                    ->where('canonical_host', $host)
                    ->first();

                if ($existingByHost !== null) {
                    $attachOutcome = DB::transaction(function () use ($existingByHost, $app, $host): string {
                        /** @var GovWebSite|null $locked */
                        $locked = GovWebSite::query()->whereKey($existingByHost->id)->lockForUpdate()->first();
                        if ($locked === null) {
                            return 'moved';
                        }
                        if ($locked->gov_app_id === (string) $app->id) {
                            return 'occupied';
                        }
                        if ($locked->canonical_host !== $host) {
                            return 'moved';
                        }
                        if ($locked->gov_app_id !== null) {
                            return 'occupied';
                        }
                        $locked->gov_app_id = (string) $app->id;
                        $locked->save();

                        return 'attached';
                    }, 5);

                    if ($attachOutcome === 'attached') {
                        $updated++;

                        continue;
                    }
                    if ($attachOutcome === 'occupied') {
                        $skipped++;

                        continue;
                    }
                    // 'moved': selected row's host changed before lock; fall through to create.
                }
            }

            if ($existing !== null) {
                $didUpdate = DB::transaction(function () use ($existing, $app, $url, $host, $ministrySlug): bool {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked === null) {
                        return false;
                    }

                    if ($locked->official_entity_id !== null && $locked->category !== 'govapp') {
                        return false;
                    }

                    $locked->fill([
                        'name_ar' => trim((string) ($app->name_ar ?: $app->name)),
                        'name_en' => trim((string) $app->name) !== '' ? trim((string) $app->name) : $locked->name_en,
                        'url' => $url,
                        'canonical_host' => $host,
                        'official_entity_id' => $app->official_entity_id ?: $locked->official_entity_id,
                        'ministry_slug' => $ministrySlug ?? $locked->ministry_slug,
                        'is_gov_sy' => self::isGovSyHost($host),
                    ]);

                    if (! $locked->isDirty()) {
                        return false;
                    }

                    if ($locked->isDirty('url')) {
                        $this->resetLatestSnapshot($locked);
                    }
                    $locked->save();

                    return true;
                }, 5);

                if ($didUpdate) {
                    $updated++;
                } else {
                    $skipped++;
                }

                continue;
            }

            $slug = $this->uniqueSlug('app-'.Str::slug((string) $app->id));

            GovWebSite::create([
                'slug' => $slug,
                'name_ar' => trim((string) ($app->name_ar ?: $app->name)),
                'name_en' => trim((string) $app->name) !== '' ? trim((string) $app->name) : null,
                'url' => $url,
                'canonical_host' => $host,
                'category' => 'govapp',
                'official_entity_id' => $app->official_entity_id,
                'gov_app_id' => (string) $app->id,
                'ministry_slug' => $ministrySlug,
                'is_gov_sy' => self::isGovSyHost($host),
                'is_active' => true,
                'latest_health_status' => 'unchecked',
            ]);
            $created++;
        }

        // Also include verified `.gov.sy` portals listed in the Syrian Sites directory
        // that are not already tracked through OfficialEntity or GovApp.
        $syrianGovSites = SyrianSite::query()
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        // Pick one deterministic SyrianSite per canonical host before writing so
        // two entries sharing a host never overwrite each other and reset snapshots.
        $seenSyrianHosts = [];

        foreach ($syrianGovSites as $site) {
            $url = $this->normalizeHttpUrl((string) $site->url);
            if ($url === null) {
                continue;
            }

            $host = self::extractCanonicalHost($url);
            if ($host === '' || ! self::isGovSyHost($host)) {
                continue;
            }

            if (isset($seenSyrianHosts[$host])) {
                $skipped++;

                continue;
            }
            $seenSyrianHosts[$host] = true;

            $baseSlug = Str::slug((string) ($site->slug ?: str_replace('.', '-', $host)));
            $candidateSlug = $baseSlug !== '' ? $baseSlug : str_replace('.', '-', $host);

            $existingByHost = GovWebSite::query()->where('canonical_host', $host)->first();
            if ($existingByHost !== null) {
                // Never overwrite rows owned by OfficialEntity or GovApp; only refresh
                // unowned rows previously imported from SyrianSite.
                if ($existingByHost->official_entity_id !== null || $existingByHost->gov_app_id !== null) {
                    $skipped++;

                    continue;
                }

                $didUpdate = DB::transaction(function () use ($existingByHost, $site, $url, $host): bool {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existingByHost->id)->lockForUpdate()->first();
                    if ($locked === null || $locked->official_entity_id !== null || $locked->gov_app_id !== null) {
                        return false;
                    }

                    $locked->fill([
                        'name_ar' => trim((string) $site->name),
                        'url' => $url,
                        'canonical_host' => $host,
                        'is_gov_sy' => true,
                    ]);

                    if (! $locked->isDirty()) {
                        return false;
                    }

                    if ($locked->isDirty('url')) {
                        $this->resetLatestSnapshot($locked);
                    }
                    $locked->save();

                    return true;
                }, 5);

                if ($didUpdate) {
                    $updated++;
                } else {
                    $skipped++;
                }

                continue;
            }

            $existingBySlug = GovWebSite::query()
                ->where('slug', $candidateSlug)
                ->whereNull('official_entity_id')
                ->whereNull('gov_app_id')
                ->first();

            if ($existingBySlug !== null) {
                $didUpdate = DB::transaction(function () use ($existingBySlug, $site, $url, $host): bool {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existingBySlug->id)->lockForUpdate()->first();
                    if ($locked === null || $locked->official_entity_id !== null || $locked->gov_app_id !== null) {
                        return false;
                    }

                    $locked->fill([
                        'name_ar' => trim((string) $site->name),
                        'url' => $url,
                        'canonical_host' => $host,
                        'is_gov_sy' => true,
                    ]);

                    if (! $locked->isDirty()) {
                        return false;
                    }

                    if ($locked->isDirty('url')) {
                        $this->resetLatestSnapshot($locked);
                    }
                    $locked->save();

                    return true;
                }, 5);

                if ($didUpdate) {
                    $updated++;
                } else {
                    $skipped++;
                }

                continue;
            }

            $slug = $this->uniqueSlug($candidateSlug);

            GovWebSite::create([
                'slug' => $slug,
                'name_ar' => trim((string) $site->name),
                'name_en' => null,
                'url' => $url,
                'canonical_host' => $host,
                'category' => 'authority',
                'official_entity_id' => null,
                'gov_app_id' => null,
                'ministry_slug' => null,
                'is_gov_sy' => true,
                'is_active' => true,
                'latest_health_status' => 'unchecked',
            ]);
            $created++;
        }

        return [
            'created' => $created,
            'updated' => $updated,
            'skipped' => $skipped,
            'total' => GovWebSite::query()->count(),
        ];
    }

    /**
     * Record a scan snapshot and atomically update the site's `latest_*` columns.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     */
    public function recordAudit(Actor $actor, GovWebSite $site, array $data): GovWebAudit
    {
        /** @var GovWebAudit $audit */
        $audit = $this->persistAudit($actor, $site, $data, null);

        return $audit;
    }

    /**
     * Record a scan snapshot only if the site's current URL still matches the
     * URL that was scanned. Returns null when the target changed while a scan
     * was in flight so evidence for an old URL is never attached to its replacement.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     */
    public function recordAuditIfUrlMatches(Actor $actor, GovWebSite $site, array $data, string $expectedUrl): ?GovWebAudit
    {
        return $this->persistAudit($actor, $site, $data, $expectedUrl);
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     */
    private function persistAudit(Actor $actor, GovWebSite $site, array $data, ?string $expectedUrl): ?GovWebAudit
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_SCAN);

        $checkedAt = isset($data['checked_at']) && $data['checked_at'] !== null
            ? Carbon::parse((string) $data['checked_at'])
            : now();

        $runMonth = isset($data['run_month']) && is_string($data['run_month']) && trim($data['run_month']) !== ''
            ? trim($data['run_month'])
            : $checkedAt->format('Y-m');

        $ruleResults = [];
        foreach (is_array($data['rule_results'] ?? null) ? $data['rule_results'] : [] as $item) {
            if (! is_array($item) || ! isset($item['rule_id'], $item['status'])) {
                continue;
            }
            $row = [
                'rule_id' => (string) $item['rule_id'],
                'status' => (string) $item['status'],
            ];
            if (array_key_exists('detail', $item) && $item['detail'] !== null) {
                $row['detail'] = (string) $item['detail'];
            }
            if (array_key_exists('value', $item)) {
                $row['value'] = $item['value'];
            }
            $ruleResults[] = $row;
        }

        $soft404Flags = array_values(array_map(
            'strval',
            is_array($data['soft_404_flags'] ?? null) ? $data['soft_404_flags'] : [],
        ));

        return DB::transaction(function () use (
            $site,
            $data,
            $checkedAt,
            $runMonth,
            $ruleResults,
            $soft404Flags,
            $expectedUrl,
        ): ?GovWebAudit {
            /** @var GovWebSite|null $locked */
            $locked = GovWebSite::query()->whereKey($site->id)->lockForUpdate()->first();
            if ($locked === null) {
                if ($expectedUrl !== null) {
                    return null;
                }
                $locked = GovWebSite::query()->whereKey($site->id)->firstOrFail();
            }

            if ($expectedUrl !== null && $locked->url !== $expectedUrl) {
                return null;
            }

            $manualChecks = is_array($locked->manual_checks) ? $locked->manual_checks : [];

            if ($ruleResults !== []) {
                $computed = $this->catalog->computeScores($ruleResults, $manualChecks);
                $overallScore = $computed['overall_score'];
                $automatedScore = $computed['automated_score'];
                $axisScores = $computed['axis_scores'];
            } else {
                $automatedScore = max(0, min(100, (int) ($data['automated_score'] ?? $data['overall_score'] ?? 0)));
                $overallScore = max(0, min(100, (int) ($data['overall_score'] ?? $automatedScore)));
                $rawAxis = is_array($data['axis_scores'] ?? null) ? $data['axis_scores'] : [];
                $axisScores = [
                    'identity_domain' => max(0, min(100, (int) ($rawAxis['identity_domain'] ?? 0))),
                    'security_tls' => max(0, min(100, (int) ($rawAxis['security_tls'] ?? 0))),
                    'design_accessibility' => max(0, min(100, (int) ($rawAxis['design_accessibility'] ?? 0))),
                    'content_services' => max(0, min(100, (int) ($rawAxis['content_services'] ?? 0))),
                ];
            }

            $audit = GovWebAudit::create([
                'site_id' => $locked->id,
                'run_month' => $runMonth,
                'checked_at' => $checkedAt,
                'vantage' => (string) ($data['vantage'] ?? 'external'),
                'health_status' => (string) $data['health_status'],
                'http_status' => isset($data['http_status']) ? (int) $data['http_status'] : null,
                'final_url' => isset($data['final_url']) && trim((string) $data['final_url']) !== '' ? trim((string) $data['final_url']) : null,
                'response_time_ms' => isset($data['response_time_ms']) ? (int) $data['response_time_ms'] : null,
                'tls_valid' => array_key_exists('tls_valid', $data) && $data['tls_valid'] !== null ? (bool) $data['tls_valid'] : null,
                'tls_expires_at' => isset($data['tls_expires_at']) && trim((string) $data['tls_expires_at']) !== '' ? trim((string) $data['tls_expires_at']) : null,
                'overall_score' => $overallScore,
                'automated_score' => $automatedScore,
                'axis_scores' => $axisScores,
                'rule_results' => $ruleResults,
                'axe_violations_count' => isset($data['axe_violations_count']) ? (int) $data['axe_violations_count'] : null,
                'axe_summary' => is_array($data['axe_summary'] ?? null) ? $data['axe_summary'] : null,
                'soft_404_flags' => $soft404Flags !== [] ? $soft404Flags : null,
                'scanner_version' => trim((string) ($data['scanner_version'] ?? '1.0.0')) ?: '1.0.0',
                'notes_ar' => isset($data['notes_ar']) && trim((string) $data['notes_ar']) !== '' ? trim((string) $data['notes_ar']) : null,
            ]);

            if ($locked->latest_checked_at === null || $checkedAt->greaterThanOrEqualTo($locked->latest_checked_at)) {
                $locked->forceFill([
                    'latest_audit_id' => $audit->id,
                    'latest_score' => $audit->overall_score,
                    'latest_automated_score' => $audit->automated_score,
                    'latest_health_status' => $audit->health_status,
                    'latest_http_status' => $audit->http_status,
                    'latest_response_time_ms' => $audit->response_time_ms,
                    'latest_checked_at' => $audit->checked_at,
                ])->save();
            }

            return $audit;
        });
    }

    /**
     * Invalidate cached latest-audit fields when a tracked site's target URL changes
     * so health/TLS evidence from a previous website is never shown for its replacement.
     */
    private function resetLatestSnapshot(GovWebSite $site): void
    {
        $site->forceFill([
            'latest_audit_id' => null,
            'latest_score' => null,
            'latest_automated_score' => null,
            'latest_health_status' => 'unchecked',
            'latest_http_status' => null,
            'latest_response_time_ms' => null,
            'latest_checked_at' => null,
        ]);
    }

    /**
     * Merge human-verified manual compliance checks onto a site and recompute
     * the latest audit's overall & axis scores when an audit with rule results exists.
     *
     * @param  list<array{rule_id: string, status: string, note_ar?: string|null}>  $checks
     *
     * @throws ActionNotAllowed
     * @throws DirectoryActionException
     */
    public function updateManualChecks(Actor $actor, GovWebSite $site, array $checks): GovWebSite
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_EDIT);

        $nowIso = now()->toIso8601String();
        $validatedUpdates = [];

        foreach ($checks as $check) {
            $ruleId = trim((string) ($check['rule_id'] ?? ''));
            if ($this->catalog->ruleById($ruleId) === null) {
                throw DirectoryActionException::notFound($ruleId, 'GovWebRule');
            }

            $note = isset($check['note_ar']) && trim((string) $check['note_ar']) !== ''
                ? trim((string) $check['note_ar'])
                : null;

            $validatedUpdates[$ruleId] = [
                'status' => (string) $check['status'],
                'note_ar' => $note,
                'verified_at' => $nowIso,
            ];
        }

        return DB::transaction(function () use ($site, $validatedUpdates): GovWebSite {
            /** @var GovWebSite $locked */
            $locked = GovWebSite::query()->whereKey($site->id)->lockForUpdate()->firstOrFail();
            $merged = array_merge(
                is_array($locked->manual_checks) ? $locked->manual_checks : [],
                $validatedUpdates,
            );
            $locked->manual_checks = $merged;

            $latestAudit = $locked->latestAudit()->first();
            $ruleResults = $latestAudit !== null && is_array($latestAudit->rule_results)
                ? $latestAudit->rule_results
                : [];

            // Only recompute overall & axis scores when rule_results exist; otherwise
            // preserve precomputed imported scores rather than zeroing out axes.
            if ($latestAudit !== null && $ruleResults !== []) {
                $computed = $this->catalog->computeScores($ruleResults, $merged);

                $latestAudit->forceFill([
                    'overall_score' => $computed['overall_score'],
                    'axis_scores' => $computed['axis_scores'],
                ])->save();

                $locked->latest_score = $computed['overall_score'];
            }

            $locked->save();

            return $locked->fresh(['latestAudit']) ?? $locked;
        });
    }

    /**
     * Full payload for `/gov-web` Inertia page and `GET /api/v1/gov-web`.
     *
     * @return array{
     *     guide: array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string},
     *     axes: list<array{key: string, label_ar: string, weight: int}>,
     *     summary: array{
     *         total_sites: int,
     *         gov_sy_total: int,
     *         audited_sites: int,
     *         up_count: int,
     *         degraded_count: int,
     *         geo_blocked_count: int,
     *         soft_404_count: int,
     *         down_count: int,
     *         unchecked_count: int,
     *         average_score: int|null,
     *         ministries_average_score: int|null,
     *         median_response_time_ms: int|null,
     *         last_checked_at: string|null
     *     },
     *     axis_averages: array{identity_domain: int|null, security_tls: int|null, design_accessibility: int|null, content_services: int|null},
     *     category_breakdown: list<array{category: string, count: int, audited_count: int, average_score: int|null}>,
     *     sites: list<array{
     *         id: string,
     *         slug: string,
     *         name_ar: string,
     *         name_en: string|null,
     *         url: string,
     *         canonical_host: string,
     *         category: string,
     *         official_entity_id: string|null,
     *         gov_app_id: string|null,
     *         ministry_slug: string|null,
     *         is_gov_sy: bool,
     *         is_active: bool,
     *         latest_audit_id: string|null,
     *         latest_score: int|null,
     *         latest_automated_score: int|null,
     *         latest_health_status: string,
     *         latest_http_status: int|null,
     *         latest_response_time_ms: int|null,
     *         latest_checked_at: string|null,
     *         latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         manual_checks_count: int,
     *         notes_ar: string|null,
     *         ministry_context: array{slug: string, name_ar: string, status: string, kind: string, is_defunct: bool, lineage_summary_ar: string|null, successors: list<array{slug: string, name_ar: string, url: string}>}|null
     *     }>,
     *     rules: list<array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}>
     * }
     */
    public function indexPayload(string $category = '', string $health = '', string $query = ''): array
    {
        $allActive = GovWebSite::query()
            ->with('latestAudit')
            ->where('is_active', true)
            ->orderByDesc('latest_score')
            ->orderBy('name_ar')
            ->get();

        $summary = $this->computeSummary($allActive);
        $axisAverages = $this->computeAxisAverages($allActive);
        $categoryBreakdown = $this->computeCategoryBreakdown($allActive);

        $filtered = $allActive;
        if ($category !== '') {
            $filtered = $filtered->where('category', $category)->values();
        }
        if ($health !== '') {
            $filtered = $filtered->where('latest_health_status', $health)->values();
        }
        $folded = ArabicSearch::fold($query);
        if ($folded !== '') {
            $filtered = $filtered->filter(static function (GovWebSite $site) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    $site->slug,
                    $site->name_ar,
                    $site->name_en,
                    $site->canonical_host,
                    $site->url,
                    $site->ministry_slug,
                ])));

                return str_contains($haystack, $folded);
            })->values();
        }

        return [
            'guide' => $this->catalog->guide(),
            'axes' => $this->catalog->axes(),
            'summary' => $summary,
            'axis_averages' => $axisAverages,
            'category_breakdown' => $categoryBreakdown,
            'sites' => $filtered->map(fn (GovWebSite $s): array => $this->presenter->site($s))->values()->all(),
            'rules' => $this->catalog->rules(),
        ];
    }

    /**
     * Full payload for `/gov-web/{slug}` Inertia page and `GET /api/v1/gov-web/{slug}`.
     *
     * @return array{
     *     guide: array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string},
     *     axes: list<array{key: string, label_ar: string, weight: int}>,
     *     site: array{
     *         id: string,
     *         slug: string,
     *         name_ar: string,
     *         name_en: string|null,
     *         url: string,
     *         canonical_host: string,
     *         category: string,
     *         official_entity_id: string|null,
     *         gov_app_id: string|null,
     *         ministry_slug: string|null,
     *         is_gov_sy: bool,
     *         is_active: bool,
     *         latest_audit_id: string|null,
     *         latest_score: int|null,
     *         latest_automated_score: int|null,
     *         latest_health_status: string,
     *         latest_http_status: int|null,
     *         latest_response_time_ms: int|null,
     *         latest_checked_at: string|null,
     *         latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         manual_checks_count: int,
     *         notes_ar: string|null,
     *         ministry_context: array{slug: string, name_ar: string, status: string, kind: string, is_defunct: bool, lineage_summary_ar: string|null, successors: list<array{slug: string, name_ar: string, url: string}>}|null
     *     },
     *     latest_audit: array{
     *         id: string,
     *         site_id: string,
     *         run_month: string,
     *         checked_at: string,
     *         vantage: string,
     *         health_status: string,
     *         http_status: int|null,
     *         final_url: string|null,
     *         response_time_ms: int|null,
     *         tls_valid: bool|null,
     *         tls_expires_at: string|null,
     *         overall_score: int,
     *         automated_score: int,
     *         axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int},
     *         rule_results: list<array{rule_id: string, status: string, detail: string|null, value: string|int|float|bool|null}>,
     *         axe_violations_count: int|null,
     *         axe_summary: array{critical: int, serious: int, moderate: int, minor: int, top_rules: list<array{id: string, impact: string, nodes: int, help: string}>}|null,
     *         soft_404_flags: list<string>,
     *         scanner_version: string,
     *         notes_ar: string|null
     *     }|null,
     *     rule_breakdown: list<array{
     *         id: string,
     *         clause: string,
     *         axis: string,
     *         check_mode: string,
     *         weight: int,
     *         title_ar: string,
     *         description_ar: string,
     *         fix_hint_ar: string,
     *         status: string,
     *         source: string,
     *         detail: string|null,
     *         value: string|int|float|bool|null,
     *         manual_note_ar: string|null,
     *         manual_verified_at: string|null
     *     }>,
     *     history: list<array{
     *         id: string,
     *         run_month: string,
     *         checked_at: string,
     *         vantage: string,
     *         health_status: string,
     *         http_status: int|null,
     *         response_time_ms: int|null,
     *         overall_score: int,
     *         automated_score: int,
     *         axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}
     *     }>,
     *     related_links: array{
     *         ministry_url: string|null,
     *         syofficial_url: string|null,
     *         gov_app_url: string|null
     *     }
     * }|null
     */
    public function showPayload(string $slug): ?array
    {
        $site = GovWebSite::query()
            ->with('latestAudit')
            ->where('slug', $slug)
            ->where('is_active', true)
            ->first();

        if ($site === null) {
            return null;
        }

        $latestAudit = $site->latestAudit;
        $history = $site->audits()
            ->limit(12)
            ->get()
            ->map(fn (GovWebAudit $a): array => $this->presenter->historyEntry($a))
            ->values()
            ->all();

        return [
            'guide' => $this->catalog->guide(),
            'axes' => $this->catalog->axes(),
            'site' => $this->presenter->site($site),
            'latest_audit' => $latestAudit !== null ? $this->presenter->audit($latestAudit) : null,
            'rule_breakdown' => $this->presenter->ruleBreakdown($site, $latestAudit, $this->catalog),
            'history' => $history,
            'related_links' => [
                'ministry_url' => $site->ministry_slug !== null ? "/ministries/{$site->ministry_slug}" : null,
                'syofficial_url' => $site->official_entity_id !== null ? '/syofficial' : null,
                'gov_app_url' => $site->gov_app_id !== null ? "/govapps/{$site->gov_app_id}" : null,
            ],
        ];
    }

    /**
     * Catalog-only payload for `GET /api/v1/gov-web/rules`.
     *
     * @return array{
     *     guide: array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string},
     *     axes: list<array{key: string, label_ar: string, weight: int}>,
     *     rules: list<array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}>
     * }
     */
    public function rulesPayload(): array
    {
        return [
            'guide' => $this->catalog->guide(),
            'axes' => $this->catalog->axes(),
            'rules' => $this->catalog->rules(),
        ];
    }

    public static function extractCanonicalHost(string $url): string
    {
        $host = parse_url($url, PHP_URL_HOST);
        if (! is_string($host) || trim($host) === '') {
            return '';
        }

        $lower = strtolower(trim($host, " .\t\n\r\0\x0B"));

        return (string) preg_replace('/^www\./', '', $lower);
    }

    public static function isGovSyHost(string $host): bool
    {
        $normalized = strtolower(trim($host, '.'));

        return $normalized === 'gov.sy' || str_ends_with($normalized, '.gov.sy');
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return array{
     *     total_sites: int,
     *     gov_sy_total: int,
     *     audited_sites: int,
     *     up_count: int,
     *     degraded_count: int,
     *     geo_blocked_count: int,
     *     soft_404_count: int,
     *     down_count: int,
     *     unchecked_count: int,
     *     average_score: int|null,
     *     ministries_average_score: int|null,
     *     median_response_time_ms: int|null,
     *     last_checked_at: string|null
     * }
     */
    private function computeSummary(Collection $sites): array
    {
        $audited = $sites->filter(static fn (GovWebSite $s): bool => $s->latest_score !== null);
        $ministriesAudited = $audited->filter(static fn (GovWebSite $s): bool => $s->category === 'ministry');

        $responseTimes = $sites
            ->pluck('latest_response_time_ms')
            ->filter(static fn ($v): bool => is_int($v) && $v > 0)
            ->sort()
            ->values();

        $medianMs = null;
        $rtCount = $responseTimes->count();
        if ($rtCount > 0) {
            $mid = intdiv($rtCount, 2);
            $medianMs = $rtCount % 2 === 1
                ? (int) $responseTimes[$mid]
                : (int) round(($responseTimes[$mid - 1] + $responseTimes[$mid]) / 2);
        }

        /** @var Carbon|null $lastChecked */
        $lastChecked = $sites->pluck('latest_checked_at')->filter()->max();

        return [
            'total_sites' => $sites->count(),
            'gov_sy_total' => $sites->where('is_gov_sy', true)->count(),
            'audited_sites' => $audited->count(),
            'up_count' => $sites->where('latest_health_status', 'up')->count(),
            'degraded_count' => $sites->where('latest_health_status', 'degraded')->count(),
            'geo_blocked_count' => $sites->where('latest_health_status', 'geo_blocked')->count(),
            'soft_404_count' => $sites->where('latest_health_status', 'soft_404')->count(),
            'down_count' => $sites->where('latest_health_status', 'down')->count(),
            'unchecked_count' => $sites->where('latest_health_status', 'unchecked')->count(),
            'average_score' => $audited->isNotEmpty() ? (int) round((float) $audited->avg('latest_score')) : null,
            'ministries_average_score' => $ministriesAudited->isNotEmpty()
                ? (int) round((float) $ministriesAudited->avg('latest_score'))
                : null,
            'median_response_time_ms' => $medianMs,
            'last_checked_at' => $lastChecked?->toIso8601String(),
        ];
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return array{identity_domain: int|null, security_tls: int|null, design_accessibility: int|null, content_services: int|null}
     */
    private function computeAxisAverages(Collection $sites): array
    {
        $totals = [
            'identity_domain' => [0, 0],
            'security_tls' => [0, 0],
            'design_accessibility' => [0, 0],
            'content_services' => [0, 0],
        ];

        foreach ($sites as $site) {
            $audit = $site->latestAudit;
            if ($audit === null || ! is_array($audit->axis_scores)) {
                continue;
            }
            foreach (array_keys($totals) as $key) {
                if (isset($audit->axis_scores[$key]) && is_numeric($audit->axis_scores[$key])) {
                    $totals[$key][0] += (int) $audit->axis_scores[$key];
                    $totals[$key][1] += 1;
                }
            }
        }

        return [
            'identity_domain' => $totals['identity_domain'][1] > 0 ? (int) round($totals['identity_domain'][0] / $totals['identity_domain'][1]) : null,
            'security_tls' => $totals['security_tls'][1] > 0 ? (int) round($totals['security_tls'][0] / $totals['security_tls'][1]) : null,
            'design_accessibility' => $totals['design_accessibility'][1] > 0 ? (int) round($totals['design_accessibility'][0] / $totals['design_accessibility'][1]) : null,
            'content_services' => $totals['content_services'][1] > 0 ? (int) round($totals['content_services'][0] / $totals['content_services'][1]) : null,
        ];
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return list<array{category: string, count: int, audited_count: int, average_score: int|null}>
     */
    private function computeCategoryBreakdown(Collection $sites): array
    {
        $out = [];
        foreach (GovWebRules::CATEGORIES as $cat) {
            $group = $sites->where('category', $cat);
            if ($group->isEmpty()) {
                continue;
            }
            $audited = $group->filter(static fn (GovWebSite $s): bool => $s->latest_score !== null);
            $out[] = [
                'category' => $cat,
                'count' => $group->count(),
                'audited_count' => $audited->count(),
                'average_score' => $audited->isNotEmpty() ? (int) round((float) $audited->avg('latest_score')) : null,
            ];
        }

        return $out;
    }

    private function normalizeHttpUrl(string $raw): ?string
    {
        $url = trim($raw);
        if ($url === '') {
            return null;
        }
        if (! preg_match('#^https?://#i', $url)) {
            $url = 'https://'.$url;
        }
        $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        $host = parse_url($url, PHP_URL_HOST);

        if (! in_array($scheme, ['http', 'https'], true) || ! is_string($host) || trim($host) === '') {
            return null;
        }

        return $url;
    }

    private function uniqueSlug(string $base): string
    {
        $candidate = strtolower(rtrim(substr(Str::slug($base), 0, 140), '-'));
        if ($candidate === '') {
            $candidate = 'site-'.Str::lower(Str::random(6));
        }

        $slug = $candidate;
        $counter = 2;
        while (GovWebSite::query()->where('slug', $slug)->exists()) {
            $slug = substr($candidate, 0, 130).'-'.$counter;
            $counter++;
        }

        return $slug;
    }

    /**
     * @throws ActionNotAllowed
     */
    private function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }

    /**
     * Map active `official_entity_id` => compact `/gov-web` health & score badge summary.
     *
     * @return array<string, array{slug: string, score: int|null, health_status: string, checked_at: string|null}>
     */
    public function summariesByEntityId(): array
    {
        try {
            $sites = GovWebSite::query()
                ->where('is_active', true)
                ->whereNotNull('official_entity_id')
                ->get(['slug', 'official_entity_id', 'latest_score', 'latest_health_status', 'latest_checked_at']);
        } catch (\Throwable) {
            return [];
        }

        $map = [];
        foreach ($sites as $site) {
            $entityId = (string) $site->official_entity_id;
            if ($entityId === '' || isset($map[$entityId])) {
                continue;
            }
            $map[$entityId] = [
                'slug' => (string) $site->slug,
                'score' => $site->latest_score !== null ? (int) $site->latest_score : null,
                'health_status' => (string) $site->latest_health_status,
                'checked_at' => $site->latest_checked_at?->toIso8601String(),
            ];
        }

        return $map;
    }
}
