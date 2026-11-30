<?php

use App\Support\Google\PlacesBudget;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
});

test('poi search requires q of 3+ chars', function () {
    $this->getJson('/api/v1/transit/pois')->assertStatus(422);
    $this->getJson('/api/v1/transit/pois?q=ab')->assertStatus(422);
});

test('poi search returns photon results without touching google', function () {
    Http::fake([
        'photon.komoot.io*' => Http::response([
            'features' => [
                photonFeature('جامع الأموي', 'place_of_worship', 36.29, 33.51),
                photonFeature('مقهى الروضة', 'cafe', 36.28, 33.52),
                photonFeature('مطعم بيت ورد', 'restaurant', 36.27, 33.53),
                photonFeature('مدرسة الفرات', 'school', 36.26, 33.54),
            ],
        ], 200),
    ]);

    $response = $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع'))->assertOk();

    expect($response->json('data'))->toHaveCount(4)
        ->and($response->json('data.0'))->toMatchArray([
            'name' => 'جامع الأموي', 'category' => 'دار عبادة', 'source' => 'osm',
        ])
        ->and($response->json('data.1.category'))->toBe('مقهى');

    // 4 Photon hits >= 3, so Google must never be called.
    Http::assertNotSent(fn ($request) => str_contains((string) $request->url(), 'places.googleapis.com'));
});

test('poi search falls back to google on thin photon results', function () {
    config()->set('services.google_places.key', 'test-key');
    Http::fake([
        'photon.komoot.io*' => Http::response([
            'features' => [photonFeature('جامع صغير', 'place_of_worship', 36.29, 33.51)],
        ], 200),
        'places.googleapis.com*' => Http::response([
            'places' => [
                [
                    'displayName' => ['text' => 'الجامع الأموي الكبير'],
                    'formattedAddress' => 'دمشق',
                    'location' => ['latitude' => 33.511, 'longitude' => 36.291],
                    'types' => ['mosque', 'place_of_worship'],
                ],
            ],
        ], 200),
    ]);

    $response = $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع'))->assertOk();
    $places = $response->json('data');

    expect($places)->toHaveCount(2)
        ->and($places[0]['source'])->toBe('osm')
        ->and($places[1])->toMatchArray(['name' => 'الجامع الأموي الكبير', 'category' => 'مسجد', 'source' => 'google']);
});

