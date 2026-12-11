<?php

use App\Exceptions\UpstreamUnavailable;
use App\Services\Atlas\AtlasLive;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Weather\AirQualityService;
use App\Services\Weather\WeatherService;
use App\Support\Facts;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| AtlasLive: weather and air quality, batched, cached, never invented
|--------------------------------------------------------------------------
|
| Open-Meteo is faked with answers shaped like a live call (checked on
| 2026-12-10): one object per point, in the order asked, or a bare object
| for a single point.
|
*/

const FORECAST_HOST = 'api.open-meteo.com/*';

const AIR_HOST = 'air-quality-api.open-meteo.com/*';

/** One point's forecast answer. */
function forecastAnswer(float $temperature = 5.1, array $current = []): array
{
    return [
        'utc_offset_seconds' => 10800,
        'timezone' => 'Asia/Damascus',
        'current' => $current + [
            'time' => '2026-12-10T22:45', 'temperature_2m' => $temperature, 'apparent_temperature' => 2.6,
            'relative_humidity_2m' => 92, 'weather_code' => 1, 'wind_speed_10m' => 7.4, 'wind_direction_10m' => 256, 'is_day' => 0,
        ],
        'daily' => [
            'time' => ['2026-12-10', '2026-12-11'],
            'temperature_2m_max' => [13.2, 13.4], 'temperature_2m_min' => [0.8, 2.5],
            'precipitation_sum' => [0.0, 1.2], 'weather_code' => [45, 3],
        ],
    ];
}

/** One point's air-quality answer. */
function airAnswer(?int $aqi = 33, array $current = []): array
{
    return [
        'utc_offset_seconds' => 10800,
        'current' => $current + ['time' => '2026-12-10T22:00', 'us_aqi' => $aqi, 'pm2_5' => 6.5, 'pm10' => 7.5, 'dust' => 0.0],
    ];
}

/** Fakes both APIs with an answer per governorate capital. */
function fakeOpenMeteo(?callable $forecast = null, ?callable $air = null): void
{
    $count = count(Facts::governorates());
    Http::fake([
        AIR_HOST => $air ?? fn () => Http::response(array_fill(0, $count, airAnswer())),
        FORECAST_HOST => $forecast ?? fn () => Http::response(array_fill(0, $count, forecastAnswer())),
    ]);
}

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
});

it('reads the 14 capitals in one call to each API', function () {
    fakeOpenMeteo();

    $live = app(AtlasLive::class)->environment();

    expect($live['units'])->toHaveCount(14)
        ->and(array_key_first($live['units']))->toBe('gov:damascus')
        ->and($live['stale'])->toBeFalse()
        ->and($live['observed_at'])->toBe('2026-12-10T19:45Z');

    expect($live['units']['gov:aleppo']['weather'])->toBe([
        'observed_at' => '2026-12-10T19:45Z',
        'temperature_c' => 5.1,
        'apparent_temperature_c' => 2.6,
        'humidity_pct' => 92,
        'wind_kmh' => 7.4,
        'wind_direction_deg' => 256,
        'weather_code' => 1,
        'is_day' => false,
        'tomorrow' => ['max_c' => 13.4, 'min_c' => 2.5, 'precipitation_mm' => 1.2, 'weather_code' => 3],
    ]);
    expect($live['units']['gov:aleppo']['air'])->toBe(['observed_at' => '2026-12-10T19:00Z', 'us_aqi' => 33, 'pm2_5' => 6.5, 'pm10' => 7.5, 'dust' => 0.0]);

    $aleppo = Facts::governorate('aleppo');
    expect($live['units']['gov:aleppo']['point'])->toBe(['lat' => (float) $aleppo['lat'], 'lng' => (float) $aleppo['lng']]);

    Http::assertSentCount(2);
    Http::assertSent(fn (Request $request) => str_contains($request->url(), 'api.open-meteo.com/v1/forecast')
        && count(explode(',', $request['latitude'])) === 14
        && count(explode(',', $request['longitude'])) === 14);
    Http::assertSent(fn (Request $request) => str_contains($request->url(), 'air-quality-api.open-meteo.com/v1/air-quality')
        && $request['current'] === 'us_aqi,pm2_5,pm10,dust');

    expect(collect($live['sources'])->firstWhere('key', 'air'))
        ->toMatchArray(['note_ar' => 'تقدير نموذجي (CAMS) وليس قياساً من محطة أرضية', 'licence' => 'CC BY 4.0', 'available' => true]);
});

