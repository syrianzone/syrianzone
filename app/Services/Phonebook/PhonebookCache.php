<?php

namespace App\Services\Phonebook;

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Services\Edge\CloudflareEdgePurge;
use App\Support\ArabicSearch;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Cache;

/**
 * The public phonebook feed's cache entries.
 *
 * The categories and the entries are read and invalidated together, so one
 * class holds both keys and one call drops them; no controller has to know the
 * other's key.
 */
final class PhonebookCache
{
    public const CATEGORIES_KEY = 'phonebook:db_categories_v1';

    public const ENTRIES_KEY = 'phonebook:db_entries_v4';

    /**
     * @return Collection<int, PhonebookCategory>
     */
    public static function categories(): Collection
    {
        return Cache::flexible(self::CATEGORIES_KEY, [600, 1200], function () {
            return PhonebookCategory::where('is_active', true)
                ->orderBy('order_column')
                ->get();
        });
    }

    /**
     * @return list<array{id: string, category_id: string, category_ar: string, category_en: string, name_ar: string, name_en: string, number: string, is_whatsapp: bool, source_url: string, governorate_id: ?string, official_entity_id: ?string}>
     */
    public static function entries(): array
    {
        return Cache::flexible(self::ENTRIES_KEY, [600, 1200], function () {
            $entries = PhonebookEntry::with('category')
                ->where('is_active', true)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                // An entry's order counts from 1 inside its category, so the category's order comes first.
                ->orderBy(PhonebookCategory::select('order_column')->whereColumn('phonebook_categories.id', 'phonebook_entries.category_id'))
                ->orderBy('category_id')
                ->orderBy('order_column')
                ->get();

            $items = [];
            foreach ($entries as $item) {
                $items[] = [
                    'id' => (string) $item->id,
                    'category_id' => (string) $item->category_id,
                    'category_ar' => (string) ($item->category?->label_ar ?? ''),
                    'category_en' => (string) ($item->category?->label_en ?? ''),
                    'name_ar' => (string) $item->name_ar,
                    'name_en' => (string) ($item->name_en ?? ''),
                    'number' => (string) $item->number,
                    'is_whatsapp' => (bool) $item->is_whatsapp,
                    'source_url' => (string) ($item->source_url ?? ''),
                    'governorate_id' => $item->governorate_id !== null ? (string) $item->governorate_id : null,
                    'official_entity_id' => $item->official_entity_id !== null ? (string) $item->official_entity_id : null,
                ];
            }

            return $items;
        });
    }

    /**
     * The active entries in one category (blank for all) that match a query
     * across both names, the number and the category labels, folding Arabic
     * spelling variants. A blank query matches every entry.
     *
     * @return list<array{id: string, category_id: string, category_ar: string, category_en: string, name_ar: string, name_en: string, number: string, is_whatsapp: bool, source_url: string, governorate_id: ?string, official_entity_id: ?string}>
     */
    public static function search(string $categoryId, string $query, string $governorateId = ''): array
    {
        $folded = ArabicSearch::fold($query);
        $matches = [];
        foreach (self::entries() as $item) {
            if ($categoryId !== '' && $item['category_id'] !== $categoryId) {
                continue;
            }
            if ($governorateId !== '' && ($item['governorate_id'] ?? null) !== $governorateId) {
                continue;
            }
            if ($folded !== '' && ! str_contains(ArabicSearch::fold(implode(' ', [
                $item['name_ar'], $item['name_en'], $item['number'], $item['category_ar'], $item['category_en'],
            ])), $folded)) {
                continue;
            }
            $matches[] = $item;
        }

        return $matches;
    }

    /**
     * The active categories as the public API presents them.
     *
     * @return list<array{id: string, label_ar: string, label_en: string, icon: ?string, order_column: int}>
     */
    public static function publicCategories(): array
    {
        $out = [];
        foreach (self::categories() as $cat) {
            $out[] = [
                'id' => (string) $cat->id,
                'label_ar' => (string) $cat->label_ar,
                'label_en' => (string) $cat->label_en,
                'icon' => $cat->icon,
                'order_column' => (int) $cat->order_column,
            ];
        }

        return $out;
    }

    public static function forget(): void
    {
        Cache::forget(self::CATEGORIES_KEY);
        Cache::forget(self::ENTRIES_KEY);
        CloudflareEdgePurge::purgePaths(['/phonebook', '/api/v1/phonebook']);
    }
}
