<?php

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
  Cache::flush();
});

function weatherPayload(float $temp = 21.6, string $desc = 'clear sky'): array {
  return ['main' => ['temp' => $temp], 'weather' => [['description' => $desc, 'icon' => '01d']]];
}

// Shaped like api.open-meteo.com/v1/forecast, verified against a live call.
function forecastPayload(int $days = 5): array {
  $time = $min = $max = $code = [];
  for ($i = 0; $i < $days; $i++) {
    $time[] = '2026-07-'.str_pad((string) (20 + $i), 2, '0', STR_PAD_LEFT);
    $min[] = 21.6 + $i;
    $max[] = 36.7 + $i;
    $code[] = $i % 3;
  }

  return ['daily' => ['time' => $time, 'temperature_2m_min' => $min, 'temperature_2m_max' => $max, 'weather_code' => $code]];
}

// The endpoint now talks to two upstreams, so a bare assertSentCount would
// count both. These narrow each assertion to the host it is actually about.
function sentToWorker(): int {
  return Http::recorded(fn ($request) => ! str_contains($request->url(), 'open-meteo'))->count();
}

function sentToForecast(): int {
  return Http::recorded(fn ($request) => str_contains($request->url(), 'open-meteo'))->count();
}

test('returns normalized weather for a known governorate', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  $this->getJson('/api/v1/weather?governorate=aleppo')
    ->assertOk()
    ->assertJson(['data' => ['governorate' => 'aleppo', 'temp' => 22, 'description' => 'clear sky', 'icon' => '01d']]);
});

test('sends the coordinates of the requested governorate', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  $this->getJson('/api/v1/weather?governorate=latakia')->assertOk();

  Http::assertSent(fn ($request) => str_contains($request->url(), 'lat=35.5317')
    && str_contains($request->url(), 'lon=35.7901'));
});

test('rejects missing or invalid governorate and coordinates', function () {
  Http::fake();

  $this->getJson('/api/v1/weather?governorate=invalid')->assertStatus(422);
  $this->getJson('/api/v1/weather')->assertStatus(422);

  Http::assertNothingSent();
});

test('accepts worldwide coordinates for diaspora GPS/IP locations', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  // Berlin (outside the old Syria bbox) must work: prayer + weather follow GPS/IP.
  $this->getJson('/api/v1/weather?lat=52.52&lon=13.41')
    ->assertOk()
    ->assertJsonPath('data.temp', 22);

  // Rounded to one decimal before the upstream call and the cache key.
  Http::assertSent(fn ($request) => str_contains($request->url(), 'lat=52.5&')
    && str_contains($request->url(), 'lon=13.4&'));
});

test('gives each custom location its own forecast', function () {
  Http::fake([
    'api.open-meteo.com/*latitude=52.5*' => Http::response(forecastPayload(5), 200),
    'api.open-meteo.com/*latitude=33.5*' => Http::response(forecastPayload(2), 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?lat=52.52&lon=13.41')->assertOk()->assertJsonCount(5, 'data.forecast');
  $this->getJson('/api/v1/weather?lat=33.51&lon=36.29')->assertOk()->assertJsonCount(2, 'data.forecast');
});

test('shares one cache entry between nearby points', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  $this->getJson('/api/v1/weather?lat=52.52&lon=13.41')->assertOk();
  $this->getJson('/api/v1/weather?lat=52.4912345&lon=13.3987654')->assertOk();
  $this->getJson('/api/v1/weather?lat=-0.04&lon=0.04')->assertOk();
  $this->getJson('/api/v1/weather?lat=0.04&lon=-0.04')->assertOk();

  expect(sentToWorker())->toBe(2)->and(sentToForecast())->toBe(2);
});

test('never lets an unknown governorate name reach the cache or the answer', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  $junk = str_repeat('x', 3000);
  $this->getJson("/api/v1/weather?governorate={$junk}&lat=33.5&lon=36.3")
    ->assertOk()
    ->assertJsonPath('data.governorate', 'custom');
  $this->getJson('/api/v1/weather?governorate=other&lat=33.5&lon=36.3')
    ->assertOk()
    ->assertJsonPath('data.governorate', 'custom');
  $this->getJson('/api/v1/weather?governorate[]=x&lat[]=1&lon=2')->assertStatus(422);

  // Both junk names share the one entry of that point.
  expect(sentToWorker())->toBe(1);
});

test('rejects out-of-range coordinates', function () {
  Http::fake();

  $this->getJson('/api/v1/weather?lat=91&lon=0')->assertStatus(422);
  $this->getJson('/api/v1/weather?lat=0&lon=181')->assertStatus(422);

  Http::assertNothingSent();
});

test('caches a successful response instead of refetching', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  $this->getJson('/api/v1/weather?governorate=homs')->assertOk();
  $this->getJson('/api/v1/weather?governorate=homs')->assertOk();

  expect(sentToWorker())->toBe(1);
});

