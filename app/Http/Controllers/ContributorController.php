<?php

namespace App\Http\Controllers;

use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Contributors\ContributorDirectory;
use App\Services\Contributors\ContributorRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ContributorController extends Controller
{
    public function __construct(private readonly ContributorDirectory $contributors) {}

    /** The contributors, most contributions first, 20 to a page. */
    public function index(Request $request): JsonResponse
    {
        $request->validate(ContributorRules::index());

        $response = Envelope::paginated($this->contributors->paginate());
        // The same for every caller: cached, and a 304 when nothing changed.
        CachedJson::share($request, $response);

        return $response;
    }

    /** One contributor with their contributions. */
    public function show(Request $request, string $contributor): JsonResponse
    {
        $response = Envelope::make($this->contributors->findWithContributionsOrFail($contributor));
        CachedJson::share($request, $response);

        return $response;
    }
}
