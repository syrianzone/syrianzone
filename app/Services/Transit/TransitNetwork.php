<?php

namespace App\Services\Transit;

use App\Models\City;
use App\Models\Route;
use App\Models\Stop;
use App\Support\ArabicSearch;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The public transit network reads: a city's map, the stops near a point, and
 * the route and stop search. Geometry is read with ST_AsGeoJSON.
 */
class TransitNetwork
{
    /** Most results one search returns per kind (routes, stops). */
    public const SEARCH_LIMIT = 50;

    public function __construct(
        private readonly TransitCache $cache,
        private readonly TransitPresenter $presenter,
        private readonly StopPlaces $places,
    ) {}

    /**
     * The city ids a public endpoint serves for a city: the Damascus metro
     * pair is one network (routes cross the boundary), everything else is
     * itself. Null for an unknown city.
     *
     * @return array<int, string>|null
     */
    public function cityIds(string $id): ?array
    {
        return City::whereKey($id)->exists() ? City::mapGroup($id) : null;
    }

    /**
     * The published routes and their stops in a city's network, as two GeoJSON
     * FeatureCollections, and the places those stops group into. Cached for ten
     * minutes.
     *
     * @param  array<int, string>  $cityIds
     */
    public function mapData(string $id, array $cityIds): array
    {
        return Cache::flexible($this->cache->mapDataKey($id), [600, 1200], function () use ($cityIds) {
            $routeGeometries = DB::table('route_geometries')
                ->join('routes', 'route_geometries.route_id', '=', 'routes.id')
                ->whereIn('routes.city_id', $cityIds)
                ->where('routes.status', 'published')
                ->select('routes.*', DB::raw('ST_AsGeoJSON(route_geometries.geometry) as geojson'))
                ->get();

            $routeFeatures = $routeGeometries->map(fn ($r) => $this->presenter->routeFeature(
                $r,
                json_decode($r->geojson, true),
            ));

            // A stop only unpublished routes serve is as hidden as they are.
            // One no route serves at all stays, as it always has.
            $stops = DB::table('stops')
                ->whereIn('city_id', $cityIds)
                ->where(fn ($q) => $q
                    ->whereExists(fn ($served) => $served->select(DB::raw(1))
                        ->from('route_stop')
                        ->join('routes', 'route_stop.route_id', '=', 'routes.id')
                        ->whereColumn('route_stop.stop_id', 'stops.id')
                        ->where('routes.status', 'published'))
                    ->orWhereNotExists(fn ($linked) => $linked->select(DB::raw(1))
                        ->from('route_stop')
                        ->whereColumn('route_stop.stop_id', 'stops.id')))
                ->select('id', 'name_ar', DB::raw('ST_AsGeoJSON(geometry) as geojson'))
                ->get();

            // Batch load all route associations — one query instead of one per stop
            $stopIds = $stops->pluck('id');
            $routeMap = DB::table('route_stop')
                ->join('routes', 'route_stop.route_id', '=', 'routes.id')
                ->whereIn('route_stop.stop_id', $stopIds)
                ->where('routes.status', 'published')
                ->select('route_stop.stop_id', 'route_stop.route_id')
                ->get()
                ->groupBy('stop_id')
                ->map(fn ($rows) => $rows->pluck('route_id')->values()->all());

            $stopFeatures = $stops->map(fn ($s) => $this->presenter->stopFeature(
                $s,
                json_decode($s->geojson, true),
                $routeMap->get($s->id, []),
            ));

            return [
                'routes' => [
                    'type' => 'FeatureCollection',
                    'features' => $routeFeatures,
                ],
                'stops' => [
                    'type' => 'FeatureCollection',
                    'features' => $stopFeatures,
                ],
                'places' => $this->places->group($stopFeatures),
            ];
        });
    }

    /**
     * Stops within `$radius` metres of a point, each with its published routes.
     */
    public function nearbyStops(float $lat, float $lng, float $radius): array
    {
        // Build the comparison point through the same GeoJSON path the stops were
        // stored with (ST_GeomFromGeoJSON => SRID 4326, [lng, lat] axis order). Using
        // ST_GeomFromText here would produce SRID 0 and mismatch the column's SRID 4326,
        // causing ST_Distance_Sphere to error out on every request.
        $pointJson = json_encode(['type' => 'Point', 'coordinates' => [$lng, $lat]]);

        // Bounding-box prefilter, so the exact distance check only runs on
        // nearby rows: 1° lat ≈ 111km, lng scaled by cos(lat).
        //
        // The box is a GeoJSON polygon tested with MBRContains, not a pair of
        // ST_X/ST_Y ranges. On a geographic SRS MySQL returns latitude from
        // ST_X and longitude from ST_Y, so the old ranges compared longitude
        // with a latitude band and matched nothing. MBRContains has no axis to
        // get wrong and is what the spatial index on stops.geometry serves.
        $latDelta = $radius / 111000;
        $lngDelta = $radius / max(111000 * cos(deg2rad($lat)), 20000);
        $minLat = $lat - $latDelta;
        $maxLat = $lat + $latDelta;
        $minLng = $lng - $lngDelta;
        $maxLng = $lng + $lngDelta;
        $boxJson = json_encode(['type' => 'Polygon', 'coordinates' => [[
            [$minLng, $minLat], [$maxLng, $minLat], [$maxLng, $maxLat], [$minLng, $maxLat], [$minLng, $minLat],
        ]]]);

        $stops = DB::table('stops')
            ->select('id', 'name_ar', 'city_id', DB::raw('ST_AsGeoJSON(geometry) as geojson'))
            ->whereRaw('MBRContains(ST_GeomFromGeoJSON(?), geometry)', [$boxJson])
            ->whereRaw('ST_Distance_Sphere(geometry, ST_GeomFromGeoJSON(?)) <= ?', [$pointJson, $radius])
            ->get();

        // Batch load routes for all nearby stops — one query instead of one per stop
        $stopIds = $stops->pluck('id');
        $routesByStop = DB::table('route_stop')
            ->join('routes', 'route_stop.route_id', '=', 'routes.id')
            ->whereIn('route_stop.stop_id', $stopIds)
            ->where('routes.status', 'published')
            ->select('route_stop.stop_id', 'routes.id', 'routes.name_ar')
            ->get()
            ->groupBy('stop_id');

        return $stops->map(function ($s) use ($routesByStop) {
            return [
                'id' => $s->id,
                'nameAr' => $s->name_ar,
                'cityId' => $s->city_id,
                'coordinates' => json_decode($s->geojson, true)['coordinates'],
                'routes' => $routesByStop->get($s->id, collect())->map(fn ($r) => [
                    'id' => $r->id,
                    'name_ar' => $r->name_ar,
                ])->values(),
            ];
        })->values()->all();
    }

