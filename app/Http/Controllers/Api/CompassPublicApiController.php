<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Models\CompassFigure;
use App\Services\Compass\CompassRoster;
use App\Support\Compass\CompassStats;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Public read-only JSON API for the Syrian Political Compass (aggregate stats & config).
 */
class CompassPublicApiController extends Controller
{
    public function __construct(private readonly CompassRoster $roster) {}

    public function stats(Request $request): JsonResponse
    {
        $stats = Cache::remember(
            CompassStats::PUBLIC_CACHE_KEY,
            now()->addMinutes(10),
            fn () => CompassStats::aggregateAnonymous(),
        );

        $personas = $this->roster->personaNames(includeDisabled: false);

        $payload = [
            'data' => [
                'stats' => $stats,
                'personas' => $personas,
            ],
            'meta' => [
                'personas_count' => count($personas),
            ],
        ];

        return CachedJson::make($request, $payload);
    }

    public function config(Request $request): JsonResponse
    {
        $figures = $this->roster->enabledFigures();
        $personas = $this->roster->enabledPersonas();

        $payload = [
            'data' => [
                'figures' => $figures,
                'personas' => $personas,
                'categories' => CompassFigure::CATEGORIES,
                'axes' => CompassStats::AXIS_IDS,
            ],
            'meta' => [
                'figures_count' => count($figures),
                'personas_count' => count($personas),
            ],
        ];

        return CachedJson::make($request, $payload);
    }
}
