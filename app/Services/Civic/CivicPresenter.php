<?php

namespace App\Services\Civic;

use App\Models\Crossing;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;

/**
 * The shape the MCP admin tools return for a border crossing, a Syrian site
 * and a People's Assembly member: one definition per dataset, shared by the
 * list, create and update tools.
 */
final class CivicPresenter
{
    /**
     * @return array<string, mixed>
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
            'meta' => is_array($crossing->meta) ? $crossing->meta : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function site(SyrianSite $site): array
    {
        return [
            'id' => (int) $site->id,
            'slug' => $site->slug,
            'name' => $site->name,
            'description' => $site->description,
            'url' => $site->url,
            'category' => $site->category,
            'tags' => is_array($site->tags) ? array_values($site->tags) : [],
            'icon_url' => $site->icon_url,
            'is_active' => (bool) $site->is_active,
            'sort_order' => (int) $site->sort_order,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function houseMember(HouseMember2026 $member): array
    {
        return [
            'id' => (int) $member->id,
            'name_ar' => $member->name_ar,
            'governorate_ar' => $member->governorate_ar,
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
}
