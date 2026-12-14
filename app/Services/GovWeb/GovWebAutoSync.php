<?php

namespace App\Services\GovWeb;

use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\Promises\SpeakerDirectory;
use App\Services\Sites\SyrianSitesDirectory;
use App\Support\CanonicalHost;
use App\Support\Facts;
use Illuminate\Contracts\Cache\LockProvider;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Write-time and batch synchronization from authoritative directory models
 * (`OfficialEntity`, `GovApp`, `SyrianSite`) into `/gov-web` (`gov_web_sites`),
 * preserving audit history while keeping row ownership and URL snapshots clean.
 */
final class GovWebAutoSync
{
    /** @var array<string, string> */
    private const ENTITY_CATEGORY_MAP = [
        'ministries' => 'ministry',
        'governorates' => 'governorate',
        'authorities_agencies' => 'authority',
        'universities' => 'university',
        'media_organizations' => 'media',
        'embassies' => 'embassy',
    ];

    /** @var array<string, true> */
    private static array $heldLocks = [];

    /**
     * Build map of `official_entity_id` => preferred ministry slug, preferring
     * current ministries over historical (merged/split/abolished) ones.
     *
     * @return array<string, string>
     */
    public function ministrySlugMap(): array
    {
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

        return $ministryByEntityId;
    }

    /**
     * Resolve the single deterministic `SyrianSite` winner eligible for `/gov-web`
     * tracking on `$host` (`orderBy('sort_order')->orderBy('id')`).
     *
     * Both write-time sync and bulk `syncFromDirectories()` use this rule so
     * multiple `SyrianSite` entries on one host never overwrite each other.
     */
    public function winningSyrianSiteForHost(string $host, ?int $excludeSiteId = null): ?SyrianSite
    {
        if ($host === '' || ! Schema::hasTable('syrian_sites')) {
            return null;
        }

        $query = SyrianSite::query()
            ->where('is_active', true)
            ->where('canonical_host', $host)
            ->orderBy('sort_order')
            ->orderBy('id');

        if ($excludeSiteId !== null && $excludeSiteId > 0) {
            $query->where('id', '!=', $excludeSiteId);
        }

        if (! CanonicalHost::isGovSyHost($host)) {
            $query->where('track_in_gov_web', true);
        }

        $authoritativeUrls = $this->authoritativeUrlsForHost($host);

        foreach ($query->get() as $candidate) {
            $url = CanonicalHost::normalizeHttpUrl((string) $candidate->url);
            if ($url === null) {
                continue;
            }

            if ($authoritativeUrls !== [] && $this->isRedundantAgainstAuthoritative($url, $authoritativeUrls)) {
                continue;
            }

            return $candidate;
        }

        return null;
    }

    /**
     * Promote the next eligible tracked `SyrianSite` on `$host` (if any) when a
     * previous host winner is deactivated, untracked, deleted, or moves hosts.
     */
    public function promoteSyrianSiteOnHost(string $host, ?int $excludeSiteId = null): void
    {
        if ($host === '' || ! Schema::hasTable('gov_web_sites')) {
            return;
        }

        $runnerUp = $this->winningSyrianSiteForHost($host, $excludeSiteId);
        if ($runnerUp !== null) {
            $this->syncSyrianSite($runnerUp);
        }
    }

    public function syncOfficialEntity(OfficialEntity $entity): void
    {
        $this->syncOfficialEntityWithOutcome($entity);
    }

