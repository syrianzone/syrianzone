<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Abroad\AbroadRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public, read-only API of the Syrians-abroad directory. A directory of
 * sources: each resource says who runs it, what it is and its languages,
 * with the date its page was last checked.
 */
class AbroadApiController extends Controller
{
    public function __construct(
        private readonly AbroadDirectory $directory,
    ) {}

    /**
     * The host countries the directory covers, with their resource counts.
     */
    public function countries(Request $request): JsonResponse
    {
        $countries = $this->directory->countries();

        $response = Envelope::make($countries, meta: [
            'total' => count($countries),
            'verified_at' => $this->directory->lastVerifiedAt(),
        ]);
        CachedJson::share($request, $response);

        return $response;
    }

    /**
     * One host country and the resources listed for it.
     */
    public function country(Request $request, string $slug): JsonResponse
    {
        $country = $this->directory->countryWithResources($slug);
        abort_if($country === null, 404);

        $response = Envelope::make($country);
        CachedJson::share($request, $response);

        return $response;
    }

    /**
     * Resources, filtered by the query. `country=global` lists the resources
     * that apply in every country.
     */
    public function resources(Request $request): JsonResponse
    {
        $items = $this->directory->search($request->validate(AbroadRules::publicResourceIndex()));

        $response = Envelope::make($items, meta: ['total' => count($items)]);
        CachedJson::share($request, $response);

        return $response;
    }
}
