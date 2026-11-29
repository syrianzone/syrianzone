<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Phonebook\PhonebookCache;
use App\Support\ArabicSearch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the Syrian phonebook directory.
 */
class PhonebookApiController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $categoryId = trim((string) $request->query('category_id', ''));
        $query = mb_substr(trim((string) $request->query('q', '')), 0, 120);

        $categories = PhonebookCache::categories();
        $entries = PhonebookCache::entries();

        $filtered = $entries;

        if ($categoryId !== '') {
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $item): bool => (string) ($item['category_id'] ?? '') === $categoryId,
            ));
        }

        $folded = ArabicSearch::fold($query);
        if ($folded !== '') {
            $filtered = array_values(array_filter($filtered, function (array $item) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', [
                    (string) ($item['name_ar'] ?? ''),
                    (string) ($item['name_en'] ?? ''),
                    (string) ($item['number'] ?? ''),
                    (string) ($item['category_ar'] ?? ''),
                    (string) ($item['category_en'] ?? ''),
                ]));

                return str_contains($haystack, $folded);
            }));
        }

        $categoryPayload = collect($categories)->map(fn ($cat) => [
            'id' => $cat->id,
            'label_ar' => $cat->label_ar,
            'label_en' => $cat->label_en,
            'icon' => $cat->icon,
            'order_column' => (int) $cat->order_column,
        ])->values()->all();

        $payload = [
            'data' => [
                'categories' => $categoryPayload,
                'entries' => $filtered,
            ],
            'meta' => [
                'categories_count' => count($categoryPayload),
                'entries_count' => count($filtered),
                'filters' => [
                    'category_id' => $categoryId !== '' ? $categoryId : null,
                    'q' => $query !== '' ? $query : null,
                ],
            ],
        ];

        return CachedJson::make($request, $payload);
    }
}
