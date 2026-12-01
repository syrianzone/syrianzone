<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Civic\JusticeData;
use App\Services\Civic\PrioritiesData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public, read-only content of pages whose data ships with the site rather
 * than living in the database: the priorities simulator and transitional
 * justice. The same for every caller, so cached for a day with an ETag.
 */
class CivicContentApiController extends Controller
{
    private const MAX_AGE = 86400;

    /**
     * The reconstruction-priorities simulator: the files to spread `budget`
     * points over, their sub-files (at most `max_sub_files` chosen), the
     * reference profiles a result is compared with, and the sub-files that
     * depend on others. Nothing is submitted: a result is shared as the page's
     * `?state=` link.
     */
    public function priorities(Request $request, PrioritiesData $priorities): JsonResponse
    {
        $response = Envelope::make($priorities->all());
        CachedJson::share($request, $response, self::MAX_AGE);

        return $response;
    }

    /**
     * Transitional justice: the detainees the Ministry of Interior announced,
     * counted by rank, the named individuals, and the former regime's chain of
     * command with each member marked when they are on that list.
     */
    public function justice(Request $request, JusticeData $justice): JsonResponse
    {
        $response = Envelope::make($justice->all());
        CachedJson::share($request, $response, self::MAX_AGE);

        return $response;
    }
}
