<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Transit\PoiSearch;
use Illuminate\Http\Request;

/**
 * POI search for the transit map ("where is the nearest mosque/cafe?"). The
 * upstream strategy, caching and failure handling live in PoiSearch.
 */
class PoiSearchController extends Controller
{
    public function search(Request $request, PoiSearch $pois)
    {
        $validated = $request->validate([
            'q' => 'required|string|min:3|max:100',
            'city_id' => 'sometimes|string|exists:cities,id',
        ]);

        return Envelope::make($pois->search($validated['q'], $validated['city_id'] ?? null))
            ->header('Cache-Control', 'public, max-age=3600');
    }
}
