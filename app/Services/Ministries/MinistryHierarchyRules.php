<?php

namespace App\Services\Ministries;

use App\Models\MinistrySubordinateBody;
use Illuminate\Validation\Rule;

/**
 * Validation rules for Ministry Hierarchy & subordinate body operations.
 */
final class MinistryHierarchyRules
{
    /**
     * @return array<string, list<mixed>>
     */
    public static function listHierarchy(): array
    {
        return [
            'ministry_slug' => ['required', 'string', 'max:100'],
            'include_inactive' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function saveBody(): array
    {
        return [
            'body_id' => ['nullable', 'string', 'uuid'],
            'ministry_slug' => ['required_without:body_id', 'nullable', 'string', 'max:100'],
            'slug' => ['nullable', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'name_ar' => ['required_without:body_id', 'nullable', 'string', 'max:255'],
            'name_en' => ['nullable', 'string', 'max:255'],
            'kind' => ['nullable', 'string', Rule::in(MinistrySubordinateBody::KINDS)],
            'description_ar' => ['nullable', 'string', 'max:5000'],
            'official_entity_id' => ['nullable', 'string', 'max:255', 'exists:official_entities,id'],
            'head_official_id' => ['nullable', 'string', 'uuid', 'exists:govt_officials,id'],
            'head_name_ar' => ['nullable', 'string', 'max:255'],
            'head_title_ar' => ['nullable', 'string', 'max:255'],
            'source_url' => ['nullable', 'string', 'url:http,https', 'max:2048'],
            'first_seen_at' => ['nullable', 'string', 'date_format:Y-m-d'],
            'last_seen_at' => ['nullable', 'string', 'date_format:Y-m-d'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
            'is_active' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, list<mixed>>
     */
    public static function deleteBody(): array
    {
        return [
            'body_id' => ['required', 'string', 'uuid'],
        ];
    }
}
