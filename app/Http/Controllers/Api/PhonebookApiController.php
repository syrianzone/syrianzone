<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Phonebook\PhonebookCache;
use App\Services\Phonebook\PhonebookRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the Syrian phonebook directory.
 */
class PhonebookApiController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(PhonebookRules::publicIndex());
        $categoryId = trim((string) ($filters['category_id'] ?? ''));
        $query = trim((string) ($filters['q'] ?? ''));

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
