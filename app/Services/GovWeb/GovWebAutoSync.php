<?php

namespace App\Services\GovWeb;

use App\Models\GovApp;
use App\Models\GovWebSite;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\Promises\SpeakerDirectory;
use App\Support\CanonicalHost;
use App\Support\Facts;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Write-time and batch synchronization from authoritative directory models
 * (`OfficialEntity`, `GovApp`, `SyrianSite`) into `/gov-web` (`gov_web_sites`),
 * preserving audit history and manual checks.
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
     * its audit history.
     */
    public function deactivateOfficialEntity(string $entityId): void
    {
        if ($entityId === '' || ! Schema::hasTable('gov_web_sites')) {
            return;
        }

        $rows = GovWebSite::query()
            ->where('official_entity_id', $entityId)
            ->whereNull('syrian_site_id')
            ->where(fn ($q) => $q->where('category', '!=', 'govapp')->orWhereNull('gov_app_id'))
            ->get();

        foreach ($rows as $row) {
            if (! $row->is_active) {
                continue;
            }

            DB::transaction(function () use ($row): void {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($row->id)->lockForUpdate()->first();
                if ($locked !== null && $locked->is_active) {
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
    public function syncOfficialEntityWithOutcome(OfficialEntity $entity, ?array $ministryByEntityId = null): string
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return 'skipped';
        }

        $entityId = (string) $entity->id;
        $categoryId = (string) $entity->category_id;

        $category = $entity->relationLoaded('category')
            ? $entity->category
            : OfficialCategory::query()->find($categoryId);

        $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
        $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
        $host = $url !== null ? CanonicalHost::extract($url) : '';

        $eligible = $entity->exists
            && (bool) $entity->is_active
            && $category !== null
            && (bool) $category->is_active
            && ! in_array($categoryId, SpeakerDirectory::PEOPLE_CATEGORIES, true)
            && $url !== null
            && $host !== '';

        if (! $eligible) {
            $this->deactivateOfficialEntity($entityId);

            return 'skipped';
        }

        $ministryMap = $ministryByEntityId ?? $this->ministrySlugMap();
        $mappedCategory = self::ENTITY_CATEGORY_MAP[$categoryId] ?? 'other';
        $ministrySlug = $ministryMap[$entityId] ?? null;

        $existing = GovWebSite::query()
            ->where('official_entity_id', $entityId)
            ->whereNull('syrian_site_id')
            ->where(fn ($q) => $q->where('category', '!=', 'govapp')->orWhereNull('gov_app_id'))
            ->first();

        if ($existing === null) {
            $existing = GovWebSite::query()
                ->where('canonical_host', $host)
                ->whereNull('official_entity_id')
                ->first();
        }

        if ($existing !== null) {
            $didUpdate = DB::transaction(function () use ($existing, $entity, $entityId, $url, $host, $mappedCategory, $ministrySlug): bool {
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
                    'category' => $mappedCategory,
                    'official_entity_id' => $entityId,
                    'syrian_site_id' => null,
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

        $slug = $this->uniqueSlug($ministrySlug ?: Str::slug($entityId) ?: str_replace('.', '-', $host));

        GovWebSite::create([
            'slug' => $slug,
            'name_ar' => trim((string) ($entity->name_ar ?: $entity->name)),
            'name_en' => trim((string) $entity->name) !== '' ? trim((string) $entity->name) : null,
            'url' => $url,
            'canonical_host' => $host,
            'category' => $mappedCategory,
            'official_entity_id' => $entityId,
            'ministry_slug' => $ministrySlug,
            'is_gov_sy' => CanonicalHost::isGovSyHost($host),
            'is_active' => true,
            'latest_health_status' => 'unchecked',
        ]);

        return 'created';
    }

    public function syncGovApp(GovApp $app): void
    {
        $this->syncGovAppWithOutcome($app);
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
        $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
        $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
        $host = $url !== null ? CanonicalHost::extract($url) : '';

        $eligible = $app->exists
            && ! $app->trashed()
            && (bool) $app->is_active
            && $url !== null
            && $host !== '';

        $existing = GovWebSite::query()
            ->where('gov_app_id', $appId)
            ->first();

        if (! $eligible) {
            if ($existing !== null) {
                DB::transaction(function () use ($existing, $appId): void {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                    if ($locked === null || $locked->gov_app_id !== $appId) {
                        return;
                    }

                    if ($locked->official_entity_id !== null && $locked->category !== 'govapp') {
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

            return 'skipped';
        }

        $ministryMap = $ministryByEntityId ?? $this->ministrySlugMap();
        $ministrySlug = is_string($app->official_entity_id)
            ? ($ministryMap[$app->official_entity_id] ?? null)
            : null;

        // If this app was previously linked onto an entity-owned site (e.g. a ministry
        // website sharing the same host): preserve the ministry row while hosts still match,
        // but detach the association if the app moved to a different host so the new host
        // gets tracked separately.
        if ($existing !== null && $existing->official_entity_id !== null && $existing->category !== 'govapp') {
            if ($existing->canonical_host === $host) {
                return 'skipped';
            }

            DB::transaction(function () use ($existing, $appId): void {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($existing->id)->lockForUpdate()->first();
                if ($locked !== null && $locked->gov_app_id === $appId) {
                    $locked->gov_app_id = null;
                    $locked->save();
                }
            }, 5);
            $existing = null;
        }

        if ($existing === null) {
            // If an OfficialEntity (or existing host row) already tracks the exact same host,
            // link gov_app_id onto it rather than creating a duplicate host entry.
            $existingByHost = GovWebSite::query()
                ->where('canonical_host', $host)
                ->first();

            if ($existingByHost !== null) {
                $attachOutcome = DB::transaction(function () use ($existingByHost, $appId, $host): string {
                    /** @var GovWebSite|null $locked */
                    $locked = GovWebSite::query()->whereKey($existingByHost->id)->lockForUpdate()->first();
                    if ($locked === null) {
                        return 'moved';
                    }
                    if ($locked->gov_app_id === $appId) {
                        return 'occupied';
                    }
                    if ($locked->canonical_host !== $host) {
                        return 'moved';
                    }
                    if ($locked->gov_app_id !== null) {
                        return 'occupied';
                    }
                    $locked->gov_app_id = $appId;
                    if ($locked->official_entity_id === null && $locked->syrian_site_id !== null) {
                        $locked->is_active = true;
                    }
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

        $slug = $this->uniqueSlug('app-'.Str::slug($appId));

        GovWebSite::create([
            'slug' => $slug,
            'name_ar' => trim((string) ($app->name_ar ?: $app->name)),
            'name_en' => trim((string) $app->name) !== '' ? trim((string) $app->name) : null,
            'url' => $url,
            'canonical_host' => $host,
            'category' => 'govapp',
            'official_entity_id' => $app->official_entity_id,
            'gov_app_id' => $appId,
            'ministry_slug' => $ministrySlug,
            'is_gov_sy' => CanonicalHost::isGovSyHost($host),
            'is_active' => true,
            'latest_health_status' => 'unchecked',
        ]);

        return 'created';
    }

    public function syncSyrianSite(SyrianSite $site): void
    {
        $this->syncSyrianSiteWithOutcome($site);
    }

    /**
     * Deactivate any `GovWebSite` row owned solely by a `SyrianSite` (no
     * `official_entity_id` and no `gov_app_id`), preserving audit history.
     */
    public function deactivateSyrianSite(int $siteId): void
    {
        if ($siteId <= 0 || ! Schema::hasTable('gov_web_sites')) {
            return;
        }

        $rows = GovWebSite::query()
            ->where('syrian_site_id', $siteId)
            ->whereNull('official_entity_id')
            ->whereNull('gov_app_id')
            ->get();

        foreach ($rows as $row) {
            if (! $row->is_active) {
                continue;
            }

            DB::transaction(function () use ($row): void {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($row->id)->lockForUpdate()->first();
                if (
                    $locked !== null
                    && $locked->official_entity_id === null
                    && $locked->gov_app_id === null
                    && $locked->is_active
                ) {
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
    public function syncSyrianSiteWithOutcome(SyrianSite $site, ?array $ministryByEntityId = null): string
    {
        if (! Schema::hasTable('gov_web_sites')) {
            return 'skipped';
        }

        $siteId = (int) $site->id;
        $url = CanonicalHost::normalizeHttpUrl((string) $site->url);
        $host = $url !== null ? CanonicalHost::extract($url) : '';
        $isGovSy = $host !== '' && CanonicalHost::isGovSyHost($host);

        $shouldTrack = $site->exists
            && (bool) $site->is_active
            && $url !== null
            && $host !== ''
            && ((bool) $site->track_in_gov_web || $isGovSy);

        if (! $shouldTrack) {
            $this->deactivateSyrianSite($siteId);

            return 'skipped';
        }

        $ministryMap = $ministryByEntityId ?? $this->ministrySlugMap();
        $ministrySlug = is_string($site->official_entity_id) && $site->official_entity_id !== ''
            ? ($ministryMap[$site->official_entity_id] ?? null)
            : null;

        $existingBySiteId = GovWebSite::query()
            ->where('syrian_site_id', $siteId)
            ->first();

        $existingByHost = GovWebSite::query()
            ->where('canonical_host', $host)
            ->first();

        if (
            $existingByHost !== null
            && ($existingBySiteId === null || $existingByHost->id !== $existingBySiteId->id)
            && ($existingByHost->official_entity_id !== null || $existingByHost->gov_app_id !== null)
        ) {
            if ($existingBySiteId !== null && $existingBySiteId->official_entity_id === null && $existingBySiteId->gov_app_id === null) {
                $this->deactivateSyrianSite($siteId);
            }

            return 'skipped';
        }

        $baseSlug = Str::slug((string) ($site->slug ?: str_replace('.', '-', $host)));
        $candidateSlug = $baseSlug !== '' ? $baseSlug : str_replace('.', '-', $host);

        $target = $existingBySiteId;
        if ($target === null && $existingByHost !== null && $existingByHost->official_entity_id === null && $existingByHost->gov_app_id === null) {
            $target = $existingByHost;
        }
        if ($target === null) {
            $target = GovWebSite::query()
                ->where('slug', $candidateSlug)
                ->whereNull('official_entity_id')
                ->whereNull('gov_app_id')
                ->whereNull('syrian_site_id')
                ->first();
        }

        if ($target !== null) {
            $didUpdate = DB::transaction(function () use ($target, $site, $siteId, $url, $host, $isGovSy, $ministrySlug): bool {
                /** @var GovWebSite|null $locked */
                $locked = GovWebSite::query()->whereKey($target->id)->lockForUpdate()->first();
                if ($locked === null) {
                    return false;
                }

                if ($locked->syrian_site_id !== $siteId && ($locked->official_entity_id !== null || $locked->gov_app_id !== null)) {
                    return false;
                }

                $locked->fill([
                    'name_ar' => trim((string) $site->name),
                    'url' => $url,
                    'canonical_host' => $host,
                    'syrian_site_id' => $siteId,
                    'official_entity_id' => $site->official_entity_id ?: null,
                    'ministry_slug' => $ministrySlug ?? $locked->ministry_slug,
                    'is_gov_sy' => $isGovSy,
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

        $slug = $this->uniqueSlug($candidateSlug);

        GovWebSite::create([
            'slug' => $slug,
            'name_ar' => trim((string) $site->name),
            'name_en' => null,
            'url' => $url,
            'canonical_host' => $host,
            'category' => 'authority',
            'syrian_site_id' => $siteId,
            'official_entity_id' => $site->official_entity_id ?: null,
            'gov_app_id' => null,
            'ministry_slug' => $ministrySlug,
            'is_gov_sy' => $isGovSy,
            'is_active' => true,
            'latest_health_status' => 'unchecked',
        ]);

        return 'created';
    }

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
