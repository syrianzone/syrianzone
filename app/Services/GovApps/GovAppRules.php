<?php

namespace App\Services\GovApps;

/**
 * Validation rules for the government apps admin: creating, editing and
 * reordering apps.
 */
final class GovAppRules
{
    /**
     * A new app, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function store(): array
    {
        return [
            'id' => 'required|string|max:128|unique:gov_apps,id|alpha_dash',
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string',
            'description_ar' => 'nullable|string',
            'official_entity_id' => 'nullable|string|max:128|exists:official_entities,id',
            'overview_ar' => 'nullable|string|max:10000',
            'features' => 'nullable|array|max:20',
            'features.*' => 'nullable|string|max:500',
            'requirements' => 'nullable|array|max:20',
            'requirements.*' => 'nullable|string|max:500',
            'faqs' => 'nullable|array|max:20',
            'faqs.*.q' => 'required_with:faqs|string|max:500',
            'faqs.*.a' => 'required_with:faqs|string|max:2000',
            'notice' => 'sometimes|nullable|array',
            'notice.tone' => 'nullable|string|in:destructive,warning,info',
            'notice.title' => 'nullable|string|max:255',
            'notice.body' => 'nullable|string|max:2000',
            'notice.expires_at' => 'nullable|date',
            'verified_at' => 'nullable|date',
            'icon_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'links' => 'nullable|array',
            'links.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing an app. The guide fields are `sometimes`, so a caller that
     * leaves them out keeps what is stored.
     *
     * @return array<string, mixed>
     */
    public static function update(): array
    {
        return [
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string',
            'description_ar' => 'nullable|string',
            'official_entity_id' => 'sometimes|nullable|string|max:128|exists:official_entities,id',
            'overview_ar' => 'sometimes|nullable|string|max:10000',
            'features' => 'sometimes|nullable|array|max:20',
            'features.*' => 'nullable|string|max:500',
            'requirements' => 'sometimes|nullable|array|max:20',
            'requirements.*' => 'nullable|string|max:500',
            'faqs' => 'sometimes|nullable|array|max:20',
            'faqs.*.q' => 'required_with:faqs|string|max:500',
            'faqs.*.a' => 'required_with:faqs|string|max:2000',
            'notice' => 'sometimes|nullable|array',
            'notice.tone' => 'nullable|string|in:destructive,warning,info',
            'notice.title' => 'nullable|string|max:255',
            'notice.body' => 'nullable|string|max:2000',
            'notice.expires_at' => 'nullable|date',
            'verified_at' => 'sometimes|nullable|date',
            'icon_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'links' => 'nullable|array',
            'links.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A new order for the apps: each id with its order column.
     *
     * @return array<string, mixed>
     */
    public static function reorder(): array
    {
        return [
            'orders' => 'required|array',
            'orders.*.id' => 'required|exists:gov_apps,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }
}
