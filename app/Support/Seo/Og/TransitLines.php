<?php

namespace App\Support\Seo\Og;

use App\Models\Route;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The published lines of a city, as the share cards draw them: each route's
 * colour and its path as [lat, lon] pairs, thinned to what a 300px drawing
 * can show.
 *
 * A card's address is a hash of its model, so the model is built on every
 * page view of a city or route; the geometry is cached for a few minutes so
 * that costs one query per city, not one per view.
 */
final class TransitLines
{
    /** Points kept per line: plenty for a 300px drawing, and keeps the model small. */
    private const MAX_POINTS = 48;

    private const TTL = 600;

    /**
     * @param  list<string>  $palette  the colours the map draws routes in, by colour index
     * @return list<array{id: string, colour: string, points: list<array{0: float, 1: float}>}>
     */
    public static function forCity(string $cityId, array $palette): array
    {
        if (! self::spatial()) {
            return [];
        }

        $rows = Cache::remember('og:transit-lines:'.$cityId, self::TTL, fn () => DB::table('routes')
            ->join('route_geometries', 'route_geometries.route_id', '=', 'routes.id')
            ->where('routes.city_id', $cityId)
            ->where('routes.status', 'published')
            ->orderBy('routes.id')
            ->selectRaw('routes.id, routes.color_index, ST_AsGeoJSON(route_geometries.geometry) as geojson')
            ->get()
            ->map(fn ($row) => ['id' => (string) $row->id, 'colour_index' => (int) $row->color_index, 'points' => self::points($row->geojson)])
            ->filter(fn ($line) => count($line['points']) >= 2)
            ->values()
            ->all());

        return array_map(fn (array $line) => [
            'id' => $line['id'],
            'colour' => $palette[abs($line['colour_index']) % max(1, count($palette))] ?? '#3443A3',
            'points' => $line['points'],
        ], $rows);
    }

    /**
     * A route's stops in travel order, as [lat, lon] pairs.
     *
     * @return list<array{0: float, 1: float}>
     */
    public static function stops(Route $route): array
    {
        if (! self::spatial()) {
            return [];
        }

        return Cache::remember('og:transit-stops:'.$route->id, self::TTL, fn () => $route->stopPoints()
            ->map(function ($stop) {
                $point = json_decode((string) $stop->geojson, true);
                $coordinates = $point['coordinates'] ?? null;

                return is_array($coordinates) && count($coordinates) >= 2
                    ? [round((float) $coordinates[1], 5), round((float) $coordinates[0], 5)]
                    : null;
            })
            ->filter()
            ->values()
            ->all());
    }

    /** Length of a path in kilometres (haversine). */
    public static function kilometres(array $points): float
    {
        $total = 0.0;
        for ($i = 1, $n = count($points); $i < $n; $i++) {
            [$lat1, $lon1] = $points[$i - 1];
            [$lat2, $lon2] = $points[$i];
            $dLat = deg2rad($lat2 - $lat1);
            $dLon = deg2rad($lon2 - $lon1);
            $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLon / 2) ** 2;
            $total += 6371 * 2 * atan2(sqrt($a), sqrt(1 - $a));
        }

        return $total;
    }

    /**
     * Geometry is read with MySQL's spatial functions. Without them (the
     * SQLite test database) a card draws its section icon instead.
     */
    private static function spatial(): bool
    {
        return DB::connection()->getDriverName() !== 'sqlite';
    }

    /** @return list<array{0: float, 1: float}> */
    private static function points(?string $geojson): array
    {
        $geometry = json_decode((string) $geojson, true);
        $coordinates = match ($geometry['type'] ?? null) {
            'LineString' => $geometry['coordinates'],
            'MultiLineString' => array_merge(...$geometry['coordinates']),
            default => [],
        };

        $points = [];
        foreach ($coordinates as $pair) {
            if (is_array($pair) && count($pair) >= 2) {
                $points[] = [round((float) $pair[1], 5), round((float) $pair[0], 5)];
            }
        }

        $count = count($points);
        if ($count <= self::MAX_POINTS) {
            return $points;
        }

        // Evenly spaced, always keeping both ends.
        $kept = [];
        for ($i = 0; $i < self::MAX_POINTS; $i++) {
            $kept[] = $points[(int) round($i * ($count - 1) / (self::MAX_POINTS - 1))];
        }

        return $kept;
    }
}
