<?php

namespace App\Services\Alerts;

/**
 * Converts OASIS CAP 1.2 geographic shapes (<polygon> and <circle>) into
 * valid RFC 7946 GeoJSON polygons, bounding boxes, and centroids.
 *
 * CAP 1.2 expresses coordinates as `lat,lon`; GeoJSON requires `[lon, lat]`.
 */
final class CapGeometry
{
    private const EARTH_RADIUS_KM = 6371.0088;

    private const CIRCLE_SEGMENTS = 32;

    /** Minimum visual radius (km) when a CAP circle specifies 0 km (point blast/hazard). */
    private const MIN_CIRCLE_RADIUS_KM = 0.5;

    /**
     * Parse a CAP `<polygon>` string (`lat,lon lat,lon ...`) into a closed
     * GeoJSON linear ring (`list<array{0: float, 1: float}>`), or null if invalid.
     *
     * @return list<array{0: float, 1: float}>|null
     */
    public static function parsePolygon(string $raw): ?array
    {
        $tokens = preg_split('/\s+/', trim($raw)) ?: [];
        $ring = [];

        foreach ($tokens as $token) {
            if ($token === '' || ! str_contains($token, ',')) {
                return null;
            }
            $parts = explode(',', $token, 2);
            if (! is_numeric($parts[0]) || ! is_numeric($parts[1])) {
                return null;
            }
            $lat = (float) $parts[0];
            $lng = (float) $parts[1];
            if ($lat < -90.0 || $lat > 90.0 || $lng < -180.0 || $lng > 180.0) {
                return null;
            }

            $point = [round($lng, 6), round($lat, 6)];
            $last = $ring === [] ? null : $ring[count($ring) - 1];
            if ($last !== null && $last[0] === $point[0] && $last[1] === $point[1]) {
                continue;
            }
            $ring[] = $point;
        }

        if (count(array_unique($ring, SORT_REGULAR)) < 3) {
            return null;
        }

        $first = $ring[0];
        $last = $ring[count($ring) - 1];
        if ($first[0] !== $last[0] || $first[1] !== $last[1]) {
            $ring[] = $first;
        }

        // At least 4 positions (3 distinct vertices + closing vertex)
        return count($ring) >= 4 ? $ring : null;
    }

    /**
     * Parse a CAP `<circle>` string (`lat,lon radius_km`) into center metadata
     * and an approximate closed GeoJSON polygon ring.
     *
     * @return array{lat: float, lng: float, radius_km: float, ring: list<array{0: float, 1: float}>}|null
     */
    public static function parseCircle(string $raw): ?array
    {
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return null;
        }

        $parts = preg_split('/\s+/', $trimmed);
        if (! is_array($parts) || count($parts) < 2) {
            return null;
        }

        $coords = explode(',', $parts[0], 2);
        if (count($coords) !== 2 || ! is_numeric($coords[0]) || ! is_numeric($coords[1]) || ! is_numeric($parts[1])) {
            return null;
        }

        $lat = (float) $coords[0];
        $lng = (float) $coords[1];
        $radiusKm = (float) $parts[1];

        if ($lat < -90.0 || $lat > 90.0 || $lng < -180.0 || $lng > 180.0
            || ! is_finite($radiusKm) || $radiusKm < 0.0) {
            return null;
        }

        $renderRadiusKm = $radiusKm > 0.0 ? $radiusKm : self::MIN_CIRCLE_RADIUS_KM;
        $ring = self::circleToRing($lat, $lng, $renderRadiusKm);

