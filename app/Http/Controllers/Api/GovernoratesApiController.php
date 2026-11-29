<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Governorates\GovernorateDataService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the 14 Syrian governorates.
 */
class GovernoratesApiController extends Controller
{
    public function __construct(
        private readonly GovernorateDataService $data,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $hub = $this->data->forHub();
        $governorates = is_array($hub['governorates'] ?? null) ? $hub['governorates'] : [];

        $payload = [
            'data' => $hub,
            'meta' => [
                'count' => count($governorates),
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $detail = $this->data->forGovernorate($id);
        abort_if($detail === null, 404);

        $payload = [
            'data' => $detail,
            'meta' => [
                'id' => $id,
            ],
        ];

        return CachedJson::make($request, $payload);
    }
}