test('poi search skips google when no key is configured', function () {
    config()->set('services.google_places.key', null);
    Http::fake([
        'photon.komoot.io*' => Http::response(['features' => []], 200),
    ]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk()->assertJsonPath('data', []);
    Http::assertNotSent(fn ($request) => str_contains((string) $request->url(), 'places.googleapis.com'));
});

test('poi search never 500s when upstreams fail', function () {
    config()->set('services.google_places.key', 'test-key');
    Http::fake([
        'photon.komoot.io*' => Http::response(null, 500),
        'places.googleapis.com*' => Http::response(null, 500),
    ]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk()->assertJsonPath('data', []);
});

test('poi search does not send a photon outage to google, or cache it', function () {
    config()->set('services.google_places.key', 'test-key');
    Http::fake([
        'photon.komoot.io*' => Http::sequence()
            ->push(null, 500)
            ->push(['features' => [
                photonFeature('مطعم أ', 'restaurant', 36.28, 33.52),
                photonFeature('مطعم ب', 'restaurant', 36.27, 33.53),
                photonFeature('مطعم ج', 'restaurant', 36.26, 33.54),
            ]], 200),
        'places.googleapis.com*' => Http::response(['places' => []], 200),
    ]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('بيت ورد'))->assertOk()->assertJsonPath('data', []);
    Http::assertNotSent(fn ($request) => str_contains((string) $request->url(), 'places.googleapis.com'));

    // Photon is back: the empty answer was not kept.
    $this->getJson('/api/v1/transit/pois?q='.urlencode('بيت ورد'))->assertOk()->assertJsonCount(3, 'data');
});

test('poi search stops calling google once the site-wide budget is spent', function () {
    config()->set('services.google_places.key', 'test-key');
    config()->set('services.google_places.budget_per_minute', 2);
    Http::fake([
        'photon.komoot.io*' => Http::response(['features' => []], 200),
        'places.googleapis.com*' => Http::response(['places' => []], 200),
    ]);

    foreach (['بيت ورد ١', 'بيت ورد ٢', 'بيت ورد ٣', 'بيت ورد ٤'] as $query) {
        $this->getJson('/api/v1/transit/pois?q='.urlencode($query))->assertOk()->assertJsonPath('data', []);
    }

    Http::assertSentCount(4 + 2);
});

test('a result google could not top up is kept only briefly', function () {
    config()->set('services.google_places.key', 'test-key');
    Http::fake([
        'photon.komoot.io*' => Http::response(['features' => []], 200),
        'places.googleapis.com*' => Http::sequence()
            ->push(null, 500)
            ->push(['places' => [[
                'displayName' => ['text' => 'بيت ورد'],
                'location' => ['latitude' => 33.511, 'longitude' => 36.291],
            ]]], 200),
    ]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('بيت ورد'))->assertOk()->assertJsonPath('data', []);

    // Inside the short window the degraded answer stands...
    $this->travel(5)->minutes();
    $this->getJson('/api/v1/transit/pois?q='.urlencode('بيت ورد'))->assertOk()->assertJsonPath('data', []);

    // ...and after it Google is asked again, not a day later.
    $this->travel(6)->minutes();
    $this->getJson('/api/v1/transit/pois?q='.urlencode('بيت ورد'))->assertOk()->assertJsonPath('data.0.name', 'بيت ورد');
});

test('the places budget counts per minute and per day, and refuses past either', function () {
    config()->set('services.google_places.budget_per_minute', 2);
    config()->set('services.google_places.budget_per_day', 3);
    $budget = app(PlacesBudget::class);

    expect([$budget->allow(), $budget->allow(), $budget->allow()])->toBe([true, true, false]);

    $this->travel(1)->minutes();
    expect([$budget->allow(), $budget->allow()])->toBe([true, false]);

    $this->travel(1)->days();
    expect($budget->allow())->toBeTrue();
});

test('poi search never 500s when photon is unreachable', function () {
    // Transport failure, not an HTTP error response: Http::pool hands back
    // ConnectionException elements, which previously blew up on ->successful().
    config()->set('services.google_places.key', null);
    Http::fake(function () {
        throw new ConnectionException('connection refused');
    });

    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk()->assertJsonPath('data', []);
});

test('poi search caches repeat queries', function () {
    Http::fake([
        'photon.komoot.io*' => Http::response([
            'features' => [
                photonFeature('أ', 'cafe', 36.28, 33.52),
                photonFeature('ب', 'cafe', 36.27, 33.53),
                photonFeature('ج', 'cafe', 36.26, 33.54),
            ],
        ], 200),
    ]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk();
    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk();

    // 'مقهى' expands to 3 parallel variants (مقهى/كافيه/قهوة); the second
    // identical call is served from cache, so exactly 3 upstream hits total.
    Http::assertSentCount(3);
});

test('poi search dedupes google rows matching photon coordinates', function () {
    config()->set('services.google_places.key', 'test-key');
    Http::fake([
        'photon.komoot.io*' => Http::response([
            'features' => [photonFeature('مقهى الروضة', 'cafe', 36.28001, 33.52001)],
        ], 200),
        'places.googleapis.com*' => Http::response([
            'places' => [
                [
                    'displayName' => ['text' => 'Rawda Cafe'],
                    'formattedAddress' => 'Damascus',
                    'location' => ['latitude' => 33.52002, 'longitude' => 36.28002],
                    'types' => ['cafe'],
                ],
                [
                    'displayName' => ['text' => 'مقهى آخر'],
                    'formattedAddress' => 'دمشق',
                    'location' => ['latitude' => 33.60, 'longitude' => 36.30],
                    'types' => ['cafe'],
                ],
            ],
        ], 200),
    ]);

    $places = $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk()->json('data');

    expect($places)->toHaveCount(2)
        ->and($places[0]['name'])->toBe('مقهى الروضة')
        ->and($places[1]['name'])->toBe('مقهى آخر');
});

test('poi search biases photon to the syria box without a city', function () {
    Http::fake(['photon.komoot.io*' => Http::response(['features' => []], 200)]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى'))->assertOk();

    Http::assertSent(function ($request) {
        return str_contains((string) $request->url(), 'photon.komoot.io')
            && $request['bbox'] === '35.5,32,42.5,37.5'
            // Regression: Photon 400s on unsupported `lang` (lang=ar broke
            // every query), so it must never be sent.
            && ! isset($request['lang']);
    });
});

test('poi search rejects unknown cities', function () {
    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى').'&city_id=no-such-city')->assertStatus(422);
});

test('poi search expands a single type word into synonym variants', function () {
    Http::fake(['photon.komoot.io*' => Http::response(['features' => []], 200)]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع السلام'))->assertOk();

    $qs = collect(Http::recorded())
        ->map(function ($r) {
            parse_str((string) parse_url($r[0]->url(), PHP_URL_QUERY), $params);

            return $params['q'] ?? null;
        })
        ->filter()
        ->values()
        ->all();

    expect($qs)->toEqualCanonicalizing(['جامع السلام', 'مسجد السلام', 'مصلى السلام', 'مصلي السلام']);
});

test('poi search expansion keeps the definite article on variants', function () {
    Http::fake(['photon.komoot.io*' => Http::response(['features' => []], 200)]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('الجامع الأموي'))->assertOk();

    $qs = collect(Http::recorded())
        ->map(function ($r) {
            parse_str((string) parse_url($r[0]->url(), PHP_URL_QUERY), $params);

            return $params['q'] ?? null;
        })
        ->filter()
        ->values()
        ->all();

    // The shared Arabic fold runs first, so the upstream spelling is
    // «…الاموي»; the article survives on every variant.
    expect($qs)->toEqualCanonicalizing(['الجامع الاموي', 'المسجد الاموي', 'المصلى الاموي', 'المصلي الاموي']);
});

test('poi search does not expand queries without (or with several) type words', function () {
    Http::fake(['photon.komoot.io*' => Http::response(['features' => []], 200)]);

    $this->getJson('/api/v1/transit/pois?q='.urlencode('الروضة'))->assertOk();
    Http::assertSentCount(1);

    Cache::flush();

    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى مطعم الشام'))->assertOk();
    Http::assertSentCount(2);
});

test('poi search strips diacritics before querying upstream', function () {
    Http::fake(['photon.komoot.io*' => Http::response(['features' => []], 200)]);

    // 'مقهى السّلام' carries a shadda on س; upstream must see the folded
    // query 'مقهي السلام'.
    $this->getJson('/api/v1/transit/pois?q='.urlencode('مقهى السّلام'))->assertOk();

    $qs = collect(Http::recorded())->map(function ($r) {
        parse_str((string) parse_url($r[0]->url(), PHP_URL_QUERY), $params);

        return $params['q'] ?? null;
    })->filter()->all();
    foreach ($qs as $sent) {
        expect($sent)->not->toContain('ّ');
    }
    expect($qs)->toContain('مقهي السلام');
});

test('poi search merges variant hits original-first and keeps districts', function () {
    Http::fake(function ($request) {
        parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $params);
        $q = $params['q'] ?? '';
        if ($q === 'جامع السلام') {
            return Http::response(['features' => [
                array_merge(photonFeature('جامع السلام', 'place_of_worship', 36.29, 33.51), []),
            ]], 200);
        }
        if ($q === 'مسجد السلام') {
            $f = photonFeature('مسجد السلام', 'place_of_worship', 36.10, 33.60);
            $f['properties']['district'] = 'جرمانا';
            $f['properties']['city'] = 'ريف دمشق';

            return Http::response(['features' => [$f]], 200);
        }

        return Http::response(['features' => []], 200);
    });

    $places = $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع السلام'))->assertOk()->json('data');

    expect($places)->toHaveCount(2)
        ->and($places[0]['name'])->toBe('جامع السلام')
        ->and($places[1])->toMatchArray([
            'name' => 'مسجد السلام', 'district' => 'جرمانا', 'city' => 'ريف دمشق',
        ]);
});

test('every place answers one documented shape, whichever upstream found it', function () {
    Http::fake([
        'photon.komoot.io*' => Http::response([
            'features' => [
                photonFeature('جامع الأموي', 'place_of_worship', 36.29, 33.51),
                photonFeature('مقهى الروضة', 'cafe', 36.28, 33.52),
                photonFeature('مطعم بيت ورد', 'restaurant', 36.27, 33.53),
            ],
        ], 200),
    ]);

    $response = $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع'))->assertOk();

    expect($response->json('data.0'))->toBe([
        'name' => 'جامع الأموي', 'category' => 'دار عبادة', 'lat' => 33.51, 'lng' => 36.29,
        'district' => null, 'city' => 'دمشق', 'address' => null, 'source' => 'osm',
    ]);
    assertMatchesContract($response, 'GET', '/v1/transit/pois');
});

test('a google place answers the same shape, with its address and no district or city', function () {
    config()->set('services.google_places.key', 'test-key');
    Http::fake([
        'photon.komoot.io*' => Http::response(['features' => []], 200),
        'places.googleapis.com*' => Http::response([
            'places' => [[
                'displayName' => ['text' => 'الجامع الأموي الكبير'],
                'formattedAddress' => ' دمشق القديمة ',
                'location' => ['latitude' => 33.511, 'longitude' => 36.291],
                'types' => ['mosque'],
            ]],
        ], 200),
    ]);

    $response = $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع'))->assertOk();

    expect($response->json('data'))->toBe([[
        'name' => 'الجامع الأموي الكبير', 'category' => 'مسجد', 'lat' => 33.511, 'lng' => 36.291,
        'district' => null, 'city' => null, 'address' => 'دمشق القديمة', 'source' => 'google',
    ]]);
    assertMatchesContract($response, 'GET', '/v1/transit/pois');
});
