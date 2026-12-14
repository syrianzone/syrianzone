<?php

namespace App\Services\Civic;

use App\Exceptions\ActionNotAllowed;
use App\Models\Crossing;
use App\Models\GovtOfficial;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;
use App\Services\GovWeb\GovWebAutoSync;
use App\Services\Sites\SyrianSitesDirectory;
use App\Support\Auth\Actor;
use App\Support\CanonicalHost;
use App\Support\Governorates;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Every write to the civic datasets, whichever caller makes it: the admin
 * pages (HTTP) or the MCP tools. Each write checks the actor through
 * CivicPolicy first, and drops the dataset's public cache afterwards.
 *
 * Callers validate their own input; the attributes reaching here are already
 * checked.
 */
final class CivicEditor
{
    public function __construct(
        private readonly CivicPolicy $policy,
        private readonly ?GovWebAutoSync $govWebAutoSync = null,
        private readonly ?SyrianSitesDirectory $sitesDirectory = null,
    ) {}

    // ── Border crossings ───────────────────────────────────────────────

    /**
     * A crossing, with the defaults every caller has always used. Without a
     * slug, one is made from the English (or Arabic) name and kept unique.
     *
     * @param  array<string, mixed>  $data  `name_ar`, and optionally the rest
     *
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function createCrossing(Actor $actor, array $data): Crossing
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_CROSSINGS);

        $slug = trim((string) ($data['slug'] ?? ''));
        $generated = $slug === '';
        if ($generated) {
            $slug = Str::slug((string) (($data['name_en'] ?? null) ?: $data['name_ar'])) ?: 'crossing-'.Str::lower(Str::random(6));
        }

        $crossing = Crossing::createWithUniqueSlug($slug, $generated, [
            'name_ar' => $data['name_ar'],
            'name_en' => $data['name_en'] ?? null,
            'country' => $data['country'] ?? null,
            'governorate' => $data['governorate'] ?? null,
            'type' => $data['type'] ?? 'crossing',
            'status' => $data['status'] ?? 'open',
            'hours_ar' => $data['hours_ar'] ?? null,
            'notes_ar' => $data['notes_ar'] ?? null,
            'phone' => $data['phone'] ?? null,
            'lat' => $data['lat'] ?? null,
            'lng' => $data['lng'] ?? null,
            'sort_order' => (int) ($data['sort_order'] ?? ((int) Crossing::max('sort_order')) + 1),
            'is_active' => (bool) ($data['is_active'] ?? true),
            'meta' => $data['meta'] ?? null,
        ]);

        Crossing::forgetPublicCache();

        return $crossing->fresh();
    }

    /**
     * @param  array<string, mixed>  $changes
     *
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function updateCrossing(Actor $actor, Crossing $crossing, array $changes): Crossing
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_CROSSINGS);

        $crossing->fill($changes)->save();

        Crossing::forgetPublicCache();

        return $crossing->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function deleteCrossing(Actor $actor, Crossing $crossing): void
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_CROSSINGS);

        $crossing->delete();

        Crossing::forgetPublicCache();
    }

    // ── Syrian sites ───────────────────────────────────────────────────

    /**
     * A site, with the defaults every caller has always used. Without a slug,
     * one is made from the name and a hash of the name and URL, kept unique.
     *
     * @param  array<string, mixed>  $data  `name`, `url`, and optionally the rest
     *
     * @throws ActionNotAllowed<403> superadminOnly
     * @throws ValidationException
     */
    public function createSite(Actor $actor, array $data): SyrianSite
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_SITES);

        $isActive = (bool) ($data['is_active'] ?? true);
        if ($isActive) {
            $this->assertNotProjectedDuplicate((string) $data['url']);
        }

        $slug = trim((string) ($data['slug'] ?? ''));
        $generated = $slug === '';
        if ($generated) {
            $base = Str::slug((string) $data['name']) ?: 'site';
            $slug = $base.'-'.substr(sha1($data['name'].'|'.$data['url']), 0, 8);
        }

        $officialEntityId = isset($data['official_entity_id']) && trim((string) $data['official_entity_id']) !== ''
            ? trim((string) $data['official_entity_id'])
            : null;

        $host = CanonicalHost::extract((string) $data['url']);
        $lockKeys = $host !== '' ? ['gov_web:host:'.$host] : [];
        $committed = false;

        try {
            $fresh = $this->govWebSync()->withSourceLocks($lockKeys, function () use ($slug, $generated, $data, $officialEntityId, $isActive, &$committed): SyrianSite {
                $created = DB::transaction(function () use ($slug, $generated, $data, $officialEntityId, $isActive): SyrianSite {
                    $site = SyrianSite::createWithUniqueSlug($slug, $generated, [
                        'name' => $data['name'],
                        'description' => $data['description'] ?? null,
                        'url' => $data['url'],
                        'category' => $data['category'] ?? null,
                        'tags' => $data['tags'] ?? [],
                        'icon_url' => $data['icon_url'] ?? null,
                        'official_entity_id' => $officialEntityId,
                        'track_in_gov_web' => (bool) ($data['track_in_gov_web'] ?? false),
                        'is_active' => $isActive,
                        'sort_order' => (int) ($data['sort_order'] ?? ((int) SyrianSite::max('sort_order')) + 1),
                    ]);

                    $fresh = $site->fresh() ?? $site;
                    $this->govWebSync()->syncSyrianSite($fresh);

                    return $fresh;
                });
                $committed = true;

                return $created;
            });
        } finally {
            if ($committed) {
                SyrianSite::forgetPublicCache();
            }
        }

        return $fresh;
    }

    /**
     * @param  array<string, mixed>  $changes
     *
     * @throws ActionNotAllowed<403> superadminOnly
     * @throws ValidationException
     */
    public function updateSite(Actor $actor, SyrianSite $site, array $changes): SyrianSite
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_SITES);

        $nextActive = array_key_exists('is_active', $changes)
            ? (bool) $changes['is_active']
            : (bool) $site->is_active;

        $urlChanged = array_key_exists('url', $changes)
            && trim((string) $changes['url']) !== trim((string) $site->url);

        if ($nextActive && $urlChanged) {
            $this->assertNotProjectedDuplicate((string) $changes['url']);
        }

        if (array_key_exists('official_entity_id', $changes)) {
            $changes['official_entity_id'] = trim((string) $changes['official_entity_id']) !== ''
                ? trim((string) $changes['official_entity_id'])
                : null;
        }
        if (array_key_exists('track_in_gov_web', $changes)) {
            $changes['track_in_gov_web'] = (bool) $changes['track_in_gov_web'];
        }

        $siteId = (int) $site->id;
        $lockKeys = ['syrian_site:'.$siteId];
        $oldHost = (string) ($site->canonical_host ?: CanonicalHost::extract((string) $site->url));
        if ($oldHost !== '') {
            $lockKeys[] = 'gov_web:host:'.$oldHost;
        }
        if (array_key_exists('url', $changes)) {
            $newHost = CanonicalHost::extract((string) $changes['url']);
            if ($newHost !== '') {
                $lockKeys[] = 'gov_web:host:'.$newHost;
            }
        }

        $committed = false;

        try {
            $fresh = $this->govWebSync()->withSourceLocks($lockKeys, function () use ($siteId, $changes, &$committed): SyrianSite {
                $updated = DB::transaction(function () use ($siteId, $changes): SyrianSite {
                    /** @var SyrianSite|null $locked */
                    $locked = SyrianSite::query()->whereKey($siteId)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw (new ModelNotFoundException)->setModel(SyrianSite::class, [$siteId]);
                    }

                    $resultingActive = array_key_exists('is_active', $changes)
                        ? (bool) $changes['is_active']
                        : (bool) $locked->is_active;
                    $resultingUrl = array_key_exists('url', $changes)
                        ? (string) $changes['url']
                        : (string) $locked->url;
                    $lockedUrlChanged = trim($resultingUrl) !== trim((string) $locked->url);

                    if ($resultingActive && (! (bool) $locked->is_active || $lockedUrlChanged)) {
                        $this->assertNotProjectedDuplicate($resultingUrl);
                    }

                    $locked->fill($changes)->save();
                    $fresh = $locked->fresh() ?? $locked;
                    $this->govWebSync()->syncSyrianSite($fresh);

                    return $fresh;
                });
                $committed = true;

                return $updated;
            });
        } finally {
            if ($committed) {
                SyrianSite::forgetPublicCache();
            }
        }

        return $fresh;
    }

    /**
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function deleteSite(Actor $actor, SyrianSite $site): void
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_SITES);

        $siteId = (int) $site->id;
        $vacatedHosts = [];
        $appsToResync = [];
        $committed = false;

        $lockKeys = ['syrian_site:'.$siteId];
        $initialHost = (string) ($site->canonical_host ?: CanonicalHost::extract((string) $site->url));
        if ($initialHost !== '') {
            $lockKeys[] = 'gov_web:host:'.$initialHost;
        }

        try {
            $this->govWebSync()->withSourceLocks($lockKeys, function () use ($siteId, &$vacatedHosts, &$appsToResync, &$committed): void {
                DB::transaction(function () use ($siteId, &$vacatedHosts, &$appsToResync): void {
                    $vacatedHosts = [];
                    $appsToResync = [];
                    /** @var SyrianSite|null $locked */
                    $locked = SyrianSite::query()->whereKey($siteId)->lockForUpdate()->first();
                    if ($locked !== null && $locked->canonical_host) {
                        $vacatedHosts[] = (string) $locked->canonical_host;
                    }
                    $appsToResync = $this->govWebSync()->deactivateSyrianSite(
                        $siteId,
                        detach: true,
                        promoteRunnerUp: false,
                        resyncApps: false,
                    );
                    if ($locked !== null) {
                        $locked->delete();
                    }
                });
                $committed = true;
            });

            $this->govWebSync()->resyncDetachedGovApps($appsToResync);

            foreach (array_values(array_unique($vacatedHosts)) as $host) {
                $this->govWebSync()->promoteSyrianSiteOnHost($host);
            }
        } finally {
            if ($committed) {
                SyrianSite::forgetPublicCache();
            }
        }
    }

    /**
     * Refuse creating or repointing an active `SyrianSite` to a root host already
     * projected live from an active non-people `OfficialEntity` or `GovApp`.
     *
     * @throws ValidationException
     */
    private function assertNotProjectedDuplicate(string $rawUrl): void
    {
        $normalizedUrl = CanonicalHost::normalizeHttpUrl($rawUrl);
        $host = CanonicalHost::extract($normalizedUrl ?? $rawUrl);
        if ($host === '') {
            return;
        }

        $authoritative = ($this->sitesDirectory ?? app(SyrianSitesDirectory::class))->authoritativeProjectedHosts();
        if (! isset($authoritative[$host])) {
            return;
        }

        $match = $authoritative[$host];
        if (! SyrianSitesDirectory::isDuplicateOfProjected($normalizedUrl ?? $rawUrl, $match['url'])) {
            return;
        }

        $ref = $match['source'].':'.$match['source_id'];
        $sourceLabel = $match['source'] === 'official_entity' ? 'SyOfficial' : 'GovApps';

        throw ValidationException::withMessages([
            'url' => [
                sprintf(
                    'هذا النطاق (%s) مُدرج تلقائياً في دليل /sites عبر %s (%s). حدّث الرابط من مصدره الأصلي بدلاً من تكراره، أو أضف مساراً فرعياً أو نطاقاً فرعياً مميزاً.',
                    $host,
                    $sourceLabel,
                    $ref,
                ),
            ],
        ]);
    }

    private function govWebSync(): GovWebAutoSync
    {
        return $this->govWebAutoSync ?? app(GovWebAutoSync::class);
    }

    // ── House members 2026 ─────────────────────────────────────────────

    /**
     * A member, active unless told otherwise, with the gender stored upper-case.
     *
     * @param  array<string, mixed>  $data  `name_ar`, and optionally the rest
     *
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function createMember(Actor $actor, array $data): HouseMember2026
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_HOUSE);

        $governorateAr = isset($data['governorate_ar']) && trim((string) $data['governorate_ar']) !== ''
            ? trim((string) $data['governorate_ar'])
            : null;
        $governorateId = isset($data['governorate_id']) && trim((string) $data['governorate_id']) !== ''
            ? trim((string) $data['governorate_id'])
            : ($governorateAr !== null ? Governorates::fromArabic($governorateAr) : null);

        $govtOfficialId = isset($data['govt_official_id']) && trim((string) $data['govt_official_id']) !== ''
            ? trim((string) $data['govt_official_id'])
            : null;

        $member = DB::transaction(function () use ($data, $governorateId, $govtOfficialId): HouseMember2026 {
            if ($govtOfficialId !== null) {
                $this->clearDisplacedHouseMemberLinks($govtOfficialId, null);
            }

            $member = HouseMember2026::create([
                'name_ar' => $data['name_ar'],
                'governorate_ar' => $data['governorate_ar'] ?? null,
                'governorate_id' => $governorateId,
                'govt_official_id' => $govtOfficialId,
                'district' => $data['district'] ?? null,
                'town' => $data['town'] ?? null,
                'gender' => isset($data['gender']) ? strtoupper((string) $data['gender']) : null,
                'birth_year' => $data['birth_year'] ?? null,
                'age' => $data['age'] ?? null,
                'selection_method' => $data['selection_method'] ?? null,
                'category' => $data['category'] ?? null,
                'status' => $data['status'] ?? 'active',
                'member_number' => $data['member_number'] ?? null,
                'management_position' => $data['management_position'] ?? null,
                'facebook_url' => $data['facebook_url'] ?? null,
                'twitter_url' => $data['twitter_url'] ?? null,
            ]);

            if ($govtOfficialId !== null) {
                $this->syncOfficialHouseMemberLink($member);
            }

            return $member;
        });

        HouseMember2026::forgetRosterCache();

        return $member->fresh();
    }

    /**
     * @param  array<string, mixed>  $changes
     *
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function updateMember(Actor $actor, HouseMember2026 $member, array $changes): HouseMember2026
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_HOUSE);

        if (array_key_exists('gender', $changes) && $changes['gender'] !== null) {
            $changes['gender'] = strtoupper((string) $changes['gender']);
        }

        $syncOfficial = array_key_exists('govt_official_id', $changes);
        if ($syncOfficial) {
            $rawOfficialId = $changes['govt_official_id'];
            $changes['govt_official_id'] = is_string($rawOfficialId) && trim($rawOfficialId) !== ''
                ? trim($rawOfficialId)
                : null;
        }

        if (array_key_exists('governorate_id', $changes)) {
            $rawGovId = $changes['governorate_id'];
            $changes['governorate_id'] = is_string($rawGovId) && trim($rawGovId) !== ''
                ? trim($rawGovId)
                : null;
        } elseif (array_key_exists('governorate_ar', $changes)) {
            $nextGovAr = is_string($changes['governorate_ar']) ? trim($changes['governorate_ar']) : '';
            if ($nextGovAr !== '' && $nextGovAr !== trim((string) ($member->governorate_ar ?? ''))) {
                $resolved = Governorates::fromArabic($nextGovAr);
                if ($resolved !== null) {
                    $changes['governorate_id'] = $resolved;
                }
            }
        }

        DB::transaction(function () use ($member, $changes, $syncOfficial): void {
            if ($syncOfficial && $changes['govt_official_id'] !== null) {
                $this->clearDisplacedHouseMemberLinks($changes['govt_official_id'], (int) $member->id);
            }

            $member->fill($changes)->save();

            if ($syncOfficial) {
                $this->syncOfficialHouseMemberLink($member);
            }
        });

        HouseMember2026::forgetRosterCache();

        return $member->fresh();
    }

    private function clearDisplacedHouseMemberLinks(string $officialId, ?int $exceptMemberId): void
    {
        HouseMember2026::query()
            ->where('govt_official_id', $officialId)
            ->when($exceptMemberId !== null, fn ($q) => $q->whereKeyNot($exceptMemberId))
            ->update(['govt_official_id' => null]);

        $displacedMemberId = GovtOfficial::query()
            ->whereKey($officialId)
            ->value('house_member_id');

        if ($displacedMemberId !== null && (int) $displacedMemberId !== $exceptMemberId) {
            HouseMember2026::query()
                ->whereKey($displacedMemberId)
                ->update(['govt_official_id' => null]);
        }
    }

    private function syncOfficialHouseMemberLink(HouseMember2026 $member): void
    {
        GovtOfficial::query()
            ->where('house_member_id', $member->id)
            ->when($member->govt_official_id !== null, fn ($q) => $q->whereKeyNot($member->govt_official_id))
            ->update(['house_member_id' => null]);

        if ($member->govt_official_id === null) {
            return;
        }

        GovtOfficial::query()
            ->whereKey($member->govt_official_id)
            ->update(['house_member_id' => $member->id]);
    }

    /**
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function deleteMember(Actor $actor, HouseMember2026 $member): void
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_HOUSE);

        $member->delete();

        HouseMember2026::forgetRosterCache();
    }
}
