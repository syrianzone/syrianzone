<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Services\SyOfficial\SyOfficialRules;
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
        $filters = $request->validate(SyOfficialRules::publicIndex());
        $categoryId = trim((string) ($filters['category_id'] ?? ''));
        $query = trim((string) ($filters['q'] ?? ''));

        $categoryPayload = SyOfficialDirectoryService::publicCategoryItems();
        $filtered = SyOfficialDirectoryService::searchPublicEntities($this->presenter, $categoryId, $query);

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