it('caches weather for 10 minutes and air quality for an hour', function () {
    fakeOpenMeteo();
    $live = app(AtlasLive::class);

    $live->environment();
    $live->environment();
    Http::assertSentCount(2);

    $this->travel(11)->minutes();
    $live->environment();
    Http::assertSentCount(3);

    $this->travel(50)->minutes();
    $live->environment();
    Http::assertSentCount(5);
});

it('answers one governorate, or nothing for an unknown unit', function () {
    fakeOpenMeteo();

    expect(array_keys(app(AtlasLive::class)->environment('gov:homs')['units']))->toBe(['gov:homs'])
        ->and(app(AtlasLive::class)->environment('gov:nowhere'))->toBeNull()
        ->and(app(AtlasLive::class)->environment('dist:nowhere/else'))->toBeNull();
});

it('serves the last answer marked stale when an upstream fails, and waits before asking again', function () {
    $down = false;
    $count = count(Facts::governorates());
    fakeOpenMeteo(forecast: function () use (&$down, $count) {
        return $down ? Http::response('upstream down', 500) : Http::response(array_fill(0, $count, forecastAnswer()));
    });
    app(AtlasLive::class)->environment();

    $this->travel(11)->minutes();
    $down = true;
    $live = app(AtlasLive::class)->environment();

    expect($live['stale'])->toBeTrue()
        ->and($live['units']['gov:aleppo']['weather']['temperature_c'])->toBe(5.1)
        ->and(collect($live['sources'])->firstWhere('key', 'weather'))->toMatchArray(['stale' => true, 'available' => true])
        ->and(collect($live['sources'])->firstWhere('key', 'air'))->toMatchArray(['stale' => false]);

    $sent = Http::recorded()->count();
    app(AtlasLive::class)->environment();
    expect(Http::recorded()->count())->toBe($sent);
});

it('never fills in a part it has no answer for', function () {
    fakeOpenMeteo(air: fn () => Http::response('upstream down', 503));

    $live = app(AtlasLive::class)->environment();

    expect($live['units']['gov:aleppo']['air'])->toBeNull()
        ->and($live['units']['gov:aleppo']['weather'])->not->toBeNull()
        ->and(collect($live['sources'])->firstWhere('key', 'air'))->toMatchArray(['available' => false, 'observed_at' => null]);
});

it('throws when neither part has an answer, so the caller can answer 503', function () {
    fakeOpenMeteo(
        forecast: fn () => Http::response('upstream down', 500),
        air: fn () => Http::response('upstream down', 500),
    );

    expect(fn () => app(AtlasLive::class)->environment())->toThrow(UpstreamUnavailable::class);
});

it('keeps a missing reading null and drops a point without a temperature', function () {
    $count = count(Facts::governorates());
    fakeOpenMeteo(
        forecast: fn () => Http::response([forecastAnswer(current: ['temperature_2m' => null]), ...array_fill(0, $count - 1, forecastAnswer(current: ['wind_direction_10m' => null]))]),
        air: fn () => Http::response([airAnswer(current: ['us_aqi' => null, 'pm2_5' => null, 'pm10' => null, 'dust' => null]), ...array_fill(0, $count - 1, airAnswer(aqi: null))]),
    );

    $units = app(AtlasLive::class)->environment()['units'];

    expect($units['gov:damascus']['weather'])->toBeNull()
        ->and($units['gov:damascus']['air'])->toBeNull()
        ->and($units['gov:aleppo']['weather']['wind_direction_deg'])->toBeNull()
        ->and($units['gov:aleppo']['air']['us_aqi'])->toBeNull()
        ->and($units['gov:aleppo']['air']['pm2_5'])->toBe(6.5);
});

