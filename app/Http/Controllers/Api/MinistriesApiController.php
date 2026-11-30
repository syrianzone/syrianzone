<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Ministries\MinistryDirectoryService;
use App\Services\Ministries\MinistryRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for Syrian ministries and sovereign bodies.
 */
class MinistriesApiController extends Controller
{
    public function __construct(
        private readonly MinistryDirectoryService $directory,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(MinistryRules::publicIndex());
        $kind = trim((string) ($filters['kind'] ?? ''));
        $status = trim((string) ($filters['status'] ?? ''));
        $query = trim((string) ($filters['q'] ?? ''));

        $index = $this->directory->filteredIndexPayload($kind, $status, $query);

        $payload = [
            'data' => $index,
            'meta' => [
                'count' => count($index['all_ministries']),
                'filters' => [
                    'kind' => $kind !== '' ? $kind : null,
                    'status' => $status !== '' ? $status : null,
                    'q' => $query !== '' ? $query : null,
                ],
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        $detail = $this->directory->showPayload($slug);
        abort_if($detail === null, 404);

        $payload = [
            'data' => $detail,
            'meta' => [
                'slug' => $slug,
            ],
        ];

        return CachedJson::make($request, $payload);
    }
}
