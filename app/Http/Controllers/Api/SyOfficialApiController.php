<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Support\ArabicSearch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the SyOfficial directory of official accounts.
 */
class SyOfficialApiController extends Controller
{
    public function __construct(
        private readonly SyOfficialPresenter $presenter,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $categoryId = trim((string) $request->query('category_id', ''));
        $query = mb_substr(trim((string) $request->query('q', '')), 0, 120);

        $categories = SyOfficialDirectoryService::publicCategories();
        $entities = SyOfficialDirectoryService::publicEntities($this->presenter);

        $filtered = $entities;

        if ($categoryId !== '') {
            $filtered = array_values(array_filter(
                $filtered,
                fn (array $item): bool => (string) ($item['category'] ?? $item['category_id'] ?? '') === $categoryId,
            ));
        }

        $folded = ArabicSearch::fold($query);
        if ($folded !== '') {
            $filtered = array_values(array_filter($filtered, function (array $item) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', [
                    (string) ($item['id'] ?? ''),
                    (string) ($item['name'] ?? ''),
                    (string) ($item['name_ar'] ?? ''),
                    (string) ($item['description'] ?? ''),
                    (string) ($item['description_ar'] ?? ''),
                ]));

                return str_contains($haystack, $folded);
            }));
        }

        $categoryPayload = collect($categories)->map(fn ($cat) => [
            'id' => $cat->id,
            'label_ar' => $cat->label_ar,
            'label_en' => $cat->label_en,
            'order_column' => (int) $cat->order_column,
        ])->values()->all();

        $payload = [
            'data' => [
                'categories' => $categoryPayload,
                'entities' => $filtered,
            ],
            'meta' => [
                'categories_count' => count($categoryPayload),
                'entities_count' => count($filtered),
                'filters' => [
                    'category_id' => $categoryId !== '' ? $categoryId : null,
                    'q' => $query !== '' ? $query : null,
                ],
            ],
        ];

        return CachedJson::make($request, $payload);
    }
}
