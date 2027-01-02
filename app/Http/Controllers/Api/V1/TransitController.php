<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\City;
use App\Services\Transit\PublishedRoutes;
use App\Services\Transit\TransitCities;
use App\Services\Transit\TransitNetwork;
use App\Services\Transit\TransitRules;
use App\Support\Facts;
use Illuminate\Http\Request;

class TransitController extends Controller
{
    public function __construct(
        private readonly TransitNetwork $network,
    ) {}

    public function getCities(TransitCities $cities)
    {
        return Envelope::make($cities->forApi())->header('Cache-Control', 'public, max-age=300');
    }

    /**
     * City ids a public endpoint serves for the given city (see
     * TransitNetwork::cityIds). Unknown ids 404: a cached empty 200 would hide
     * typos and renamed cities.
     *
     * @return array<int, string>
     */
    private function cityIdsFor(string $id): array
    {
        return $this->network->cityIds($id) ?? abort(404, 'City not found.');
    }

    public function getRoutes($id, PublishedRoutes $routes)
    {
        $this->cityIdsFor($id);

        return Envelope::make($routes->forCity($id))->header('Cache-Control', 'public, max-age=300');
    }

    public function getMapData($id)
    {
        $data = $this->network->mapData($id, $this->cityIdsFor($id));

        // Two GeoJSON FeatureCollections, routes and stops, and the stop places, as `data`.
        return Envelope::make($data)->header('Cache-Control', 'public, max-age=600');
    }

    public function getNearbyStops(Request $request)
    {
        $request->validate(TransitRules::nearbyStops());

        $transit = Facts::transit();
        $radius = min((float) ($request->radius ?? $transit['nearby_stops_radius_m']), $transit['nearby_stops_radius_max_m']);

        return Envelope::make($this->network->nearbyStops((float) $request->lat, (float) $request->lng, $radius));
    }

    public function search(Request $request)
    {
        $validated = $request->validate(TransitRules::search());

        // An empty query answers both lists empty (TransitNetwork::search).
        $query = $validated['q'] ?? null;

        $cityId = $validated['city_id'] ?? null;
        $cityIds = is_string($cityId) && $cityId !== '' ? City::mapGroup($cityId) : null;

        return Envelope::make($this->network->search((string) $query, $cityIds));
    }
}
