<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Jobs\JobDirectory;
use App\Services\Jobs\JobRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public, read-only API of the jobs section. */
class JobsApiController extends Controller
{
    /**
     * Open jobs from the official pages of Syrian institutions, soonest
     * deadline first, filtered by the query. Each links to the page it was
     * announced on, where the description and the application are.
     *
     * `meta.checked_at` is the latest time any one official page was read; the
     * jobs of a page that did not answer then may be older.
     */
    public function index(Request $request, JobDirectory $directory): JsonResponse
    {
        $items = $directory->search($request->validate(JobRules::publicIndex()));

        $response = Envelope::make($items, meta: [
            'total' => count($items),
            'checked_at' => $directory->checkedAt(),
        ]);
        CachedJson::share($request, $response);

        return $response;
    }
}
