<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\UpstreamUnavailable;
use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Atlas\AtlasData;
use App\Services\Atlas\AtlasLive;
use App\Services\Atlas\AtlasRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The atlas's public API (doc 05 § API): the current figures of every unit,
 * one unit with its citations, one unit's DTM rounds, and the live weather and air quality. The
 * page reads the same `AtlasData::summary()` as its Inertia prop.
 */
class AtlasController extends Controller
{
    private const UNKNOWN_UNIT = 'لا توجد وحدة إدارية بهذا المعرّف.';

    /** How long a published release is cached: it changes only with an import. */
    private const DATA_MAX_AGE = 3600;

    /** How long a stale live answer is cached, so the next try comes soon. */
    private const STALE_MAX_AGE = 60;

    /**
     * Every current dataset, measure (with its class breaks), unit and value.
     * `level` keeps one level's units and values.
     */
    public function index(Request $request, AtlasData $atlas): JsonResponse
    {
        $validated = $request->validate(AtlasRules::publicIndex());

        $response = Envelope::make($atlas->summary($validated['level'] ?? null));
        CachedJson::share($request, $response, self::DATA_MAX_AGE);

        return $response;
    }

    /** One unit with every current figure and the dataset each comes from. */
    public function unit(Request $request, AtlasData $atlas, string $unit): JsonResponse
    {
        $found = $atlas->unit($unit);
        abort_if($found === null, 404, self::UNKNOWN_UNIT);

        $response = Envelope::make($found);
        CachedJson::share($request, $response, self::DATA_MAX_AGE);

        return $response;
    }

    /**
     * One unit's population, IDPs, IDP returnees and arrivals from abroad in
     * every DTM round from round 2, oldest first.
     */
    public function history(Request $request, AtlasData $atlas, string $unit): JsonResponse
    {
        $found = $atlas->unitHistory($unit);
        abort_if($found === null, 404, self::UNKNOWN_UNIT);

        $response = Envelope::make($found);
        CachedJson::share($request, $response, self::DATA_MAX_AGE);

        return $response;
    }

    /**
     * The weather and air quality now at the 14 governorate capitals, or at
     * one district's centre (`unit=dist:…`). A part the upstream could not
     * answer is null and its source says `available: false`; `503` when
     * neither part has an answer.
     */
    public function environment(Request $request, AtlasLive $live): JsonResponse
    {
        $validated = $request->validate(AtlasRules::environment());

        try {
            $environment = $live->environment($validated['unit'] ?? null);
        } catch (UpstreamUnavailable) {
            return response()->json(['message' => 'تعذّر جلب الطقس وجودة الهواء الآن.'], 503);
        }
        abort_if($environment === null, 404, self::UNKNOWN_UNIT);

        $response = Envelope::make($environment);
        CachedJson::share($request, $response, $environment['stale'] ? self::STALE_MAX_AGE : AtlasLive::WEATHER_TTL);

        return $response;
    }
}
