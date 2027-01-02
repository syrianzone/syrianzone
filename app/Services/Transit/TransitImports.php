<?php

namespace App\Services\Transit;

use App\Exceptions\ActionNotAllowed;
use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\TransitRouteLog;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Writing imported routes (Google My Maps, KML/KMZ/GeoJSON): as a pending
 * draft for the normal review, or published directly for trusted bulk work.
 * Parsing the source is TransitKmlImportService.
 */
class TransitImports
{
    public function __construct(
        private readonly TransitCache $cache,
        private readonly TransitPolicy $policy,
    ) {}

    /**
     * A pending draft for an imported route, as stored, authored by the actor.
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createDraft(Actor $actor, array $attributes): RouteDraft
    {
        $this->policy->authorizeIn($actor, TransitPolicy::EDIT_ROUTES, $attributes['city_id'] ?? null);

        return RouteDraft::create([...$attributes, 'user_id' => $actor->id(), 'status' => 'pending'])->fresh();
    }

    /**
     * Publishes an imported route at once: the route, its line, its stops in
     * order and an audit log entry, in one transaction, then clears the city's
     * cached network. Mirrors the new-route branch of a draft approval so the
     * geometry, stops and pivot rows are written the same way. Rolls back and
     * rethrows on any failure.
     *
     * Publishing without a review is an approval, so it needs the approve
     * capability in that governorate on top of the one importing needs.
     *
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $geojson
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function publishDirect(Actor $actor, array $validated, array $geojson): Route
    {
        $this->policy->authorizeIn($actor, TransitPolicy::EDIT_ROUTES, $validated['city_id']);
        $this->policy->authorizeIn($actor, TransitPolicy::APPROVE, $validated['city_id']);
        $userId = $actor->id();

        $cityName = DB::table('cities')->where('id', $validated['city_id'])->value('name_en')
            ?? DB::table('cities')->where('id', $validated['city_id'])->value('name_ar')
            ?? 'transit';

        DB::beginTransaction();
        try {
            $routeId = 'route-'.Str::slug($cityName).'-'.Str::uuid();

            $route = Route::create([
                'id' => $routeId,
                'city_id' => $validated['city_id'],
                'name_ar' => trim($validated['name_ar']),
                'name_en' => ! empty($validated['name_en']) ? trim($validated['name_en']) : null,
                'color_index' => (int) ($validated['color_index'] ?? 0),
                'price_old' => null,
                'price_new' => $validated['price'] ?? null,
                'status' => 'published',
                'user_id' => $userId,
            ]);

            $routeLine = null;
            $stops = [];
            foreach ($geojson['features'] ?? [] as $feature) {
                $type = $feature['geometry']['type'] ?? null;
                if ($type === 'LineString' || $type === 'MultiLineString') {
                    $len = $type === 'LineString'
                        ? count($feature['geometry']['coordinates'] ?? [])
                        : array_sum(array_map(fn ($r) => is_array($r) ? count($r) : 0, $feature['geometry']['coordinates'] ?? []));
                    $prevLen = $routeLine === null ? -1 : ($routeLine['_len'] ?? 0);
                    if ($len > $prevLen) {
                        $routeLine = $feature['geometry'];
                        $routeLine['_len'] = $len;
                    }
                } elseif ($type === 'Point') {
                    $stops[] = $feature;
                }
            }
            if (is_array($routeLine)) {
                unset($routeLine['_len']);
            }

            if ($routeLine) {
                DB::statement(
                    'INSERT INTO route_geometries (route_id, geometry, created_at, updated_at) VALUES (?, ST_GeomFromGeoJSON(?), ?, ?)',
                    [$routeId, json_encode($routeLine), now(), now()]
                );
            }

            $order = 1;
            foreach ($stops as $stopFeature) {
                $stopPoint = $stopFeature['geometry'];
                $nameAr = trim($stopFeature['properties']['nameAr'] ?? $stopFeature['properties']['name'] ?? '') ?: ('محطة '.$order);
                $stopId = 'stop-'.Str::slug($cityName).'-'.Str::uuid();

                DB::statement(
                    'INSERT INTO stops (id, city_id, name_ar, name_ar_fold, geometry, created_at, updated_at) VALUES (?, ?, ?, ?, ST_GeomFromGeoJSON(?), ?, ?)',
                    [$stopId, $validated['city_id'], $nameAr, ArabicSearch::fold($nameAr), json_encode($stopPoint), now(), now()]
                );

                DB::table('route_stop')->insert([
                    'route_id' => $routeId,
                    'stop_id' => $stopId,
                    'order' => $order++,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            TransitRouteLog::create([
                'route_id' => $route->id,
                'action' => 'imported',
                'description' => "استيراد الخط '{$route->name_ar}' من Google My Maps".(! empty($validated['source_mid']) ? " (mid: {$validated['source_mid']})" : ''),
                'user_id' => $userId,
            ]);

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            throw $e;
        }

        $this->cache->forgetCity($validated['city_id']);

        return $route;
    }

    /**
     * Attach each candidate's suggested city (or the admin's override) and hide
     * candidates that fall outside a scoped staff member's allowed cities.
     * Candidates without a suggestion stay visible for manual review.
     *
     * @param  list<array{name_ar: string, name_en: string|null, price: int|null, notes: string|null, geojson: array{type: 'FeatureCollection', features: list<array{type: 'Feature', properties: array{nameAr?: string}, geometry: array{type: 'LineString', coordinates: list<array{0: float, 1: float}>}|array{type: 'Point', coordinates: array{0: float, 1: float}}}>}, vertex_count: int, stop_count: int, bounds: array{0: float, 1: float, 2: float, 3: float}|null, warnings: list<string>, source: array{doc_name: string, doc_description: string|null}}>  $candidates
     * @param  list<string>|null  $allowedCities
     * @return array{candidates: list<array{name_ar: string, name_en: string|null, price: int|null, notes: string|null, geojson: array{type: 'FeatureCollection', features: list<array{type: 'Feature', properties: array{nameAr?: string}, geometry: array{type: 'LineString', coordinates: list<array{0: float, 1: float}>}|array{type: 'Point', coordinates: array{0: float, 1: float}}}>}, vertex_count: int, stop_count: int, bounds: array{0: float, 1: float, 2: float, 3: float}|null, warnings: list<string>, source: array{doc_name: string, doc_description: string|null}, suggested_city_id: string|null}>, scope_filtered: int}
     */
    public function preparePreviewCandidates(array $candidates, ?string $overrideCityId, ?array $allowedCities): array
    {
        $enriched = [];
        foreach ($candidates as $candidate) {
            $candidate['suggested_city_id'] = $overrideCityId ?? $this->suggestCity($candidate['bounds']);
            $enriched[] = $candidate;
        }

        $scopeFiltered = 0;
        if ($allowedCities !== null) {
            $before = count($enriched);
            $enriched = array_values(array_filter(
                $enriched,
                fn (array $c): bool => $c['suggested_city_id'] === null
                    || in_array($c['suggested_city_id'], $allowedCities, true)
            ));
            $scopeFiltered = $before - count($enriched);
        }

        return [
            'candidates' => $enriched,
            'scope_filtered' => $scopeFiltered,
        ];
    }

