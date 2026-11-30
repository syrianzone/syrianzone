<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Hotels\HotelDirectory;
use App\Services\Hotels\HotelRules;
use Illuminate\Http\Request;

class HotelController extends Controller
{
    /**
     * Every hotel as map pins: a GeoJSON FeatureCollection.
     *
     * The body is the GeoJSON document itself (`{type, features}`, RFC 7946),
     * not the `{data}` envelope: map libraries read it as it is, and wrapping
     * it while the previous release still reads the bare keys would send
     * every pin twice.
     */
    public function mapData(Request $request, HotelDirectory $directory)
    {
        $response = response()->json($directory->mapGeoJson())->header('Cache-Control', 'public, max-age=60');
        // the pins only change on a sync: a client revalidating after the minute
        // gets a 304 instead of the whole set again
        $response->setEtag(sha1((string) $response->getContent()));
        $response->isNotModified($request);

        return $response;
    }

    public function index(Request $request, HotelDirectory $directory)
    {
        $validated = $request->validate(HotelRules::filters());

        return Envelope::paginated($directory->search($validated));
    }

    public function show(int $id, HotelDirectory $directory)
    {
        return Envelope::make($directory->detail($directory->findOrFail($id)));
    }
}
