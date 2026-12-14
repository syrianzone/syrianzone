<?php

namespace App\Services\Civic;

use App\Models\Crossing;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;
use App\Support\ApiDocs\FreeFormJson;
use App\Support\JsonMap;

/**
 * The shape the MCP admin tools return for a border crossing, a Syrian site
 * and a People's Assembly member: one definition per dataset, shared by the
 * list, create and update tools.
 */
final class CivicPresenter
{
    /**
     * `meta` is the editor's own notes object, free-form by design.
     *
     * @return array{id: int, slug: string, name_ar: string, name_en: string|null, country: string|null, governorate: string|null, type: string, status: string, hours_ar: string|null, notes_ar: string|null, phone: string|null, lat: float|null, lng: float|null, sort_order: int, is_active: bool, meta: FreeFormJson|null}
     */
    public function crossing(Crossing $crossing): array
    {
        return [
            'id' => (int) $crossing->id,
            'slug' => $crossing->slug,
            'name_ar' => $crossing->name_ar,
            'name_en' => $crossing->name_en,
            'country' => $crossing->country,
            'governorate' => $crossing->governorate,
            'type' => $crossing->type,
            'status' => $crossing->status,
            'hours_ar' => $crossing->hours_ar,
            'notes_ar' => $crossing->notes_ar,
            'phone' => $crossing->phone,
            'lat' => $crossing->lat !== null ? (float) $crossing->lat : null,
            'lng' => $crossing->lng !== null ? (float) $crossing->lng : null,
            'sort_order' => (int) $crossing->sort_order,
            'is_active' => (bool) $crossing->is_active,
            'meta' => is_array($crossing->meta) ? JsonMap::of($crossing->meta) : null,
        ];
    }

    /**
     * @return array{id: int, slug: string, name: string, description: string|null, url: string, canonical_host: string|null, category: string|null, tags: list<string>, icon_url: string|null, official_entity_id: string|null, track_in_gov_web: bool, is_active: bool, sort_order: int}
     */
    public function site(SyrianSite $site): array
    {
        return [
            'id' => (int) $site->id,
            'slug' => $site->slug,
            'name' => $site->name,
            'description' => $site->description,
            'url' => $site->url,
            'canonical_host' => $site->canonical_host,
            'category' => $site->category,
            'tags' => is_array($site->tags) ? array_values($site->tags) : [],
            'icon_url' => $site->icon_url,
            'official_entity_id' => $site->official_entity_id,
            'track_in_gov_web' => (bool) $site->track_in_gov_web,
            'is_active' => (bool) $site->is_active,
            'sort_order' => (int) $site->sort_order,
        ];
    }

    /**
     * @return array{id: int, name_ar: string, governorate_ar: string|null, governorate_id: string|null, govt_official_id: string|null, district: string|null, town: string|null, gender: string|null, birth_year: int|null, age: int|null, selection_method: string|null, category: string|null, status: string, member_number: string|null, management_position: string|null, facebook_url: string|null, twitter_url: string|null}
     */
    public function houseMember(HouseMember2026 $member): array
    {
        return [
            'id' => (int) $member->id,
            'name_ar' => $member->name_ar,
            'governorate_ar' => $member->governorate_ar,
            'governorate_id' => $member->governorate_id,
            'govt_official_id' => $member->govt_official_id,
            'district' => $member->district,
            'town' => $member->town,
            'gender' => $member->gender,
            'birth_year' => $member->birth_year !== null ? (int) $member->birth_year : null,
            'age' => $member->age !== null ? (int) $member->age : null,
            'selection_method' => $member->selection_method,
            'category' => $member->category,
            'status' => $member->status,
            'member_number' => $member->member_number,
            'management_position' => $member->management_position,
            'facebook_url' => $member->facebook_url,
            'twitter_url' => $member->twitter_url,
        ];
    }

    /**
     * @param  iterable<int, Crossing>  $rows
     * @return list<array{id: int, slug: string, name_ar: string, name_en: string|null, country: string|null, governorate: string|null, type: string, status: string, hours_ar: string|null, notes_ar: string|null, phone: string|null, lat: float|null, lng: float|null, sort_order: int, is_active: bool, meta: FreeFormJson|null}>
     */
    public function crossings(iterable $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $out[] = $this->crossing($row);
        }

        return $out;
    }

    /**
     * @param  iterable<int, SyrianSite>  $rows
     * @return list<array{id: int, slug: string, name: string, description: string|null, url: string, canonical_host: string|null, category: string|null, tags: list<string>, icon_url: string|null, official_entity_id: string|null, track_in_gov_web: bool, is_active: bool, sort_order: int}>
     */
    public function sites(iterable $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $out[] = $this->site($row);
        }

        return $out;
    }

    /**
     * @param  iterable<int, HouseMember2026>  $rows
     * @return list<array{id: int, name_ar: string, governorate_ar: string|null, governorate_id: string|null, govt_official_id: string|null, district: string|null, town: string|null, gender: string|null, birth_year: int|null, age: int|null, selection_method: string|null, category: string|null, status: string, member_number: string|null, management_position: string|null, facebook_url: string|null, twitter_url: string|null}>
     */
    public function houseMembers(iterable $rows): array
    {
        $out = [];
        foreach ($rows as $row) {
            $out[] = $this->houseMember($row);
        }

        return $out;
    }
}