it('treats an answer with the wrong number of points as a failure', function () {
    fakeOpenMeteo(forecast: fn () => Http::response([forecastAnswer()]));

    $live = app(AtlasLive::class)->environment();

    expect($live['units']['gov:aleppo']['weather'])->toBeNull()
        ->and(collect($live['sources'])->firstWhere('key', 'weather')['available'])->toBeFalse();
});

it('treats an answer whose points are all null as no answer, and keeps the last good one', function () {
    $count = count(Facts::governorates());
    $blank = false;
    fakeOpenMeteo(
        forecast: function () use (&$blank, $count) {
            return Http::response(array_fill(0, $count, forecastAnswer(current: $blank ? ['temperature_2m' => null] : [])));
        },
    );

    app(AtlasLive::class)->environment();

    $this->travel(11)->minutes();
    $blank = true;
    $live = app(AtlasLive::class)->environment();

    expect($live['units']['gov:aleppo']['weather']['temperature_c'])->toBe(5.1)
        ->and(collect($live['sources'])->firstWhere('key', 'weather'))->toMatchArray(['stale' => true, 'available' => true]);
});

it('reports a part whose points are all null as unavailable when there is no kept answer', function () {
    $count = count(Facts::governorates());
    fakeOpenMeteo(
        forecast: fn () => Http::response(array_fill(0, $count, forecastAnswer(current: ['temperature_2m' => null]))),
        air: fn () => Http::response(array_fill(0, $count, airAnswer())),
    );

    $live = app(AtlasLive::class)->environment();

    expect($live['units']['gov:aleppo']['weather'])->toBeNull()
        ->and(collect($live['sources'])->firstWhere('key', 'weather'))->toMatchArray(['available' => false, 'observed_at' => null]);
});

it('reads a district at its most populous community', function () {
    (new AdminDivisionsImporter(DATASET_FIXTURE))->import();
    (new DtmImporter(DATASET_FIXTURE))->import();
    Http::fake([
        AIR_HOST => Http::response(airAnswer()),
        FORECAST_HOST => Http::response(forecastAnswer(9.0)),
    ]);

    $live = (new AtlasLive(app(WeatherService::class), app(AirQualityService::class), DATASET_FIXTURE))->environment('dist:aleppo/al-atarib');

    // The fixture's Atareb rows: the community (885 people, its longitude and
    // latitude swapped in the file) outweighs the neighbourhood without coordinates.
    expect(array_keys($live['units']))->toBe(['dist:aleppo/al-atarib'])
        ->and($live['units']['dist:aleppo/al-atarib']['point'])->toBe(['lat' => 36.13, 'lng' => 36.82])
        ->and($live['units']['dist:aleppo/al-atarib']['weather']['temperature_c'])->toBe(9.0);
    Http::assertSent(fn (Request $request) => $request['latitude'] === '36.13' && $request['longitude'] === '36.82');
});

it('batches the plain services too', function () {
    Http::fake([
        AIR_HOST => Http::response([airAnswer(), airAnswer(50)]),
        FORECAST_HOST => Http::response([forecastAnswer(1.0), forecastAnswer(2.0)]),
    ]);
    $points = ['a' => ['lat' => 33.5, 'lng' => 36.3], 'b' => ['lat' => 36.2, 'lng' => 37.16]];

    expect(array_map(fn ($w) => $w['temperature_c'], app(WeatherService::class)->currentMany($points)))->toBe(['a' => 1.0, 'b' => 2.0])
        ->and(array_map(fn ($a) => $a['us_aqi'], app(AirQualityService::class)->currentMany($points)))->toBe(['a' => 33, 'b' => 50]);
    Http::assertSent(fn (Request $request) => $request['latitude'] === '33.5,36.2' && $request['longitude'] === '36.3,37.16');
});
