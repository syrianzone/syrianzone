<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Search\GlobalSearch;
use App\Services\Search\SearchRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GlobalSearchController extends Controller
{
    public function __construct(private readonly GlobalSearch $search) {}

    /**
     * The site-wide search box: a few matches per module, keyed by module. A
     * query under two characters answers every module empty.
     */
    public function search(Request $request): JsonResponse
    {
        $validated = $request->validate(SearchRules::globalSearch());

        $results = $this->search->results((string) ($validated['q'] ?? ''));

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($results, previous: $results);
    }
}
