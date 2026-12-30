<?php

use App\Services\Transit\StopPlaces;

/** A stop `$east` metres east of a fixed point in Damascus. */
function placeStop(string $id, string $name, float $east, array $routes): array
{
    $lng = 36.3 + rad2deg($east / (6371000 * cos(deg2rad(33.5))));

    return [
        'type' => 'Feature',
        'geometry' => ['type' => 'Point', 'coordinates' => [$lng, 33.5]],
        'properties' => ['id' => $id, 'nameAr' => $name, 'routeIds' => $routes],
    ];
}

test('stops of two lines at one corner become one place served by both', function () {
    $places = (new StopPlaces)->group([
        placeStop('stop-b', 'محطة شورى', 20, ['line-2']),
        placeStop('stop-a', 'محطة شورى', 0, ['line-1']),
        placeStop('stop-c', 'كراج العباسيين', 500, ['line-1']),
    ]);

    expect($places)->toHaveCount(2)
        ->and($places[0]['id'])->toBe('stop-a')
        ->and($places[0]['nameAr'])->toBe('محطة شورى')
        ->and($places[0]['stopIds'])->toBe(['stop-a', 'stop-b'])
        ->and($places[0]['routeIds'])->toBe(['line-1', 'line-2'])
        ->and($places[1]['routeIds'])->toBe(['line-1']);
});

test('a row of close stops does not chain into one long place', function () {
    $stops = array_map(fn (int $i) => placeStop("stop-{$i}", "موقف {$i}", $i * 50, ["line-{$i}"]), range(0, 7));

    $places = (new StopPlaces)->group($stops);

    expect(count($places))->toBeGreaterThan(2)
        ->and(max(array_map(fn (array $p) => count($p['stopIds']), $places)))->toBeLessThanOrEqual(3)
        ->and(array_sum(array_map(fn (array $p) => count($p['stopIds']), $places)))->toBe(8);
});

test('the grouping does not depend on the order the stops arrive in', function () {
    $stops = [
        placeStop('stop-1', 'أ', 0, ['x']),
        placeStop('stop-2', 'ب', 40, ['y']),
        placeStop('stop-3', 'ب', 80, ['z']),
        placeStop('stop-4', 'ج', 400, ['x']),
    ];

    expect((new StopPlaces)->group(array_reverse($stops)))->toBe((new StopPlaces)->group($stops));
});

test('a place takes the name most of its stops carry, and no stops make no places', function () {
    $places = (new StopPlaces)->group([
        placeStop('stop-1', 'الجسر الأبيض عند الإشارة', 0, ['x']),
        placeStop('stop-2', 'الجسر الأبيض', 10, ['y']),
        placeStop('stop-3', 'الجسر الأبيض', 20, ['z']),
    ]);

    expect($places[0]['nameAr'])->toBe('الجسر الأبيض')
        ->and((new StopPlaces)->group([]))->toBe([]);
});
