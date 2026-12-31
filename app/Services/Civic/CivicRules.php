<?php

namespace App\Services\Civic;

use App\Support\Governorates;
use Illuminate\Validation\Rule;

/**
 * Validation for the admin's civic datasets: border crossings, Syrian sites
 * and the People's Assembly members.
 */
final class CivicRules
{
    public const CROSSING_TYPES = ['crossing', 'port'];

    public const CROSSING_STATUSES = ['open', 'closed', 'opening_soon', 'unknown'];

    public const MEMBER_GENDERS = ['M', 'F', 'm', 'f'];

    public const MEMBER_STATUSES = ['active', 'resigned', 'dead', 'inactive'];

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
            'type' => ['sometimes', 'string', Rule::in(self::CROSSING_TYPES)],
            'status' => ['sometimes', 'string', Rule::in(self::CROSSING_STATUSES)],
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
            'governorate_id' => ['nullable', 'string', Rule::in(Governorates::slugs())],
            'govt_official_id' => ['nullable', 'string', 'uuid', 'exists:govt_officials,id'],
            'district' => ['nullable', 'string', 'max:128'],
            'town' => ['nullable', 'string', 'max:128'],
            'gender' => ['nullable', 'string', Rule::in(self::MEMBER_GENDERS)],
            'birth_year' => ['nullable', 'integer', 'between:1900,2025'],
            'age' => ['nullable', 'integer', 'between:18,120'],
            'selection_method' => ['nullable', 'string', 'max:128'],
            'category' => ['nullable', 'string', 'max:128'],
            'status' => ['sometimes', 'string', Rule::in(self::MEMBER_STATUSES)],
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
            'official_entity_id' => ['nullable', 'string', 'max:255', Rule::exists('official_entities', 'id')],
            'track_in_gov_web' => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ];
    }

    /**
     * Naming one crossing, site or member by its numeric id.
     *
     * @return array<string, mixed>
     */
    public static function recordId(): array
    {
        return ['id' => 'required|integer|min:1'];
    }

    /**
     * An agent's edit of crossing `$id`: the id, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function crossingChanges(mixed $id): array
    {
        return [...self::recordId(), ...self::crossing(self::numericId($id), isUpdate: true)];
    }

    /**
     * Filtering the admin crossing list.
     *
     * @return array<string, mixed>
     */
    public static function crossingFilters(): array
    {
        return [
            'type' => ['sometimes', 'nullable', 'string', Rule::in(self::CROSSING_TYPES)],
            'status' => ['sometimes', 'nullable', 'string', Rule::in(self::CROSSING_STATUSES)],
            'is_active' => ['sometimes', 'boolean'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ];
    }

    /**
     * Searching the public crossing dataset.
     *
     * @return array<string, mixed>
     */
    public static function publicCrossingFilters(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'country' => 'sometimes|nullable|string|max:64',
            'direction' => 'sometimes|nullable|string|max:32',
        ];
    }

    /**
     * Filtering the public crossings API. Every filter is a plain text: an
     * unknown value matches nothing, an array or an oversized one is refused.
     *
     * @return array<string, mixed>
     */
    public static function publicCrossingIndex(): array
    {
        return [
            'type' => 'sometimes|nullable|string|max:64',
            'country' => 'sometimes|nullable|string|max:64',
            'governorate' => 'sometimes|nullable|string|max:128',
            'status' => 'sometimes|nullable|string|max:64',
            'direction' => 'sometimes|nullable|string|max:32',
            'q' => 'sometimes|nullable|string|max:120',
        ];
    }

    /**
     * Filtering the public sites API.
     *
     * @return array<string, mixed>
     */
    public static function publicSiteIndex(): array
    {
        return [
            'category' => 'sometimes|nullable|string|max:128',
            'tag' => 'sometimes|nullable|string|max:128',
            'q' => 'sometimes|nullable|string|max:120',
        ];
    }

    /**
     * Filtering the public House members API.
     *
     * @return array<string, mixed>
     */
    public static function publicHouseIndex(): array
    {
        return [
            'governorate' => 'sometimes|nullable|string|max:128',
            'status' => 'sometimes|nullable|string|max:64',
            'gender' => 'sometimes|nullable|string|max:16',
            'q' => 'sometimes|nullable|string|max:120',
        ];
    }

    /**
     * An agent's edit of member `$id`: the id, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function houseMemberChanges(mixed $id): array
    {
        return [...self::recordId(), ...self::houseMember(self::numericId($id), isUpdate: true)];
    }

    /**
     * Filtering the admin member list.
     *
     * @return array<string, mixed>
     */
    public static function houseMemberFilters(): array
    {
        return [
            'governorate' => ['sometimes', 'nullable', 'string', 'max:128'],
            'governorate_id' => ['sometimes', 'nullable', 'string', Rule::in(Governorates::slugs())],
            'status' => ['sometimes', 'nullable', 'string', Rule::in(self::MEMBER_STATUSES)],
            'gender' => ['sometimes', 'nullable', 'string', Rule::in(self::MEMBER_GENDERS)],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ];
    }

    /**
     * An agent's edit of site `$id`: the id, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function siteChanges(mixed $id): array
    {
        return [...self::recordId(), ...self::site(self::numericId($id), isUpdate: true)];
    }

    /**
     * Filtering the admin site list.
     *
     * @return array<string, mixed>
     */
    public static function siteFilters(): array
    {
        return [
            'category' => ['sometimes', 'nullable', 'string', 'max:128'],
            'is_active' => ['sometimes', 'boolean'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ];
    }

    /**
     * The id a uniqueness rule may ignore: only a real integer id, so a
     * malformed one fails its own rule instead of reaching the query.
     */
    private static function numericId(mixed $id): ?int
    {
        $int = filter_var($id, FILTER_VALIDATE_INT);

        return $int === false ? null : $int;
    }
}
