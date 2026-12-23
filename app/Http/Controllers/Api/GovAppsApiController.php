<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppRules;
use App\Services\GovApps\GovAppService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Public read-only JSON API for the Syrian government apps directory.
 */
class GovAppsApiController extends Controller
{
    public function __construct(
        private readonly GovAppPresenter $presenter,
        private readonly GovAppService $apps,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(GovAppRules::publicIndex());
        $query = trim((string) ($filters['q'] ?? ''));

        $apps = Cache::flexible(GovAppService::APPS_CACHE_KEY, [600, 1200], function () {
            return $this->presenter->publicItems($this->apps->activeApps());
        });

        $filtered = $this->presenter->search($apps, $query);

        $payload = [
            'data' => $filtered,
            'meta' => [
                'count' => count($filtered),
                'filters' => [
                    'q' => $query !== '' ? $query : null,
                ],
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $app = $this->apps->activeAppOrFail($id);

        $related = $this->apps->relatedApps($app);

        $payload = [
            'data' => $this->presenter->publicDetail($app),
            'meta' => [
                'related' => $this->presenter->publicItems($related),
            ],
        ];

        return CachedJson::make($request, $payload);
    }
}