        return [
            'lat' => round($lat, 6),
            'lng' => round($lng, 6),
            'radius_km' => round($radiusKm, 3),
            'ring' => $ring,
        ];
    }

    /**
     * Build a GeoJSON FeatureCollection plus bounding box and centroid from parsed CAP areas.
     *
     * @param  list<array{desc: string, polygons: list<list<array{0: float, 1: float}>>, circles: list<array{lat: float, lng: float, radius_km: float, ring: list<array{0: float, 1: float}>}>, geocodes: list<array{name: string, value: string}>, properties?: array<string, mixed>}>  $areas
     * @param  array<string, mixed>  $baseProperties
     * @return array{geojson: array{type: string, features: list<array<string, mixed>>}, bbox: array{0: float, 1: float, 2: float, 3: float}|null, centroid_lat: float|null, centroid_lng: float|null}
     */
    public static function buildFeatureCollection(array $areas, array $baseProperties = []): array
    {
        $features = [];
        $west = INF;
        $south = INF;
        $east = -INF;
        $north = -INF;
        $sumLat = 0.0;
        $sumLng = 0.0;
        $pointCount = 0;

        foreach ($areas as $areaIndex => $area) {
            $areaDesc = $area['desc'];

            foreach ($area['polygons'] as $polyIndex => $ring) {
                $features[] = [
                    'type' => 'Feature',
                    'geometry' => [
                        'type' => 'Polygon',
                        'coordinates' => [$ring],
                    ],
                    'properties' => array_merge($baseProperties, $area['properties'] ?? [], [
                        'area_desc' => $areaDesc,
                        'shape_type' => 'polygon',
                        'area_index' => $areaIndex,
                        'shape_index' => $polyIndex,
                    ]),
                ];

                self::accumulateBounds($ring, $west, $south, $east, $north, $sumLat, $sumLng, $pointCount);
            }

            foreach ($area['circles'] as $circleIndex => $circle) {
                $ring = $circle['ring'];
                $features[] = [
                    'type' => 'Feature',
                    'geometry' => [
                        'type' => 'Polygon',
                        'coordinates' => [$ring],
                    ],
                    'properties' => array_merge($baseProperties, $area['properties'] ?? [], [
                        'area_desc' => $areaDesc,
                        'shape_type' => 'circle',
                        'radius_km' => $circle['radius_km'],
                        'area_index' => $areaIndex,
                        'shape_index' => $circleIndex,
                    ]),
                ];

                self::accumulateBounds($ring, $west, $south, $east, $north, $sumLat, $sumLng, $pointCount);
            }
        }

        $bbox = is_finite($west) && is_finite($south) && is_finite($east) && is_finite($north)
            ? [round($west, 6), round($south, 6), round($east, 6), round($north, 6)]
            : null;

        $centroidLat = $pointCount > 0 ? round($sumLat / $pointCount, 6) : null;
        $centroidLng = $pointCount > 0 ? round($sumLng / $pointCount, 6) : null;

        return [
            'geojson' => [
                'type' => 'FeatureCollection',
                'features' => $features,
            ],
            'bbox' => $bbox,
            'centroid_lat' => $centroidLat,
            'centroid_lng' => $centroidLng,
        ];
    }

    /**
     * @param  list<array{0: float, 1: float}>  $ring
     */
    private static function accumulateBounds(
        array $ring,
        float &$west,
        float &$south,
        float &$east,
        float &$north,
        float &$sumLat,
        float &$sumLng,
        int &$pointCount,
    ): void {
        // Skip closing vertex in centroid average
        $limit = count($ring) > 1 ? count($ring) - 1 : count($ring);
        for ($i = 0; $i < $limit; $i++) {
            [$lng, $lat] = $ring[$i];
            if ($lng < $west) {
                $west = $lng;
            }
            if ($lng > $east) {
                $east = $lng;
            }
            if ($lat < $south) {
                $south = $lat;
            }
            if ($lat > $north) {
                $north = $lat;
            }
            $sumLng += $lng;
            $sumLat += $lat;
            $pointCount++;
        }
    }

    /**
     * Approximate a geodesic circle on Earth as a closed GeoJSON ring.
     *
     * @return list<array{0: float, 1: float}>
     */
    private static function circleToRing(float $latDeg, float $lngDeg, float $radiusKm): array
    {
        $latRad = deg2rad($latDeg);
        $lngRad = deg2rad($lngDeg);
        $angularDist = $radiusKm / self::EARTH_RADIUS_KM;

        $ring = [];
        for ($i = 0; $i < self::CIRCLE_SEGMENTS; $i++) {
            $bearing = (2.0 * M_PI * $i) / self::CIRCLE_SEGMENTS;
            $pLat = asin(
                sin($latRad) * cos($angularDist)
                + cos($latRad) * sin($angularDist) * cos($bearing)
            );
            $pLng = $lngRad + atan2(
                sin($bearing) * sin($angularDist) * cos($latRad),
                cos($angularDist) - sin($latRad) * sin($pLat)
            );
            $ring[] = [round(rad2deg($pLng), 6), round(rad2deg($pLat), 6)];
        }
        $ring[] = $ring[0];

        return $ring;
    }
}
