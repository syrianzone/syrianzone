<?php

namespace App\Services\Phonebook;

use App\Support\Governorates;
use App\Support\Validation\PartialRules;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the phonebook admin: categories, entries and their
 * order.
 */
final class PhonebookRules
{
    /**
     * The most rows one reorder may name: each costs an `exists` lookup. Far
     * above any list the dashboard sorts in one go.
     */
    private const ORDERS_MAX = 1000;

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
            'governorate_id' => ['nullable', 'string', Rule::in(Governorates::slugs())],
            'official_entity_id' => ['nullable', 'string', 'exists:official_entities,id'],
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
            'governorate_id' => ['nullable', 'string', Rule::in(Governorates::slugs())],
            'official_entity_id' => ['nullable', 'string', 'exists:official_entities,id'],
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
            'orders' => 'required|array|max:'.self::ORDERS_MAX,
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
            'orders' => 'required|array|max:'.self::ORDERS_MAX,
            'orders.*.id' => 'required|exists:phonebook_entries,id',
            'orders.*.order_column' => 'required|integer',
        ];
    }

    /**
     * An agent's edit of a category: its id, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function categoryChanges(): array
    {
        return ['id' => 'required|string|max:64', ...PartialRules::of(self::updateCategory())];
    }

    /**
     * An agent's edit of an entry: its id, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function entryChanges(): array
    {
        return ['id' => 'required|string|max:128', ...PartialRules::of(self::updateEntry())];
    }

    /**
     * Naming one category.
     *
     * @return array<string, mixed>
     */
    public static function category(): array
    {
        return ['id' => 'required|string|max:64'];
    }

    /**
     * Naming one entry.
     *
     * @return array<string, mixed>
     */
    public static function entry(): array
    {
        return ['id' => 'required|string|max:128'];
    }

    /**
     * Showing or hiding one category.
     *
     * @return array<string, mixed>
     */
    public static function categoryVisibility(): array
    {
        return ['id' => 'required|string|max:64', 'is_active' => 'required|boolean'];
    }

    /**
     * Showing or hiding one entry.
     *
     * @return array<string, mixed>
     */
    public static function entryVisibility(): array
    {
        return ['id' => 'required|string|max:128', 'is_active' => 'required|boolean'];
    }

    /**
     * Filtering the category list.
     *
     * @return array<string, mixed>
     */
    public static function categoryFilters(): array
    {
        return ['only_active' => 'sometimes|boolean'];
    }

    /**
     * Filtering the entry list.
     *
     * @return array<string, mixed>
     */
    public static function entryFilters(): array
    {
        return [
            'category_id' => 'sometimes|string|max:64',
            'governorate_id' => ['sometimes', 'nullable', 'string', Rule::in(Governorates::slugs())],
            'official_entity_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'only_active' => 'sometimes|boolean',
        ];
    }

    /**
     * Filtering the public HTTP list: only what that endpoint reads.
     *
     * @return array<string, mixed>
     */
    public static function publicIndex(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'category_id' => 'sometimes|nullable|string|max:64',
        ];
    }

    /**
     * Searching the public phonebook: a text, a category, and how many
     * entries to return.
     *
     * @return array<string, mixed>
     */
    public static function publicSearch(): array
    {
        return [
            'q' => 'sometimes|nullable|string|max:120',
            'category_id' => 'sometimes|nullable|string|max:64',
            'governorate_id' => ['sometimes', 'nullable', 'string', Rule::in(Governorates::slugs())],
            'limit' => 'sometimes|integer|min:1|max:200',
        ];
    }
}
