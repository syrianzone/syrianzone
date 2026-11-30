<?php

namespace App\Services\Civic;

use Illuminate\Validation\Rule;

/**
 * Validation for the admin's civic datasets: border crossings, Syrian sites
 * and the People's Assembly members.
 */
final class CivicRules
{
    /**
     * Creating a crossing, or editing crossing `$id` (every field optional, its
     * own slug allowed).
     *
     * @return array<string, mixed>
     */
    public static function crossing(int|string|null $id = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'slug' => [
                $isUpdate ? 'sometimes' : 'nullable',
                'string',
                'max:128',
                'regex:/^[a-z0-9-]+$/',
                Rule::unique('crossings', 'slug')->ignore($id),
            ],
            'name_ar' => [$required, 'string', 'max:255'],
            'name_en' => ['nullable', 'string', 'max:255'],
            'country' => ['nullable', 'string', 'max:128'],
            'governorate' => ['nullable', 'string', 'max:128'],
            'type' => ['sometimes', 'string', Rule::in(['crossing', 'port'])],
            'status' => ['sometimes', 'string', Rule::in(['open', 'closed', 'opening_soon', 'unknown'])],
            'hours_ar' => ['nullable', 'string', 'max:500'],
            'notes_ar' => ['nullable', 'string', 'max:5000'],
            'phone' => ['nullable', 'string', 'max:64'],
            'lat' => ['nullable', 'numeric', 'between:-90,90'],
            'lng' => ['nullable', 'numeric', 'between:-180,180'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
            'meta' => ['nullable', 'array'],
        ];
    }

    /**
     * Creating an assembly member, or editing member `$id` (every field
     * optional, its own member number allowed).
     *
     * @return array<string, mixed>
     */
    public static function houseMember(int|string|null $id = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'name_ar' => [$required, 'string', 'max:255'],
            'governorate_ar' => ['nullable', 'string', 'max:128'],
            'district' => ['nullable', 'string', 'max:128'],
            'town' => ['nullable', 'string', 'max:128'],
            'gender' => ['nullable', 'string', Rule::in(['M', 'F', 'm', 'f'])],
            'birth_year' => ['nullable', 'integer', 'between:1900,2025'],
            'age' => ['nullable', 'integer', 'between:18,120'],
            'selection_method' => ['nullable', 'string', 'max:128'],
            'category' => ['nullable', 'string', 'max:128'],
            'status' => ['sometimes', 'string', Rule::in(['active', 'resigned', 'dead', 'inactive'])],
            'member_number' => [
                'nullable',
                'string',
                'max:64',
                Rule::unique('house_members_2026', 'member_number')->ignore($id),
            ],
            'management_position' => ['nullable', 'string', 'max:255'],
            'facebook_url' => ['nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
            'twitter_url' => ['nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
        ];
    }

    /**
     * Creating a site, or editing site `$id` (every field optional, its own slug
     * allowed).
     *
     * @return array<string, mixed>
     */
    public static function site(int|string|null $id = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'slug' => [
                $isUpdate ? 'sometimes' : 'nullable',
                'string',
                'max:128',
                'regex:/^[a-z0-9-]+$/',
                Rule::unique('syrian_sites', 'slug')->ignore($id),
            ],
            'name' => [$required, 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'url' => [$required, 'string', 'max:2048', 'starts_with:http://,https://'],
            'category' => ['nullable', 'string', 'max:128'],
            'tags' => ['nullable', 'array', 'max:30'],
            'tags.*' => ['string', 'max:64'],
            'icon_url' => ['nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