    /**
     * The city whose bounds contain a candidate's centroid. Returns
     * null when nothing contains it (admin picks manually).
     */
    public function suggestCity(?array $bounds): ?string
    {
        if (! is_array($bounds) || count($bounds) < 4) {
            return null;
        }
        [$minLng, $minLat, $maxLng, $maxLat] = $bounds;
        $centLng = ($minLng + $maxLng) / 2;
        $centLat = ($minLat + $maxLat) / 2;

        try {
            $cities = DB::table('cities')->select('id', DB::raw('ST_AsGeoJSON(bounds) as geojson'))->get();
        } catch (\Throwable) {
            // sqlite (tests) has no spatial functions: the bounds column
            // itself holds the raw GeoJSON inserted by the seeder/test.
            try {
                $cities = DB::table('cities')->select('id', 'bounds as geojson')->get();
            } catch (\Throwable) {
                return null;
            }
        }

        foreach ($cities as $city) {
            $geo = json_decode($city->geojson ?? '', true);
            $ring = $geo['coordinates'][0] ?? null;
            if (! is_array($ring) || $ring === []) {
                continue;
            }
            $lngs = array_map(fn ($c) => (float) $c[0], $ring);
            $lats = array_map(fn ($c) => (float) $c[1], $ring);
            if ($centLng >= min($lngs) && $centLng <= max($lngs) && $centLat >= min($lats) && $centLat <= max($lats)) {
                return $city->id;
            }
        }

        return null;
    }
}
