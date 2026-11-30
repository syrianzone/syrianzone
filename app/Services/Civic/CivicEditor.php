<?php

namespace App\Services\Civic;

use App\Exceptions\ActionNotAllowed;
use App\Models\Crossing;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Str;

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
    public function __construct(private readonly CivicPolicy $policy) {}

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
     */
    public function createSite(Actor $actor, array $data): SyrianSite
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_SITES);

        $slug = trim((string) ($data['slug'] ?? ''));
        $generated = $slug === '';
        if ($generated) {
            $base = Str::slug((string) $data['name']) ?: 'site';
            $slug = $base.'-'.substr(sha1($data['name'].'|'.$data['url']), 0, 8);
        }

        $site = SyrianSite::createWithUniqueSlug($slug, $generated, [
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'url' => $data['url'],
            'category' => $data['category'] ?? null,
            'tags' => $data['tags'] ?? [],
            'icon_url' => $data['icon_url'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'sort_order' => (int) ($data['sort_order'] ?? ((int) SyrianSite::max('sort_order')) + 1),
        ]);

        SyrianSite::forgetPublicCache();

        return $site->fresh();
    }

    /**
     * @param  array<string, mixed>  $changes
     *
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function updateSite(Actor $actor, SyrianSite $site, array $changes): SyrianSite
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_SITES);

        $site->fill($changes)->save();

        SyrianSite::forgetPublicCache();

        return $site->fresh();
    }

    /**
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function deleteSite(Actor $actor, SyrianSite $site): void
    {
        $this->policy->authorize($actor, PermissionCatalogue::CIVIC_SITES);

        $site->delete();

        SyrianSite::forgetPublicCache();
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

        $member = HouseMember2026::create([
            'name_ar' => $data['name_ar'],
            'governorate_ar' => $data['governorate_ar'] ?? null,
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

        $member->fill($changes)->save();

        HouseMember2026::forgetRosterCache();

        return $member->fresh();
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
