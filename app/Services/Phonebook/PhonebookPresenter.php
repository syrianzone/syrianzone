<?php

namespace App\Services\Phonebook;

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;

/**
 * The phonebook rows as the MCP tools return them.
 */
final class PhonebookPresenter
{
    /**
     * @return array{id: string, label_ar: string, label_en: string, icon: string|null, order_column: int, is_active: bool}
     */
    public function category(PhonebookCategory $category): array
    {
        return [
            'id' => $category->id,
            'label_ar' => $category->label_ar,
            'label_en' => $category->label_en,
            'icon' => $category->icon,
            'order_column' => (int) $category->order_column,
            'is_active' => (bool) $category->is_active,
        ];
    }

    /**
     * An entry, with its category's Arabic label when the category is loaded.
     *
     * @return array{id: string, category_id: string, category_label_ar: string|null, name_ar: string, name_en: string|null, number: string, is_whatsapp: bool, source_url: string|null, governorate_id: string|null, official_entity_id: string|null, order_column: int, is_active: bool}
     */
    public function entry(PhonebookEntry $entry): array
    {
        return [
            'id' => $entry->id,
            'category_id' => $entry->category_id,
            'category_label_ar' => $entry->category?->label_ar,
            'name_ar' => $entry->name_ar,
            'name_en' => $entry->name_en,
            'number' => $entry->number,
            'is_whatsapp' => (bool) $entry->is_whatsapp,
            'source_url' => $entry->source_url,
            'governorate_id' => $entry->governorate_id,
            'official_entity_id' => $entry->official_entity_id,
            'order_column' => (int) $entry->order_column,
            'is_active' => (bool) $entry->is_active,
        ];
    }
}
