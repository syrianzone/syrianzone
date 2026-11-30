<?php

namespace App\Services\SyOfficial;

/**
 * Validation rules for the SyOfficial admin: categories, entities and their
 * order.
 */
final class SyOfficialRules
{
    /**
     * A new category, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function storeCategory(): array
    {
        return [
            'id' => 'required|string|max:64|unique:official_categories,id|alpha_dash',
            'label_ar' => 'required|string|max:255',
            'label_en' => 'required|string|max:255',
            'icon' => 'nullable|string|max:64',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing a category.
     *
     * @return array<string, mixed>
     */
    public static function updateCategory(): array
    {
        return [
            'label_ar' => 'required|string|max:255',
            'label_en' => 'required|string|max:255',
            'icon' => 'nullable|string|max:64',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A new entity, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function storeEntity(): array
    {
        return [
            'id' => 'required|string|max:128|unique:official_entities,id|alpha_dash',
            'category_id' => 'required|exists:official_categories,id',
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string',
            'description_ar' => 'nullable|string',
            'image_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800', // Max 5MB
            'socials' => 'nullable|array',
            'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing an entity.
     *
     * @return array<string, mixed>
     */
    public static function updateEntity(): array
    {
        return [
            'category_id' => 'required|exists:official_categories,id',
            'name' => 'required|string|max:255',
            'name_ar' => 'required|string|max:255',
            'description' => 'nullable|string',
            'description_ar' => 'nullable|string',
            'image_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'socials' => 'nullable|array',
            'socials.*' => 'nullable|string|max:2048|starts_with:http://,https://',
            'is_active' => 'boolean',
        ];
    }

    /**
     * A new order for the categories.
     *
     * @return array<string, mixed>
     */
    public static function reorderCategories(): array
    {
        return [
            'orders' => 'required|array',
            'orders.*.id' => 'required|exists:official_categories,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }

    /**
     * A new order for the entities.
     *
     * @return array<string, mixed>
     */
    public static function reorderEntities(): array
    {
        return [
            'orders' => 'required|array',
            'orders.*.id' => 'required|exists:official_entities,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }
}