    /**
     * Published routes and served stops matching a query, optionally in one
     * city's network.
     *
     * An empty query matches nothing. A stop's `coordinates` are its GeoJSON
     * position, `[longitude, latitude]`.
     *
     * @param  array<int, string>|null  $cityIds
     * @return array{
     *     routes: list<array{type: 'route', id: string, nameAr: string, nameEn: string|null, cityId: string}>,
     *     stops: list<array{type: 'stop', id: string, nameAr: string, cityId: string, coordinates: list<float>|null}>
     * }
     */
    public function search(string $query, ?array $cityIds): array
    {
        if (trim($query) === '') {
            return ['routes' => [], 'stops' => []];
        }

        // Plain indexed-table queries with a cap. This used to go through
        // Scout, whose default `collection` engine loads every route and every
        // stop (geometry included) into PHP and filters there, on each
        // keystroke, with no limit on what comes back. The columns matched are
        // the same ones the models expose to Scout, except that the Arabic
        // name is compared folded to folded (`*_fold`); ids, city ids and
        // English names keep the raw pattern.
        $raw = $query;
        $like = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $raw).'%';
        $folded = ArabicSearch::fold($raw);
        $foldLike = '%'.str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $folded === '' ? $raw : $folded).'%';

        // Public search sees what the public map sees: published routes, and
        // stops served by at least one. Hidden and withdrawn routes stay out.
        $routes = Route::query()
            ->where('status', 'published')
            ->where(function ($q) use ($like, $foldLike) {
                $q->where('id', 'like', $like)
                    ->orWhere('name_ar_fold', 'like', $foldLike)
                    ->orWhere('name_en', 'like', $like)
                    ->orWhere('city_id', 'like', $like);
            })
            ->when($cityIds, fn ($q) => $q->whereIn('city_id', $cityIds))
            ->orderBy('name_ar')
            ->limit(self::SEARCH_LIMIT)
            ->get(['id', 'name_ar', 'name_en', 'city_id'])
            ->map(function ($route) {
                return [
                    'type' => 'route',
                    'id' => $route->id,
                    'nameAr' => $route->name_ar,
                    'nameEn' => $route->name_en,
                    'cityId' => $route->city_id,
                ];
            });

        $stopResults = Stop::query()
            ->whereExists(function ($q) {
                $q->select(DB::raw(1))
                    ->from('route_stop')
                    ->join('routes', 'route_stop.route_id', '=', 'routes.id')
                    ->whereColumn('route_stop.stop_id', 'stops.id')
                    ->where('routes.status', 'published');
            })
            ->where(function ($q) use ($like, $foldLike) {
                $q->where('id', 'like', $like)
                    ->orWhere('name_ar_fold', 'like', $foldLike)
                    ->orWhere('city_id', 'like', $like);
            })
            ->when($cityIds, fn ($q) => $q->whereIn('city_id', $cityIds))
            ->orderBy('name_ar')
            ->limit(self::SEARCH_LIMIT)
            ->get(['id', 'name_ar', 'city_id']);

        // Batch geometry lookups — one query for all matching stops
        $geoMap = DB::table('stops')
            ->whereIn('id', $stopResults->pluck('id'))
            ->select('id', DB::raw('ST_AsGeoJSON(geometry) as geojson'))
            ->get()
            ->keyBy('id');

        $stops = $stopResults->map(function ($stop) use ($geoMap) {
            $geo = $geoMap->get($stop->id);
            $coordinates = $geo ? json_decode($geo->geojson, true)['coordinates'] : null;

            return [
                'type' => 'stop',
                'id' => $stop->id,
                'nameAr' => $stop->name_ar,
                'cityId' => $stop->city_id,
                'coordinates' => $coordinates,
            ];
        });

        return ['routes' => $routes->values()->all(), 'stops' => $stops->values()->all()];
    }
}
