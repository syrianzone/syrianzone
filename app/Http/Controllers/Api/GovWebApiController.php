<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\GovWeb\GovWebRules;
use App\Services\GovWeb\GovWebService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public read-only JSON API for the Government Website Observatory (`/gov-web`).
 */
class GovWebApiController extends Controller
{
    public function __construct(
        private readonly GovWebService $govWeb,
    ) {}

    /**
     * Tracked Syrian government websites, summary KPIs, axis averages, and guidelines catalog.
     */
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(GovWebRules::publicIndex());
        $category = trim((string) ($filters['category'] ?? ''));
        $health = trim((string) ($filters['health'] ?? ''));
        $query = trim((string) ($filters['q'] ?? ''));

        $data = $this->govWeb->indexPayload($category, $health, $query);

        $payload = [
            'data' => $data,
            'meta' => [
                'count' => count($data['sites']),
                'filters' => [
                    'category' => $category !== '' ? $category : null,
                    'health' => $health !== '' ? $health : null,
                    'q' => $query !== '' ? $query : null,
                ],
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    /**
     * NANS Government Website Guidelines catalog (axes and rules).
     */
    public function rules(Request $request): JsonResponse
    {
        $catalog = $this->govWeb->rulesPayload();

        $payload = [
            'data' => $catalog,
            'meta' => [
                'rules_count' => count($catalog['rules']),
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    /**
     * Detailed compliance report, rule breakdown, and monthly scan history for one website.
     */
    public function show(Request $request, string $slug): JsonResponse
    {
        $detail = $this->govWeb->showPayload($slug);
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