test('caches per governorate, not globally', function () {
  Http::fake(['*' => Http::response(weatherPayload(), 200)]);

  $this->getJson('/api/v1/weather?governorate=homs')->assertOk();
  $this->getJson('/api/v1/weather?governorate=hama')->assertOk();

  expect(sentToWorker())->toBe(2);
});

// A transient upstream failure must not be cached, or the whole ttl serves it.
test('does not cache upstream failures', function () {
  Http::fakeSequence()
    ->push('nope', 500)
    ->push(weatherPayload(18.2), 200);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertStatus(502)
    ->assertJsonPath('message', 'تعذر تحميل الطقس');

  // the retry reaches upstream, which it could not do if the 500 had been cached
  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.temp', 18);
});

test('handles a malformed upstream payload', function () {
  Http::fake(['*' => Http::response(['unexpected' => true], 200)]);

  $this->getJson('/api/v1/weather?governorate=damascus')->assertStatus(502);
});

test('handles an upstream connection error', function () {
  Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('timeout'));

  $this->getJson('/api/v1/weather?governorate=damascus')->assertStatus(502);
});

test('returns a forecast alongside current conditions', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::response(forecastPayload(), 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    // the shipped keys are untouched
    ->assertJson(['data' => ['governorate' => 'damascus', 'temp' => 22, 'description' => 'clear sky', 'icon' => '01d']])
    ->assertJsonCount(5, 'data.forecast')
    ->assertJsonPath('data.forecast.0', ['date' => '2026-07-20', 'min' => 22, 'max' => 37, 'code' => 0])
    ->assertJsonPath('data.forecast.4.date', '2026-07-24');
});

test('sends the coordinates of the requested governorate to the forecast upstream', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::response(forecastPayload(), 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=latakia')->assertOk();

  Http::assertSent(fn ($request) => str_contains($request->url(), 'open-meteo')
    && str_contains($request->url(), 'latitude=35.5317')
    && str_contains($request->url(), 'longitude=35.7901'));
});

// The most important behaviour here: the forecast is additive. Losing it must
// never cost the current temperature, which is what the widget is mostly for.
test('still returns current conditions when the forecast upstream fails', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::response('nope', 503),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.temp', 22)
    ->assertJsonPath('data.description', 'clear sky')
    ->assertJsonPath('data.forecast', []);
});

test('still returns current conditions when the forecast upstream times out', function () {
  Http::fake([
    'api.open-meteo.com/*' => fn () => throw new \Illuminate\Http\Client\ConnectionException('timeout'),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.temp', 22)
    ->assertJsonPath('data.forecast', []);
});

test('still returns current conditions when the forecast payload is malformed', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::response(['unexpected' => true], 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.temp', 22)
    ->assertJsonPath('data.forecast', []);
});

test('skips forecast days with a missing temperature', function () {
  $payload = forecastPayload(3);
  $payload['daily']['temperature_2m_min'][1] = null;
  Http::fake([
    'api.open-meteo.com/*' => Http::response($payload, 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonCount(2, 'data.forecast')
    ->assertJsonPath('data.forecast.1.date', '2026-07-22');
});

// The forecast outlives the current reading, so a current-conditions cache miss
// must not drag the forecast upstream along with it.
test('caches the forecast separately from current conditions', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::response(forecastPayload(), 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')->assertOk();

  // let the current reading's shorter ttl run out, leaving the forecast warm
  $this->travel(11)->minutes();

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonCount(5, 'data.forecast');

  expect(sentToWorker())->toBe(2);
  expect(sentToForecast())->toBe(1);
});

test('does not cache a failed forecast', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::sequence()->push('nope', 500)->push(forecastPayload(3), 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.forecast', []);

  // past the current reading's ttl: the retry reaches the forecast upstream,
  // which it could not do if the 500 had been cached
  $this->travel(11)->minutes();

  $this->getJson('/api/v1/weather?governorate=damascus')
    ->assertOk()
    ->assertJsonCount(3, 'data.forecast');
});

test('answers its documented shape in the envelope, with no raw upstream blocks', function () {
  Http::fake([
    'api.open-meteo.com/*' => Http::response(forecastPayload(), 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $response = $this->getJson('/api/v1/weather?governorate=aleppo')->assertOk();

  expect(array_keys($response->json()))->toBe(['data'])
    ->and(array_keys($response->json('data')))->toBe(['governorate', 'temp', 'description', 'icon', 'forecast']);
  assertMatchesContract($response, 'GET', '/v1/weather');
});

// Code 0 is «سماء صافية»: a missing code must not turn into it.
test('leaves out a forecast day whose weather code is missing', function () {
  $payload = forecastPayload(3);
  $payload['daily']['weather_code'][1] = null;
  Http::fake([
    'api.open-meteo.com/*' => Http::response($payload, 200),
    '*' => Http::response(weatherPayload(), 200),
  ]);

  $days = $this->getJson('/api/v1/weather?governorate=damascus')->assertOk()->json('data.forecast');

  expect(array_column($days, 'date'))->toBe([$payload['daily']['time'][0], $payload['daily']['time'][2]]);
});
