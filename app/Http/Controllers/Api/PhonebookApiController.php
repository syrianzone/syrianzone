<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Phonebook\PhonebookCache;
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

        $categoryPayload = PhonebookCache::publicCategories();
        $filtered = PhonebookCache::search($categoryId, $query);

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
