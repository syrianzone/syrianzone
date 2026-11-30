<?php

use App\Http\Controllers\PrayerController;
use App\Models\User;
use App\Support\Facts;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
  Cache::flush();
});

afterEach(function () {
  Carbon::setTestNow();
});

// Shaped like the real api.aladhan.com response, verified against a live call.
function prayerPayload(string $fajr = '04:00', string $hijriDay = '6'): array {
  return [
    'code' => 200,
    'data' => [
      'timings' => [
        'Fajr' => $fajr,
        'Sunrise' => '05:39',
        'Dhuhr' => '12:41',
        'Asr' => '16:25',
        'Sunset' => '19:43',
        'Maghrib' => '19:43',
        'Isha' => '21:15',
        'Imsak' => '03:50',
        'Midnight' => '00:41',
      ],
      'date' => [
        'readable' => '20 Jul 2026',
        'hijri' => [
          'date' => '06-02-1448',
          'day' => $hijriDay,
          'month' => ['number' => 2, 'en' => 'Safar', 'ar' => 'صَفَر'],
          'year' => '1448',
        ],
      ],
      'meta' => ['timezone' => 'Asia/Damascus'],
    ],
  ];
}

test('returns normalized timings and hijri date for a known governorate', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=aleppo')
    ->assertOk()
    ->assertJson(['data' => [
      'governorate' => 'aleppo',
      'timings' => [
        'Fajr' => '04:00',
        'Sunrise' => '05:39',
        'Dhuhr' => '12:41',
        'Asr' => '16:25',
        'Maghrib' => '19:43',
        'Isha' => '21:15',
      ],
      'hijri' => ['day' => '6', 'month' => 'صَفَر', 'year' => '1448'],
    ]])
    // the keys the widget never reads are dropped rather than passed through
    ->assertJsonMissingPath('data.timings.Imsak')
    ->assertJsonMissingPath('data.timings.Midnight')
    ->assertJsonMissingPath('data.timings.Sunset');
});

test('trims a timezone suffix off the upstream times', function () {
  Http::fake(['*' => Http::response(prayerPayload('04:00 (EEST)'), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.timings.Fajr', '04:00');
});

test('sends the coordinates and calculation method of the requested governorate', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=latakia')->assertOk();

  Http::assertSent(fn ($request) => str_contains($request->url(), 'latitude=35.5317')
    && str_contains($request->url(), 'longitude=35.7901')
    && str_contains($request->url(), 'method=3'));
});

test('rejects an unknown or missing governorate', function () {
  Http::fake();

  $this->getJson('/api/v1/prayer-times?governorate=mecca')->assertStatus(422);
  $this->getJson('/api/v1/prayer-times')->assertStatus(422);

  Http::assertNothingSent();
});

test('accepts custom coordinates for diaspora users', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?latitude=21.42&longitude=39.82')
    ->assertOk()
    ->assertJsonPath('data.governorate', 'custom');

  // Rounded to one decimal before the upstream call and the cache key.
  Http::assertSent(fn ($request) => str_contains($request->url(), 'latitude=21.4&')
    && str_contains($request->url(), 'longitude=39.8&')
    && str_contains($request->url(), 'method=3'));
});

test('shares one cache entry between nearby custom points', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?latitude=21.42&longitude=39.82')->assertOk();
  $this->getJson('/api/v1/prayer-times?latitude=21.3861&longitude=39.8412')->assertOk();

  Http::assertSentCount(1);
});

test('accepts a calculation method and caches per method', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=damascus&method=5')->assertOk();
  $this->getJson('/api/v1/prayer-times?governorate=damascus&method=4')->assertOk();

  Http::assertSentCount(2);
  Http::assertSent(fn ($request) => str_contains($request->url(), 'method=5'));
});

test('rejects an unknown calculation method', function () {
  Http::fake();

  $this->getJson('/api/v1/prayer-times?governorate=damascus&method=6')->assertStatus(422);

  Http::assertNothingSent();
});

test('accepts the methods the picker does not offer, from the shared table', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  // 7, 14, 15 and 16 are in resources/data/prayer.json `unlisted_method_ids`:
  // a client that stored one must not have it rejected or silently reset.
  $table = App\Support\Facts::prayer();
  expect($table['unlisted_method_ids'])->toBe([7, 14, 15, 16]);

  foreach ($table['unlisted_method_ids'] as $id) {
    $this->getJson("/api/v1/prayer-times?governorate=damascus&method={$id}")->assertOk();
  }

  Http::assertSentCount(count($table['unlisted_method_ids']));
});

test('accepts every calculation method the picker offers', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  // Behaviour, not the controller's own list: each id the shared table offers
  // must actually be served, so a method silently dropped from the accepted set
  // fails here instead of resetting a stored choice to the default.
  $methodIds = array_column(App\Support\Facts::prayer()['methods'], 'id');

  foreach ($methodIds as $id) {
    $this->getJson("/api/v1/prayer-times?governorate=damascus&method={$id}")->assertOk();
  }

  Http::assertSentCount(count($methodIds));
});

test('caches a successful response instead of refetching', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=homs')->assertOk();
  $this->getJson('/api/v1/prayer-times?governorate=homs')->assertOk();

  Http::assertSentCount(1);
});

test('caches per governorate, not globally', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=homs')->assertOk();
  $this->getJson('/api/v1/prayer-times?governorate=hama')->assertOk();

  Http::assertSentCount(2);
});

