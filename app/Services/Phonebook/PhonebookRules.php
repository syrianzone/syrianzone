<?php

namespace App\Services\Phonebook;

/**
 * Validation rules for the phonebook admin: categories, entries and their
 * order.
 */
final class PhonebookRules
{
    /**
     * A new category, with its caller-chosen id.
     *
     * @return array<string, mixed>
     */
    public static function storeCategory(): array
    {
        return [
            'id' => 'required|string|max:64|unique:phonebook_categories,id|alpha_dash',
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
     * A new entry. The id is optional.
     *
     * @return array<string, mixed>
     */
    public static function storeEntry(): array
    {
        return [
            'id' => 'nullable|string|max:128|unique:phonebook_entries,id|alpha_dash',
            'category_id' => 'required|exists:phonebook_categories,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'number' => 'required|string|max:64',
            'is_whatsapp' => 'boolean',
            'source_url' => 'nullable|url|max:500',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Editing an entry.
     *
     * @return array<string, mixed>
     */
    public static function updateEntry(): array
    {
        return [
            'category_id' => 'required|exists:phonebook_categories,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'number' => 'required|string|max:64',
            'is_whatsapp' => 'boolean',
            'source_url' => 'nullable|url|max:500',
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
            'orders.*.id' => 'required|exists:phonebook_categories,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }

    /**
     * A new order for the entries.
     *
     * @return array<string, mixed>
     */
    public static function reorderEntries(): array
    {
        return [
            'orders' => 'required|array',
            'orders.*.id' => 'required|exists:phonebook_entries,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }
}
