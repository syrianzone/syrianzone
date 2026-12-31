<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Universities\UniversityDirectory;
use App\Services\Universities\UniversityRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public, read-only API for Syrian universities and their campuses (`/api/v1/universities`). */
class UniversitiesApiController extends Controller
{
    /**
     * List active Syrian universities (public, private, higher institutes, and SVU)
     * with their campuses, faculties, MOHE fee notes, and live SyOfficial/GovWeb links.
     */
    public function index(Request $request, UniversityDirectory $directory): JsonResponse
    {
        $filters = $request->validate(UniversityRules::publicIndex());
        $items = $directory->forApiList($filters);

        $campusesCount = (int) array_sum(array_map(
            static fn (array $item): int => (int) $item['campuses_count'],
            $items,
        ));

        $response = Envelope::make($items, meta: [
            'total' => count($items),
            'campuses_total' => $campusesCount,
        ]);
        CachedJson::share($request, $response);

        return $response;
    }

    /**
     * Show one Syrian university by slug with all of its campuses, faculties,
     * contact info, live official accounts, and website health status.
     */
    public function show(Request $request, string $slug, UniversityDirectory $directory): JsonResponse
    {
        $payload = $directory->forUniversity($slug);
        if ($payload === null) {
            return response()->json(['message' => 'الجامعة المطلوبة غير موجودة.'], 404);
        }

        $response = Envelope::make($payload['university']);
        CachedJson::share($request, $response);

        return $response;
    }
}