    /**
     * Sync every entity belonging to a category (e.g. after toggling category visibility).
     */
    public function syncOfficialCategory(OfficialCategory $category): void
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return;
        }

        $ministryMap = $this->ministrySlugMap();

        OfficialEntity::query()
            ->where('category_id', (string) $category->id)
            ->orderBy('order_column')
            ->get()
            ->each(function (OfficialEntity $entity) use ($category, $ministryMap): void {
                $entity->setRelation('category', $category);
                $this->syncOfficialEntityWithOutcome($entity, $ministryMap);
            });
    }

    /**
     * Deactivate any `GovWebSite` row owned by an `OfficialEntity` without deleting
     * its audit history. Pass `$detach = true` on permanent entity deletion so
     * creating a new entity with the same string ID never inherits the deleted
     * entity's row, audit snapshot, or manual checks.
     */
    public function deactivateOfficialEntity(string $entityId, bool $detach = false): void
    {
        if ($entityId === '' || ! Schema::hasTable('gov_web_sites')) {
            return;
        }

        $appsToResync = $this->withSourceLock(
            'official_entity:'.$entityId,
            fn (): array => $this->deactivateOfficialEntityUnlocked($entityId, $detach),
        );

        $this->resyncDetachedGovApps($appsToResync);
    }

    /**
     * @return list<string> Active `gov_app_id` values detached from deactivated entity rows that must be re-synced.
     */
    private function deactivateOfficialEntityUnlocked(string $entityId, bool $detach): array
    {
        $rows = GovWebSite::query()
            ->where('official_entity_id', $entityId)
            ->whereNull('syrian_site_id')
            ->where(fn ($q) => $q->where('category', '!=', 'govapp')->orWhereNull('gov_app_id'))
            ->get();

        $appsToResync = [];

        foreach ($rows as $row) {
            if (! $row->is_active && ! $detach && ($row->gov_app_id === null || $row->gov_app_id === '')) {
                continue;
            }

            $detachedAppId = DB::transaction(function () use ($row, $entityId, $detach): ?string {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($row->id)->lockForUpdate()->first();
                if ($locked === null || $locked->official_entity_id !== $entityId || ! $this->isEntityOwned($locked)) {
                    return null;
                }

                $dirty = false;
                $resyncAppId = null;

                if ($locked->gov_app_id !== null && $locked->gov_app_id !== '') {
                    $candidateAppId = (string) $locked->gov_app_id;
                    if ($this->findEligibleGovApp($candidateAppId) !== null) {
                        $locked->gov_app_id = null;
                        $dirty = true;
                        $resyncAppId = $candidateAppId;
                    }
                }

                if ($locked->is_active) {
                    $locked->is_active = false;
                    $dirty = true;
                }
                if ($detach) {
                    $locked->official_entity_id = null;
                    $dirty = true;
                }
                if ($dirty) {
                    $locked->save();
                }

                return $resyncAppId;
            }, 5);

            if ($detachedAppId !== null) {
                $appsToResync[] = $detachedAppId;
            }
        }

        if ($detach) {
            // Clear attribution references on non-entity-owned rows (e.g. govapp or syrian_site)
            // so permanent deletion leaves no dangling official_entity_id links.
            GovWebSite::query()
                ->where('official_entity_id', $entityId)
                ->update(['official_entity_id' => null]);
        }

        return array_values(array_unique($appsToResync));
    }

    /**
     * @param  array<string, string>|null  $ministryByEntityId
     * @return 'created'|'updated'|'skipped'
     */
    public function syncOfficialEntityWithOutcome(OfficialEntity $entity, ?array $ministryByEntityId = null): string
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return 'skipped';
        }

        $entityId = (string) $entity->id;
        if ($entityId === '') {
            return 'skipped';
        }

        $appsToResync = [];

        $outcome = $this->withSourceLock('official_entity:'.$entityId, function () use (
            $entityId,
            $ministryByEntityId,
            &$appsToResync,
        ): string {
            $fresh = OfficialEntity::with('category')->whereKey($entityId)->first();
            if ($fresh === null) {
                $appsToResync = $this->deactivateOfficialEntityUnlocked($entityId, detach: true);

                return 'skipped';
            }

            $categoryId = (string) $fresh->category_id;
            $category = $fresh->category;

            $rawUrl = is_array($fresh->socials) ? ($fresh->socials['website'] ?? null) : null;
            $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
            $host = $url !== null ? CanonicalHost::extract($url) : '';

            $eligible = (bool) $fresh->is_active
                && $category !== null
                && (bool) $category->is_active
                && ! in_array($categoryId, SpeakerDirectory::PEOPLE_CATEGORIES, true)
                && $url !== null
                && $host !== '';

            if (! $eligible) {
                $appsToResync = $this->deactivateOfficialEntityUnlocked($entityId, detach: false);

                return 'skipped';
            }

            $ministryMap = $ministryByEntityId ?? $this->ministrySlugMap();
            $mappedCategory = self::ENTITY_CATEGORY_MAP[$categoryId] ?? 'other';
            $ministrySlug = $ministryMap[$entityId] ?? null;

            $findOwned = static fn (): ?GovWebSite => GovWebSite::query()
                ->where('official_entity_id', $entityId)
                ->whereNull('syrian_site_id')
                ->where(fn ($q) => $q->where('category', '!=', 'govapp')->orWhereNull('gov_app_id'))
                ->first();

            $existing = $findOwned();

            if ($existing === null) {
                // Only adopt an active unlinked same-host row, and NEVER hijack a
                // SyrianSite subportal row whose normalized URL differs from the entity's URL.
                $candidates = GovWebSite::query()
                    ->where('canonical_host', $host)
                    ->where('is_active', true)
                    ->whereNull('official_entity_id')
                    ->orderByRaw('CASE WHEN syrian_site_id IS NULL THEN 0 ELSE 1 END')
                    ->get();

                foreach ($candidates as $candidate) {
                    if ($candidate->syrian_site_id === null || $this->urlsMatch($candidate->url, $url)) {
                        $existing = $candidate;
                        break;
                    }
                }
            }

            if ($existing !== null) {
                $detachedAppId = null;

                $updateStatus = DB::transaction(function () use (
                    $existing,
                    $fresh,
                    $entityId,
                    $url,
                    $host,
                    $mappedCategory,
                    $ministrySlug,
                    &$detachedAppId,
                ): string {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked === null) {
                        return 'retry_create';
                    }

                    if ($locked->official_entity_id !== $entityId) {
                        if (
                            $locked->official_entity_id !== null
                            || ! $locked->is_active
                            || ($locked->syrian_site_id !== null && ! $this->urlsMatch($locked->url, $url))
                        ) {
                            return 'retry_create';
                        }
                    }

                    if (
                        $locked->canonical_host !== ''
                        && $locked->canonical_host !== $host
                        && $locked->gov_app_id !== null
                        && $locked->gov_app_id !== ''
                    ) {
                        $detachedAppId = (string) $locked->gov_app_id;
                        $locked->gov_app_id = null;
                    }

                    $locked->fill([
                        'name_ar' => trim((string) ($fresh->name_ar ?: $fresh->name)),
                        'name_en' => trim((string) $fresh->name) !== '' ? trim((string) $fresh->name) : $locked->name_en,
                        'url' => $url,
                        'canonical_host' => $host,
                        'category' => $mappedCategory,
                        'official_entity_id' => $entityId,
                        'syrian_site_id' => null,
                        'ministry_slug' => $ministrySlug ?? $locked->ministry_slug,
                        'is_gov_sy' => CanonicalHost::isGovSyHost($host),
                        'is_active' => true,
                    ]);

                    if (! $locked->isDirty()) {
                        return 'skipped';
                    }

                    if ($locked->isDirty('url')) {
                        $this->resetLatestSnapshot($locked);
                    }
                    $locked->save();

                    return 'updated';
                }, 5);

                if ($detachedAppId !== null) {
                    $appsToResync[] = $detachedAppId;
                }

                if ($updateStatus !== 'retry_create') {
                    return $updateStatus;
                }
            }

            $baseSlug = $ministrySlug ?: Str::slug($entityId) ?: str_replace('.', '-', $host);
            $result = $this->createWithSlugRetry(
                $baseSlug,
                $findOwned,
                static fn (string $slug): array => [
                    'slug' => $slug,
                    'name_ar' => trim((string) ($fresh->name_ar ?: $fresh->name)),
                    'name_en' => trim((string) $fresh->name) !== '' ? trim((string) $fresh->name) : null,
                    'url' => $url,
                    'canonical_host' => $host,
                    'category' => $mappedCategory,
                    'official_entity_id' => $entityId,
                    'ministry_slug' => $ministrySlug,
                    'is_gov_sy' => CanonicalHost::isGovSyHost($host),
                    'is_active' => true,
                    'latest_health_status' => 'unchecked',
                ],
            );

            return $result['created'] ? 'created' : 'skipped';
        });

        $this->resyncDetachedGovApps($appsToResync);

        return $outcome;
    }

    public function syncGovApp(GovApp $app): void
    {
        $this->syncGovAppWithOutcome($app);
    }

    /**
     * Deactivate a `GovApp`-owned `GovWebSite` row, or detach `gov_app_id = null`
     * when the app is sharing a row owned by an `OfficialEntity` or `SyrianSite`
     * (keeping the owning row active).
     */
    public function deactivateGovApp(string $appId): void
    {
        if ($appId === '' || ! Schema::hasTable('gov_web_sites')) {
            return;
        }

        $this->withSourceLock('gov_app:'.$appId, function () use ($appId): void {
            $this->deactivateGovAppUnlocked($appId);
        });
    }

    private function deactivateGovAppUnlocked(string $appId): void
    {
        $rows = GovWebSite::query()
            ->where('gov_app_id', $appId)
            ->get();

        foreach ($rows as $row) {
            DB::transaction(function () use ($row, $appId): void {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($row->id)->lockForUpdate()->first();
                if ($locked === null || $locked->gov_app_id !== $appId) {
                    return;
                }

                if ($this->isSharedNonAppOwned($locked)) {
                    $locked->gov_app_id = null;
                    $locked->save();

                    return;
                }

                if ($locked->is_active) {
                    $locked->is_active = false;
                    $locked->save();
                }
            }, 5);
        }
    }

    /**
     * @param  array<string, string>|null  $ministryByEntityId
     * @return 'created'|'updated'|'skipped'
     */
    public function syncGovAppWithOutcome(GovApp $app, ?array $ministryByEntityId = null): string
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return 'skipped';
        }

        $appId = (string) $app->id;
        if ($appId === '') {
            return 'skipped';
        }

        return $this->withSourceLock('gov_app:'.$appId, function () use ($appId, $ministryByEntityId): string {
            $fresh = GovApp::withTrashed()->whereKey($appId)->first();
            if ($fresh === null || $fresh->trashed()) {
                $this->deactivateGovAppUnlocked($appId);

                return 'skipped';
            }

            $rawUrl = is_array($fresh->links) ? ($fresh->links['official'] ?? null) : null;
            $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
            $host = $url !== null ? CanonicalHost::extract($url) : '';

            $eligible = (bool) $fresh->is_active
                && $url !== null
                && $host !== '';

            if (! $eligible) {
                $this->deactivateGovAppUnlocked($appId);

                return 'skipped';
            }

            $ministryMap = $ministryByEntityId ?? $this->ministrySlugMap();
            $ministrySlug = is_string($fresh->official_entity_id)
                ? ($ministryMap[$fresh->official_entity_id] ?? null)
                : null;

            $findExisting = static fn (): ?GovWebSite => GovWebSite::query()
                ->where('gov_app_id', $appId)
                ->first();

            $existing = $findExisting();

            // If this app was previously linked onto an OfficialEntity-owned or
            // SyrianSite-owned row: preserve the owning row untouched while hosts
            // still match, or detach gov_app_id if the app moved to a different host
            // so the new host is tracked separately without overwriting the owner's URL.
            if ($existing !== null && $this->isSharedNonAppOwned($existing)) {
                if ($existing->canonical_host === $host) {
                    return 'skipped';
                }

                DB::transaction(function () use ($existing, $appId): void {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked !== null && $locked->gov_app_id === $appId && $this->isSharedNonAppOwned($locked)) {
                        $locked->gov_app_id = null;
                        $locked->save();
                    }
                }, 5);
                $existing = null;
            }

            if ($existing === null) {
                // Only attach to an ACTIVE same-host row; never attach an active app
                // to an inactive row where it would remain hidden. Never overwrite the
                // owning row's URL when attaching.
                $existingByHost = GovWebSite::query()
                    ->where('canonical_host', $host)
                    ->where('is_active', true)
                    ->orderByRaw('CASE WHEN gov_app_id IS NULL THEN 0 ELSE 1 END')
                    ->first();

                if ($existingByHost !== null) {
                    $attachOutcome = DB::transaction(function () use ($existingByHost, $appId, $host): string {
                        /** @var GovWebSite|null $locked */
                        $locked = GovWebSite::query()->whereKey($existingByHost->id)->lockForUpdate()->first();
                        if ($locked === null || ! $locked->is_active || $locked->canonical_host !== $host) {
                            return 'moved';
                        }
                        if ($locked->gov_app_id === $appId) {
                            return 'occupied';
                        }
                        if ($locked->gov_app_id !== null) {
                            return 'occupied';
                        }

                        $locked->gov_app_id = $appId;
                        $locked->save();

                        return 'attached';
                    }, 5);

                    if ($attachOutcome === 'attached') {
                        return 'updated';
                    }
                    if ($attachOutcome === 'occupied') {
                        return 'skipped';
                    }
                }
            }

            if ($existing !== null) {
                $didUpdate = DB::transaction(function () use ($existing, $fresh, $url, $host, $ministrySlug): bool {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked === null) {
                        return false;
                    }

                    if ($this->isSharedNonAppOwned($locked)) {
                        return false;
                    }

                    $locked->fill([
                        'name_ar' => trim((string) ($fresh->name_ar ?: $fresh->name)),
                        'name_en' => trim((string) $fresh->name) !== '' ? trim((string) $fresh->name) : $locked->name_en,
                        'url' => $url,
                        'canonical_host' => $host,
                        'category' => 'govapp',
                        'official_entity_id' => $fresh->official_entity_id ?: null,
                        'ministry_slug' => $ministrySlug ?? $locked->ministry_slug,
                        'is_gov_sy' => CanonicalHost::isGovSyHost($host),
                        'is_active' => true,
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

                return $didUpdate ? 'updated' : 'skipped';
            }

            $result = $this->createWithSlugRetry(
                'app-'.Str::slug($appId),
                $findExisting,
                static fn (string $slug): array => [
                    'slug' => $slug,
                    'name_ar' => trim((string) ($fresh->name_ar ?: $fresh->name)),
                    'name_en' => trim((string) $fresh->name) !== '' ? trim((string) $fresh->name) : null,
                    'url' => $url,
                    'canonical_host' => $host,
                    'category' => 'govapp',
                    'official_entity_id' => $fresh->official_entity_id ?: null,
                    'gov_app_id' => $appId,
                    'ministry_slug' => $ministrySlug,
                    'is_gov_sy' => CanonicalHost::isGovSyHost($host),
                    'is_active' => true,
                    'latest_health_status' => 'unchecked',
                ],
            );

            return $result['created'] ? 'created' : 'skipped';
        });
    }

    public function syncSyrianSite(SyrianSite $site): void
    {
        $this->syncSyrianSiteWithOutcome($site);
    }

    /**
     * Deactivate or transfer ownership of any `GovWebSite` row owned by a `SyrianSite`
     * (`syrian_site_id = $siteId`), regardless of whether `official_entity_id` attribution
     * is set.
     *
     * Pass `$detach = true` before permanently deleting the `SyrianSite` so `syrian_site_id`
     * is cleared atomically alongside `is_active = false` (instead of relying on FK
     * `nullOnDelete` leaving an orphaned active row).
     */
    public function deactivateSyrianSite(int $siteId, bool $detach = false, bool $promoteRunnerUp = true): void
    {
        if ($siteId <= 0 || ! Schema::hasTable('gov_web_sites')) {
            return;
        }

        [$appsToResync, $vacatedHosts] = $this->withSourceLock(
            'syrian_site:'.$siteId,
            fn (): array => $this->deactivateSyrianSiteUnlocked($siteId, $detach),
        );

        $this->resyncDetachedGovApps($appsToResync);

        if ($promoteRunnerUp) {
            foreach ($vacatedHosts as $oldHost) {
                $this->promoteSyrianSiteOnHost($oldHost, excludeSiteId: $siteId);
            }
        }
    }

    /**
     * @return array{0: list<string>, 1: list<string>} Tuple of [detachedAppIds, vacatedHosts].
     */
    private function deactivateSyrianSiteUnlocked(int $siteId, bool $detach): array
    {
        $rows = GovWebSite::query()
            ->where('syrian_site_id', $siteId)
            ->get();

        $appsToResync = [];
        $vacatedHosts = [];

        foreach ($rows as $row) {
            $result = DB::transaction(function () use ($row, $siteId, $detach): array {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($row->id)->lockForUpdate()->first();
                if ($locked === null || (int) $locked->syrian_site_id !== $siteId) {
                    return [null, null];
                }

                $rowHost = (string) $locked->canonical_host;

                // If the linked OfficialEntity's own active website has the exact same
                // normalized target URL, hand ownership cleanly to the OfficialEntity.
                if ($locked->official_entity_id !== null && $locked->official_entity_id !== '') {
                    $entity = OfficialEntity::with('category')->whereKey($locked->official_entity_id)->first();
                    if (
                        $entity !== null
                        && (bool) $entity->is_active
                        && $entity->category !== null
                        && (bool) $entity->category->is_active
                        && ! in_array((string) $entity->category_id, SpeakerDirectory::PEOPLE_CATEGORIES, true)
                    ) {
                        $rawEntityUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                        if (is_string($rawEntityUrl) && $this->urlsMatch($rawEntityUrl, $locked->url)) {
                            $locked->syrian_site_id = null;
                            $locked->save();

                            return [null, null];
                        }
                    }
                }

                // If an active GovApp is attached:
                //  - When normalized URLs match, hand the row cleanly to the GovApp in-place.
                //  - When URLs differ (e.g. /home vs /app), NEVER transfer the SyrianSite's
                //    audit history onto the GovApp; detach gov_app_id, deactivate the
                //    SyrianSite row, and re-sync the GovApp onto its own clean row.
                $resyncAppId = null;
                if ($locked->gov_app_id !== null && $locked->gov_app_id !== '') {
                    $activeApp = $this->findEligibleGovApp((string) $locked->gov_app_id);
                    if ($activeApp !== null) {
                        $rawAppUrl = is_array($activeApp->links) ? ($activeApp->links['official'] ?? null) : null;
                        if (is_string($rawAppUrl) && $this->urlsMatch($rawAppUrl, $locked->url)) {
                            $locked->syrian_site_id = null;
                            $locked->category = 'govapp';
                            $locked->official_entity_id = $activeApp->official_entity_id ?: null;
                            $locked->save();

                            return [null, null];
                        }

                        $resyncAppId = (string) $activeApp->id;
                        $locked->gov_app_id = null;
                    }
                }

                $dirty = $resyncAppId !== null;
                if ($locked->is_active) {
                    $locked->is_active = false;
                    $dirty = true;
                }
                if ($detach) {
                    $locked->syrian_site_id = null;
                    $dirty = true;
                }
                if ($dirty) {
                    $locked->save();
                }

                return [$resyncAppId, $rowHost !== '' ? $rowHost : null];
            }, 5);

            if ($result[0] !== null) {
                $appsToResync[] = $result[0];
            }
            if ($result[1] !== null) {
                $vacatedHosts[] = $result[1];
            }
        }

        return [
            array_values(array_unique($appsToResync)),
            array_values(array_unique($vacatedHosts)),
        ];
    }

    /**
     * @param  array<string, string>|null  $ministryByEntityId
     * @return 'created'|'updated'|'skipped'
     */
    public function syncSyrianSiteWithOutcome(SyrianSite $site, ?array $ministryByEntityId = null): string
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return 'skipped';
        }

        $siteId = (int) $site->id;
        if ($siteId <= 0) {
            return 'skipped';
        }

        $postAppsToResync = [];
        $postVacatedHosts = [];

        $outcome = $this->withSourceLock('syrian_site:'.$siteId, function () use (
            $siteId,
            $ministryByEntityId,
            &$postAppsToResync,
            &$postVacatedHosts,
        ): string {
            $fresh = SyrianSite::query()->whereKey($siteId)->first();
            if ($fresh === null) {
                [$postAppsToResync, $postVacatedHosts] = $this->deactivateSyrianSiteUnlocked($siteId, detach: true);

                return 'skipped';
            }

            $url = CanonicalHost::normalizeHttpUrl((string) $fresh->url);
            $host = $url !== null ? CanonicalHost::extract($url) : '';
            $isGovSy = $host !== '' && CanonicalHost::isGovSyHost($host);

            $shouldTrack = (bool) $fresh->is_active
                && $url !== null
                && $host !== ''
                && ((bool) $fresh->track_in_gov_web || $isGovSy);

            if (! $shouldTrack) {
                [$postAppsToResync, $postVacatedHosts] = $this->deactivateSyrianSiteUnlocked($siteId, detach: false);

                return 'skipped';
            }

            $ministryMap = $ministryByEntityId ?? $this->ministrySlugMap();
            $ministrySlug = is_string($fresh->official_entity_id) && $fresh->official_entity_id !== ''
                ? ($ministryMap[$fresh->official_entity_id] ?? null)
                : null;

            // Deterministic single-winner selection per canonical host shared with
            // bulk sync so multiple SyrianSite rows on the same host never ping-pong.
            $winner = $this->winningSyrianSiteForHost($host);
            if ($winner === null || (int) $winner->id !== $siteId) {
                [$postAppsToResync, $postVacatedHosts] = $this->deactivateSyrianSiteUnlocked($siteId, detach: false);

                return 'skipped';
            }

            $findOwned = static fn (): ?GovWebSite => GovWebSite::query()
                ->where('syrian_site_id', $siteId)
                ->first();

            $existingBySiteId = $findOwned();

            // If an active OfficialEntity or GovApp already owns this canonical host
            // at the root or same URL, yield without overwriting its URL or creating a duplicate.
            $activeAuthoritativeOnHost = GovWebSite::query()
                ->where('canonical_host', $host)
                ->where('is_active', true)
                ->whereNull('syrian_site_id')
                ->where(fn ($q) => $q->whereNotNull('official_entity_id')->orWhereNotNull('gov_app_id'))
                ->first();

            if (
                $activeAuthoritativeOnHost !== null
                && (
                    $this->urlsMatch($activeAuthoritativeOnHost->url, $url)
                    || ! SyrianSitesDirectory::hasMeaningfulSubPath($url)
                )
            ) {
                if ($existingBySiteId !== null) {
                    [$postAppsToResync, $postVacatedHosts] = $this->deactivateSyrianSiteUnlocked($siteId, detach: false);
                }

                return 'skipped';
            }

            // If a different SyrianSite previously held an active row on this host,
            // deactivate that losing row (preserving its history) instead of hijacking it.
            $losingSyrianRows = GovWebSite::query()
                ->where('canonical_host', $host)
                ->where('is_active', true)
                ->whereNotNull('syrian_site_id')
                ->where('syrian_site_id', '!=', $siteId)
                ->get(['syrian_site_id']);

            foreach ($losingSyrianRows as $losingRow) {
                if ($losingRow->syrian_site_id !== null) {
                    $this->deactivateSyrianSite((int) $losingRow->syrian_site_id, detach: false, promoteRunnerUp: false);
                }
            }

            $baseSlug = Str::slug((string) ($fresh->slug ?: str_replace('.', '-', $host)));
            $candidateSlug = $baseSlug !== '' ? $baseSlug : str_replace('.', '-', $host);

            $target = $existingBySiteId;
            if ($target === null) {
                // Never hijack a row owned by a different syrian_site_id, OfficialEntity,
                // or GovApp, and never resurrect an inactive detached row.
                $target = GovWebSite::query()
                    ->where('canonical_host', $host)
                    ->where('is_active', true)
                    ->whereNull('official_entity_id')
                    ->whereNull('gov_app_id')
                    ->whereNull('syrian_site_id')
                    ->first();
            }
            if ($target === null) {
                $target = GovWebSite::query()
                    ->where('slug', $candidateSlug)
                    ->where('is_active', true)
                    ->whereNull('official_entity_id')
                    ->whereNull('gov_app_id')
                    ->whereNull('syrian_site_id')
                    ->first();
            }

            if ($target !== null) {
                $detachedAppId = null;
                $movedFromHost = null;

                $updateStatus = DB::transaction(function () use (
                    $target,
                    $fresh,
                    $siteId,
                    $url,
                    $host,
                    $isGovSy,
                    $ministrySlug,
                    &$detachedAppId,
                    &$movedFromHost,
                ): string {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($target->id)->lockForUpdate()->first();
                    if ($locked === null) {
                        return 'retry_create';
                    }

                    if ($locked->syrian_site_id !== null && (int) $locked->syrian_site_id !== $siteId) {
                        return 'retry_create';
                    }

                    if (
                        (int) ($locked->syrian_site_id ?? 0) !== $siteId
                        && ($locked->official_entity_id !== null || $locked->gov_app_id !== null || ! $locked->is_active)
                    ) {
                        return 'retry_create';
                    }

                    if ($locked->canonical_host !== '' && $locked->canonical_host !== $host) {
                        $movedFromHost = (string) $locked->canonical_host;
                        if ($locked->gov_app_id !== null && $locked->gov_app_id !== '') {
                            $detachedAppId = (string) $locked->gov_app_id;
                            $locked->gov_app_id = null;
                        }
                    }

                    $locked->fill([
                        'name_ar' => trim((string) $fresh->name),
                        'url' => $url,
                        'canonical_host' => $host,
                        'syrian_site_id' => $siteId,
                        'official_entity_id' => $fresh->official_entity_id ?: null,
                        'ministry_slug' => $ministrySlug ?? $locked->ministry_slug,
                        'is_gov_sy' => $isGovSy,
                        'is_active' => true,
                    ]);

                    if (! $locked->isDirty()) {
                        return 'skipped';
                    }

                    if ($locked->isDirty('url')) {
                        $this->resetLatestSnapshot($locked);
                    }
                    $locked->save();

                    return 'updated';
                }, 5);

                if ($detachedAppId !== null) {
                    $postAppsToResync[] = $detachedAppId;
                }
                if ($movedFromHost !== null) {
                    $postVacatedHosts[] = $movedFromHost;
                }

                if ($updateStatus !== 'retry_create') {
                    return $updateStatus;
                }
            }

            $result = $this->createWithSlugRetry(
                $candidateSlug,
                $findOwned,
                static fn (string $slug): array => [
                    'slug' => $slug,
                    'name_ar' => trim((string) $fresh->name),
                    'name_en' => null,
                    'url' => $url,
                    'canonical_host' => $host,
                    'category' => 'authority',
                    'syrian_site_id' => $siteId,
                    'official_entity_id' => $fresh->official_entity_id ?: null,
                    'gov_app_id' => null,
                    'ministry_slug' => $ministrySlug,
                    'is_gov_sy' => $isGovSy,
                    'is_active' => true,
                    'latest_health_status' => 'unchecked',
                ],
            );

            return $result['created'] ? 'created' : 'skipped';
        });

        $this->resyncDetachedGovApps($postAppsToResync);

        foreach (array_values(array_unique($postVacatedHosts)) as $oldHost) {
            $this->promoteSyrianSiteOnHost($oldHost, excludeSiteId: $siteId);
        }

        return $outcome;
    }

    /**
     * Whether this row is owned by an `OfficialEntity` (not by a `SyrianSite` or `GovApp`).
     */
    private function isEntityOwned(GovWebSite $row): bool
    {
        return $row->syrian_site_id === null
            && $row->official_entity_id !== null
            && $row->official_entity_id !== ''
            && ($row->category !== 'govapp' || $row->gov_app_id === null);
    }

    /**
     * Whether this row is owned by another upstream source (`OfficialEntity` or `SyrianSite`)
     * rather than by a `GovApp`.
     */
    private function isSharedNonAppOwned(GovWebSite $row): bool
    {
        return $row->syrian_site_id !== null || $this->isEntityOwned($row);
    }

    private function urlsMatch(?string $a, ?string $b): bool
    {
        $normA = $this->comparableUrl($a);
        $normB = $this->comparableUrl($b);

        return $normA !== null && $normA === $normB;
    }

    private function comparableUrl(?string $raw): ?string
    {
        $url = CanonicalHost::normalizeHttpUrl($raw);
        if ($url === null) {
            return null;
        }

        $host = CanonicalHost::extract($url);
        if ($host === '') {
            return null;
        }

        $path = parse_url($url, PHP_URL_PATH);
        $trimmedPath = is_string($path) ? trim($path, '/') : '';
        $query = parse_url($url, PHP_URL_QUERY);
        $trimmedQuery = is_string($query) ? trim($query) : '';

        return $host.'/'.$trimmedPath.($trimmedQuery !== '' ? '?'.$trimmedQuery : '');
    }

    /**
     * Invalidate cached latest-audit fields and manual checks when the target URL changes
     * so previous URL evidence is never applied to its replacement (`gov_web_audits` history
     * rows remain preserved in the database).
     */
    private function resetLatestSnapshot(GovWebSite $site): void
    {
        $site->forceFill([
            'manual_checks' => null,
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
     * Find an active, non-trashed `GovApp` with a valid normalized official URL.
     */
    private function findEligibleGovApp(string $appId): ?GovApp
    {
        if ($appId === '' || ! Schema::hasTable('gov_apps')) {
            return null;
        }

        $app = GovApp::query()
            ->whereKey($appId)
            ->where('is_active', true)
            ->first();

        if ($app === null || $app->trashed()) {
            return null;
        }

        $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
        $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;

        return $url !== null && CanonicalHost::extract($url) !== '' ? $app : null;
    }

    /**
     * Re-sync active `GovApp` rows detached from a deactivated or host-moved owner row.
     *
     * @param  list<string>  $appIds
     */
    private function resyncDetachedGovApps(array $appIds): void
    {
        foreach (array_values(array_unique($appIds)) as $appId) {
            $activeApp = $this->findEligibleGovApp($appId);
            if ($activeApp !== null) {
                $this->syncGovApp($activeApp);
            }
        }
    }

    /**
     * Normalized URLs owned by active authoritative `OfficialEntity` or `GovApp`
     * sources (and their active `GovWebSite` rows) on `$host`.
     *
     * @return list<string>
     */
    private function authoritativeUrlsForHost(string $host): array
    {
        $urls = [];

        if (Schema::hasTable('gov_web_sites')) {
            $rows = GovWebSite::query()
                ->where('canonical_host', $host)
                ->where('is_active', true)
                ->whereNull('syrian_site_id')
                ->where(fn ($q) => $q->whereNotNull('official_entity_id')->orWhereNotNull('gov_app_id'))
                ->pluck('url');

            foreach ($rows as $rawUrl) {
                $normalized = CanonicalHost::normalizeHttpUrl((string) $rawUrl);
                if ($normalized !== null) {
                    $urls[] = $normalized;
                }
            }
        }

        if (Schema::hasTable('official_entities') && Schema::hasTable('official_categories')) {
            $entities = OfficialEntity::query()
                ->where('is_active', true)
                ->whereNotIn('category_id', SpeakerDirectory::PEOPLE_CATEGORIES)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->get(['socials']);

            foreach ($entities as $entity) {
                $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                $normalized = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($normalized !== null && CanonicalHost::extract($normalized) === $host) {
                    $urls[] = $normalized;
                }
            }
        }

        if (Schema::hasTable('gov_apps')) {
            $apps = GovApp::query()
                ->where('is_active', true)
                ->get(['links']);

            foreach ($apps as $app) {
                $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
                $normalized = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($normalized !== null && CanonicalHost::extract($normalized) === $host) {
                    $urls[] = $normalized;
                }
            }
        }

        return array_values(array_unique($urls));
    }

    /**
     * @param  list<string>  $authoritativeUrls
     */
    private function isRedundantAgainstAuthoritative(string $candidateUrl, array $authoritativeUrls): bool
    {
        if (! SyrianSitesDirectory::hasMeaningfulSubPath($candidateUrl)) {
            return true;
        }

        foreach ($authoritativeUrls as $authUrl) {
            if ($this->urlsMatch($authUrl, $candidateUrl)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Serialize lookup-and-write per upstream source when the active cache store
     * supports atomic locks. Re-entrant within the same process for the same key.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public function withSourceLock(string $sourceKey, callable $callback): mixed
    {
        if (isset(self::$heldLocks[$sourceKey])) {
            return $callback();
        }

        $store = Cache::getStore();
        if (! $store instanceof LockProvider) {
            self::$heldLocks[$sourceKey] = true;
            try {
                return $callback();
            } finally {
                unset(self::$heldLocks[$sourceKey]);
            }
        }

        return Cache::lock('gov_web_auto_sync:'.sha1($sourceKey), 10)->block(5, function () use ($sourceKey, $callback) {
            self::$heldLocks[$sourceKey] = true;
            try {
                return $callback();
            } finally {
                unset(self::$heldLocks[$sourceKey]);
            }
        });
    }

    /**
     * Acquire multiple per-source locks in deterministic sorted order to prevent deadlocks.
     *
     * @template T
     *
     * @param  list<string>  $sourceKeys
     * @param  callable(): T  $callback
     * @return T
     */
    public function withSourceLocks(array $sourceKeys, callable $callback): mixed
    {
        $unique = array_values(array_unique(array_filter(
            $sourceKeys,
            static fn (string $k): bool => $k !== '',
        )));
        sort($unique);

        $runner = $callback;
        foreach (array_reverse($unique) as $key) {
            $next = $runner;
            $runner = fn () => $this->withSourceLock($key, $next);
        }

        return $runner();
    }

    /**
     * Insert a new `GovWebSite` row with bounded retries on slug unique-constraint
     * collisions. Before allocating a new slug on collision, re-check whether the
     * same upstream source's row was concurrently inserted.
     *
     * @param  callable(): ?GovWebSite  $findConcurrent
     * @param  callable(string): array<string, mixed>  $buildAttributes
     * @return array{created: bool, site: GovWebSite}
     */
    private function createWithSlugRetry(string $baseSlug, callable $findConcurrent, callable $buildAttributes): array
    {
        $maxAttempts = 5;

        for ($attempt = 1; $attempt <= $maxAttempts; $attempt++) {
            $slug = $this->uniqueSlug($baseSlug);

            try {
                // Nested transaction creates a savepoint when already inside an outer
                // transaction so PostgreSQL recovers cleanly from a unique violation.
                $site = DB::transaction(static fn (): GovWebSite => GovWebSite::create($buildAttributes($slug)));

                return ['created' => true, 'site' => $site];
            } catch (QueryException $e) {
                if (! $this->isUniqueConstraintViolation($e) || $attempt === $maxAttempts) {
                    throw $e;
                }

                $concurrent = $findConcurrent();
                if ($concurrent !== null) {
                    return ['created' => false, 'site' => $concurrent];
                }
            }
        }

        throw new \RuntimeException('Failed to allocate a unique GovWebSite slug after retries.');
    }

    private function isUniqueConstraintViolation(QueryException $e): bool
    {
        if ($e instanceof UniqueConstraintViolationException) {
            return true;
        }

        $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode());
        $message = strtolower($e->getMessage());

        return in_array($sqlState, ['23000', '23505'], true)
            || str_contains($message, 'unique constraint')
            || str_contains($message, 'duplicate entry');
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
}