// The cache key carries the date, so it must roll over at Damascus midnight
// rather than serve yesterday's timings into the new day.
test('caches per day and refetches after midnight', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  Carbon::setTestNow(Carbon::parse('2026-07-20 22:00:00', 'Asia/Damascus'));
  $this->getJson('/api/v1/prayer-times?governorate=damascus')->assertOk();
  Http::assertSentCount(1);

  // same day, still cached
  Carbon::setTestNow(Carbon::parse('2026-07-20 23:30:00', 'Asia/Damascus'));
  $this->getJson('/api/v1/prayer-times?governorate=damascus')->assertOk();
  Http::assertSentCount(1);

  Carbon::setTestNow(Carbon::parse('2026-07-21 00:30:00', 'Asia/Damascus'));
  $this->getJson('/api/v1/prayer-times?governorate=damascus')->assertOk();
  Http::assertSentCount(2);

  Http::assertSent(fn ($request) => str_contains($request->url(), '/21-07-2026'));
});

test('lets HTTP caches keep the timings for five minutes', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);
  Carbon::setTestNow(Carbon::parse('2026-07-20 12:00:00', 'Asia/Damascus'));

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertOk()
    ->assertHeader('Cache-Control', 'max-age=300, public');
});

// An app that reloads at midnight must get the new day's timings, not a copy
// that its HTTP cache kept from 23:58.
test('lets no HTTP cache keep the timings past Damascus midnight', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);
  Carbon::setTestNow(Carbon::parse('2026-07-20 23:58:00', 'Asia/Damascus'));

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertOk()
    ->assertHeader('Cache-Control', 'max-age=120, public');
});

// A transient upstream failure must not be cached, or the whole day serves it.
test('does not cache upstream failures', function () {
  Http::fakeSequence()
    ->push('nope', 500)
    ->push(prayerPayload('03:58'), 200);

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertStatus(502)
    ->assertJsonPath('message', 'تعذر تحميل المواقيت');

  // the retry reaches upstream, which it could not do if the 500 had been cached
  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.timings.Fajr', '03:58');
});

// Aladhan answers 200 OK with an error code in the body, so the http status
// alone is not enough to call it a success.
test('treats an upstream code other than 200 as a failure', function () {
  Http::fake(['*' => Http::response(['code' => 400, 'status' => 'BAD_REQUEST', 'data' => 'Invalid date'], 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertStatus(502)
    ->assertJsonPath('message', 'تعذر تحميل المواقيت');
});

test('handles a malformed upstream payload', function () {
  Http::fake(['*' => Http::response(['code' => 200, 'data' => ['unexpected' => true]], 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=damascus')->assertStatus(502);
});

test('handles an upstream connection error', function () {
  Http::fake(fn () => throw new \Illuminate\Http\Client\ConnectionException('timeout'));

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertStatus(502)
    ->assertJsonPath('message', 'تعذر تحميل المواقيت');
});

// A missing hijri block is not fatal: the timings are the point of the widget.
test('returns a null hijri date when upstream omits it', function () {
  $payload = prayerPayload();
  unset($payload['data']['date']);
  Http::fake(['*' => Http::response($payload, 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=damascus')
    ->assertOk()
    ->assertJsonPath('data.hijri', null)
    ->assertJsonPath('data.timings.Fajr', '04:00');
});

// The account-settings validator, the timings proxy and the pickers must accept
// the same method ids, and that list is resources/data/prayer.json. #6 was the
// third copy of it; this is the check that it does not come back.
test('account settings accept every method id the prayer table defines', function () {
  $user = User::factory()->create();

  expect(PrayerController::methods())->toBe(Facts::prayerMethodIds());

  foreach (Facts::prayerMethodIds() as $id) {
    $this->actingAs($user)
      ->patchJson('/api/v1/user/settings', ['settings' => ['muslimMethod' => $id]])
      ->assertOk();
  }

  $this->actingAs($user)
    ->patchJson('/api/v1/user/settings', ['settings' => ['muslimMethod' => 99]])
    ->assertStatus(422);
});

test('passes the location time zone through', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=aleppo')
    ->assertOk()
    ->assertJsonPath('data.timezone', 'Asia/Damascus');
});

test('drops an unknown upstream time zone', function () {
  $payload = prayerPayload();
  $payload['data']['meta']['timezone'] = 'Not/AZone<script>';
  Http::fake(['*' => Http::response($payload, 200)]);

  $this->getJson('/api/v1/prayer-times?governorate=aleppo')
    ->assertOk()
    ->assertJsonPath('data.timezone', null);
});

test('answers its documented shape in the envelope', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  $response = $this->getJson('/api/v1/prayer-times?governorate=aleppo')->assertOk();

  expect(array_keys($response->json()))->toBe(['data'])
    ->and(array_keys($response->json('data')))->toBe(['governorate', 'latitude', 'longitude', 'method', 'timings', 'hijri', 'timezone']);
  assertMatchesContract($response, 'GET', '/v1/prayer-times');
});

test('the api and the server-rendered pages keep separate caches', function () {
  Http::fake(['*' => Http::response(prayerPayload(), 200)]);

  // The page's cached day has no timezone; the API must not serve it.
  App\Http\Controllers\PrayerController::timingsForGovernorate('aleppo');

  $this->getJson('/api/v1/prayer-times?governorate=aleppo')
    ->assertOk()
    ->assertJsonPath('data.timezone', 'Asia/Damascus');
});
