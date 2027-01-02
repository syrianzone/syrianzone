<?php

namespace App\Services\Transit;

/**
 * Groups stop features into the places a rider would call one stop.
 *
 * Every route is drawn with its own stops, so two lines that call at the same
 * corner hold two stop rows a few metres apart and nothing says they meet.
 * This is what lets the map mark a transfer. It is derived when the map
 * payload is built and never written back: the stop rows stay as contributed.
 */
class StopPlaces
{
    /** Two stops this close, in metres, may be one place. */
    public const LINK_METERS = 60.0;

    /**
     * No two stops of a place are further apart than this, in metres. Without
     * it a row of stops 50 m apart would chain into one place a street long.
     */
    public const SPAN_METERS = 100.0;

    private const EARTH_RADIUS_METERS = 6371000.0;

    /**
     * @param  iterable<array{geometry: array{coordinates: list<float>}, properties: array{id: string, nameAr: string, routeIds?: list<string>}}>  $stops
     * @return list<array{id: string, nameAr: string, coordinates: list<float>, stopIds: list<string>, routeIds: list<string>}>
     */
    public function group(iterable $stops): array
    {
        $stops = collect($stops)->sortBy(fn (array $s) => $s['properties']['id'], SORT_STRING)->values()->all();

        $pairs = $this->closePairs($stops);

        $groupOf = array_keys($stops);
        $members = array_map(fn (int $i) => [$i], $groupOf);

        foreach ($pairs as [$a, $b]) {
            $into = $groupOf[$a];
            $from = $groupOf[$b];
            if ($into === $from || ! $this->fits($stops, $members[$into], $members[$from])) {
                continue;
            }
            foreach ($members[$from] as $index) {
                $groupOf[$index] = $into;
                $members[$into][] = $index;
            }
            unset($members[$from]);
        }

        return array_values(array_map(
            fn (array $indexes) => $this->place(array_map(fn (int $i) => $stops[$i], $indexes)),
            $members,
        ));
    }

    /**
     * Index pairs within the link distance, nearest first.
     *
     * @param  list<array<string, mixed>>  $stops
     * @return list<array{0: int, 1: int, 2: float}>
     */
    private function closePairs(array $stops): array
    {
        // Compared in latitude order, so a stop only meets its near neighbours.
        $order = array_keys($stops);
        usort($order, fn (int $a, int $b) => $this->position($stops[$a])[1] <=> $this->position($stops[$b])[1]);
        $latitudeSpan = rad2deg(self::LINK_METERS / self::EARTH_RADIUS_METERS);

        $pairs = [];
        $count = count($order);
        for ($i = 0; $i < $count; $i++) {
            for ($j = $i + 1; $j < $count; $j++) {
                $a = $order[$i];
                $b = $order[$j];
                if ($this->position($stops[$b])[1] - $this->position($stops[$a])[1] > $latitudeSpan) {
                    break;
                }
                $distance = $this->distance($stops[$a], $stops[$b]);
                if ($distance <= self::LINK_METERS) {
                    $pairs[] = [min($a, $b), max($a, $b), $distance];
                }
            }
        }
        usort($pairs, fn (array $x, array $y) => [$x[2], $x[0], $x[1]] <=> [$y[2], $y[0], $y[1]]);

        return $pairs;
    }

    /**
     * @param  list<array<string, mixed>>  $stops
     * @param  list<int>  $a
     * @param  list<int>  $b
     */
    private function fits(array $stops, array $a, array $b): bool
    {
        foreach ($a as $i) {
            foreach ($b as $j) {
                if ($this->distance($stops[$i], $stops[$j]) > self::SPAN_METERS) {
                    return false;
                }
            }
        }

        return true;
    }

    /**
     * @param  list<array<string, mixed>>  $stops
     * @return array{id: string, nameAr: string, coordinates: list<float>, stopIds: list<string>, routeIds: list<string>}
     */
    private function place(array $stops): array
    {
        $ids = array_map(fn (array $s) => (string) $s['properties']['id'], $stops);
        sort($ids, SORT_STRING);

        $count = count($stops);
        $routeIds = array_values(array_unique(array_merge(
            ...array_map(fn (array $s) => array_values($s['properties']['routeIds'] ?? []), $stops),
        )));
        sort($routeIds, SORT_STRING);

        return [
            // The first stop's id, so a shared link survives a new neighbour.
            'id' => $ids[0],
            'nameAr' => $this->name($stops),
            'coordinates' => [
                round(array_sum(array_map(fn (array $s) => $this->position($s)[0], $stops)) / $count, 6),
                round(array_sum(array_map(fn (array $s) => $this->position($s)[1], $stops)) / $count, 6),
            ],
            'stopIds' => $ids,
            'routeIds' => $routeIds,
        ];
    }

    /**
     * The name most of the stops carry; between equals, the shortest.
     *
     * @param  list<array<string, mixed>>  $stops
     */
    private function name(array $stops): string
    {
        $names = array_filter(array_map(fn (array $s) => trim((string) $s['properties']['nameAr']), $stops), fn (string $n) => $n !== '');
        if ($names === []) {
            return '';
        }
        $counts = array_count_values($names);
        $candidates = array_map('strval', array_keys($counts));
        usort($candidates, fn (string $a, string $b) => [$counts[$b], mb_strlen($a), $a] <=> [$counts[$a], mb_strlen($b), $b]);

        return $candidates[0];
    }

    /**
     * @param  array<string, mixed>  $stop
     * @return array{0: float, 1: float}
     */
    private function position(array $stop): array
    {
        return [(float) $stop['geometry']['coordinates'][0], (float) $stop['geometry']['coordinates'][1]];
    }

    /**
     * Metres between two stops. Flat-earth, which is exact enough at this range.
     *
     * @param  array<string, mixed>  $a
     * @param  array<string, mixed>  $b
     */
    private function distance(array $a, array $b): float
    {
        [$lngA, $latA] = $this->position($a);
        [$lngB, $latB] = $this->position($b);
        $x = deg2rad($lngB - $lngA) * cos(deg2rad(($latA + $latB) / 2));
        $y = deg2rad($latB - $latA);

        return self::EARTH_RADIUS_METERS * hypot($x, $y);
    }
}
