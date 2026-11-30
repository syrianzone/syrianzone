<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Wildlife\WildlifeData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the Syrian wildlife guide (`/wild`).
 */
class WildlifeApiController extends Controller
{
    public function __construct(
        private readonly WildlifeData $data,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = mb_substr(trim((string) $request->query('q', '')), 0, 120);
        $group = trim((string) $request->query('group', ''));
        $status = trim((string) $request->query('status', ''));

        $hub = $this->data->filteredHub($query, $group, $status);

        $payload = [
            'data' => $hub,
            'meta' => [
                'count' => count($hub['species']),
                'filters' => [
                    'q' => $query !== '' ? $query : null,
                    'group' => $group !== '' ? $group : null,
                    'status' => $status !== '' ? $status : null,
                ],
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    public function show(Request $request, string $slug): JsonResponse
    {
        $detail = $this->data->forSpecies($slug);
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
