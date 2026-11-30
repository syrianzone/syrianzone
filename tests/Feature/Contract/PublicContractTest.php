<?php

use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\Population\PopulationDemographic;
use App\Models\Population\PopulationEnvironmentalLog;
use App\Models\Population\PopulationRainfall;
use App\Models\Stop;
use App\Services\Population\SyriaClimateService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| The remaining public endpoints answer what the contract documents
|--------------------------------------------------------------------------
|
| Navigation, the site-wide search, transit search, geocoding, the fake news
| counters, the population atlas, the compass aggregate, the store icon lookup
| and the Guess Who room endpoints: each is called with data that fills every
| part of its shape, and its real body is validated against the schema
| docs/reference/openapi.json documents (tests/Support/Contract.php).
|
| Each endpoint that moved to the envelope here also asserts that its
| pre-envelope keys are still beside `data`: a page running the previous
| release reads them (ADR-0003). Those assertions go with the keys.
|
*/

beforeEach(fn () => Cache::flush());

describe('navigation', function () {
    it('documents the public navigation, and repeats nothing beside data', function () {
        $res = $this->getJson('/api/v1/navigation')->assertOk();

        expect($res->json('data.items'))->not->toBeEmpty()
            ->and(array_keys($res->json()))->toBe(['data']);
        assertMatchesContract($res, 'GET', '/v1/navigation');
    });

    it('has the same navigation keys as the bootstrap payload', function () {
        $navigation = $this->getJson('/api/v1/navigation')->assertOk()->json('data');
        $bootstrap = $this->getJson('/api/v1/bootstrap')->assertOk();

        expect(array_keys($bootstrap->json('data.navigation')))->toEqualCanonicalizing(array_keys($navigation))
            ->and(array_keys($bootstrap->json('data.navigation.items.0')))->toEqualCanonicalizing(array_keys($navigation['items'][0]));
        assertMatchesContract($bootstrap, 'GET', '/v1/bootstrap');
    });
});

describe('search', function () {
    it('documents a match in every module of the site-wide search', function () {
        seedCity('damascus', ['name_ar' => 'دمشق']);
        transitRoute('route-sham', 'damascus', ['name_ar' => 'خط الشام', 'name_en' => 'Sham line']);
        Place::factory()->approved()->create(['name' => 'مطعم الشام']);
        PhonebookEntry::create([
            'id' => 'sham-hospital',
            'category_id' => PhonebookCategory::create(['id' => 'health', 'label_ar' => 'صحة', 'label_en' => 'Health'])->id,
            'name_ar' => 'مشفى الشام', 'name_en' => 'Sham Hospital', 'number' => '110', 'is_active' => true,
        ]);
        OfficialEntity::factory()->create(['name_ar' => 'محافظة الشام', 'name' => 'Sham Governorate']);
        GovApp::factory()->create(['name_ar' => 'تطبيق الشام', 'name' => 'Sham App']);
        $official = GovtOfficial::create([
            'slug' => 'sham-minister', 'full_name_ar' => 'وزير الشام', 'display_name_ar' => 'وزير الشام',
            'office_status' => 'in_office', 'highest_tier' => 'minister', 'publish_status' => 'published',
        ]);
        $official->tenures()->create([
            'role_title_ar' => 'وزير', 'institution_name_ar' => 'وزارة', 'tier' => 'minister', 'status' => 'current', 'started_at' => '2025-03-29',
        ]);

        $res = $this->getJson('/api/v1/search/global?q='.urlencode('الشام'))->assertOk();

        foreach (['routes', 'places', 'phonebook', 'officials', 'govapps', 'govtcvs'] as $module) {
            expect($res->json("data.{$module}"))->toHaveCount(1, $module)
                // the pre-envelope key: removed with the previous-release keys
                ->and($res->json($module))->toBe($res->json("data.{$module}"));
        }
        assertMatchesContract($res, 'GET', '/v1/search/global');

        // Too short to search: the same shape, every module empty.
        $short = $this->getJson('/api/v1/search/global?q=a')->assertOk();
        expect($short->json('data'))->toBe(['routes' => [], 'places' => [], 'phonebook' => [], 'officials' => [], 'govapps' => [], 'govtcvs' => []]);
        assertMatchesContract($short, 'GET', '/v1/search/global');
    });

    it('documents transit search, with a match and with an empty query', function () {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
        }
        seedCity('damascus', ['name_ar' => 'دمشق']);
        $route = transitRoute('route-jisr', 'damascus', ['name_ar' => 'خط الجسر']);
        Stop::create([
            'id' => 'stop-jisr', 'city_id' => 'damascus', 'name_ar' => 'موقف الجسر',
            'geometry' => spatialValue(['type' => 'Point', 'coordinates' => [36.29, 33.51]]),
        ]);
        DB::table('route_stop')->insert(['route_id' => $route->id, 'stop_id' => 'stop-jisr', 'order' => 1]);

        $res = $this->getJson('/api/v1/transit/search?q='.urlencode('الجسر'))->assertOk();

        expect($res->json('data.routes.0.id'))->toBe('route-jisr')
            ->and($res->json('data.stops.0.coordinates'))->toBe([36.29, 33.51]);
        assertMatchesContract($res, 'GET', '/v1/transit/search');

        $empty = $this->getJson('/api/v1/transit/search?q=')->assertOk();
        expect($empty->json())->toBe(['data' => ['routes' => [], 'stops' => []]]);
        assertMatchesContract($empty, 'GET', '/v1/transit/search');
    });

    it('documents geocoding as one list, found or not available', function () {
        config(['services.google_places.key' => 'test-key']);
        // The first lookup finds a place, the second fails upstream.
        Http::fake(['places.googleapis.com/*' => Http::sequence()
            ->push(['places' => [
                ['displayName' => ['text' => 'الجامع الأموي'], 'formattedAddress' => 'دمشق القديمة', 'location' => ['latitude' => 33.5116, 'longitude' => 36.3065]],
            ]])
            ->push('', 500)]);

        $found = $this->getJson('/api/v1/places/geocode?q='.urlencode('الأموي'))->assertOk();
        expect($found->json('data.0.name'))->toBe('الجامع الأموي')
            ->and($found->headers->get('Cache-Control'))->toContain('max-age=3600');
        assertMatchesContract($found, 'GET', '/v1/places/geocode');

        // A lookup that failed is an empty list the browser must not keep.
        $failed = $this->getJson('/api/v1/places/geocode?q='.urlencode('حلب'))->assertOk();
        expect($failed->json())->toBe(['data' => []])
            ->and((string) $failed->headers->get('Cache-Control'))->not->toContain('max-age=3600');
        assertMatchesContract($failed, 'GET', '/v1/places/geocode');
    });
});

describe('fake news', function () {
    it('documents the counters, read and after each write', function () {
        $answer = $this->postJson('/api/v1/fakenews/answer', ['claim_id' => 's01', 'answer' => true])->assertOk();
        expect($answer->json('data.claims.s01'))->toBe(['true' => 1, 'false' => 0])
            // the pre-envelope keys: removed with the previous-release keys
            ->and($answer->json('ok'))->toBeTrue()
            ->and($answer->json('stats'))->toBe($answer->json('data'));
        assertMatchesContract($answer, 'POST', '/v1/fakenews/answer');

        $result = $this->postJson('/api/v1/fakenews/result', ['score' => 8])->assertOk();
        expect($result->json('data.scores.8'))->toBe(1)
            ->and($result->json('data.average_score'))->toBe(8)
            // the pre-envelope keys: removed with the previous-release keys
            ->and($result->json('stats.total_runs'))->toBe(1);
        assertMatchesContract($result, 'POST', '/v1/fakenews/result');

        $stats = $this->getJson('/api/v1/fakenews/stats')->assertOk();
        expect($stats->json('data.total_runs'))->toBe(1)
            // the pre-envelope keys: removed with the previous-release keys
            ->and($stats->json('claims.s01'))->toBe(['true' => 1, 'false' => 0])
            ->and($stats->json('total_runs'))->toBe(1);
        assertMatchesContract($stats, 'GET', '/v1/fakenews/stats');
    });
});

describe('population atlas', function () {
    beforeEach(function () {
        PopulationDemographic::create([
            'data_type' => 'population', 'source_id' => 4, 'city_name' => 'Damascus',
            'value' => 2_500_000, 'source_url' => 'https://example.test/census', 'date' => '2024-01-31', 'note' => 'Governorate level',
        ]);
        PopulationRainfall::create(['pcode' => 'SY01', 'year' => 2023, 'rainfall' => 212.5, 'rainfall_avg' => 230.1]);

        // The readings as the climate service writes them, from a fixed
        // upstream answer, so the documented keys are the real ones.
        $city = PopulationEnvironmentalLog::create([
            'city_name' => 'Damascus', 'lat' => 33.51, 'lon' => 36.29, 'population_ref' => 2_500_000,
            'current_conditions' => [], 'forecast_summary' => [], 'climate_trends' => [],
            'air_quality' => [], 'drought_risk' => [], 'historical_summary' => [], 'last_updated_at' => now(),
        ]);
        // A city the weather source never answered for: every reading empty.
        PopulationEnvironmentalLog::create([
            'city_name' => 'Homs', 'lat' => 34.73, 'lon' => 36.71, 'population_ref' => null,
            'current_conditions' => [], 'forecast_summary' => [], 'climate_trends' => [],
            'air_quality' => [], 'drought_risk' => [], 'historical_summary' => [], 'last_updated_at' => now(),
        ]);

        $days = ['2023-01-01', '2023-07-01', '2024-01-01', '2024-07-01'];
        Http::fake([
            'archive-api.open-meteo.com/*' => Http::response(['daily' => [
                'time' => $days,
                'temperature_2m_max' => [12.1, 37.4, 11.0, 38.2],
                'temperature_2m_min' => [2.3, 19.8, 1.9, 21.0],
                'temperature_2m_mean' => [7.0, 28.9, 6.5, 30.1],
                'precipitation_sum' => [14.2, 0, 22.8, 0],
                'wind_speed_10m_max' => [18.4, 22.1, 30.6, 19.9],
                'surface_pressure_mean' => [938.2, 931.0, 940.1, 930.4],
            ]]),
            'api.open-meteo.com/*' => Http::response([
                'current' => [
                    'temperature_2m' => 21.4, 'apparent_temperature' => 20.1, 'relative_humidity_2m' => 43,
                    'precipitation' => 0, 'wind_speed_10m' => 7.2, 'wind_direction_10m' => 250,
                    'pressure_msl' => 1014.2, 'surface_pressure' => 935.6, 'cloud_cover' => 20, 'weather_code' => 2,
                ],
                'daily' => [
                    'temperature_2m_max' => [24.0, 25.5], 'temperature_2m_min' => [11.2, 12.0], 'precipitation_sum' => [0, 1.4],
                ],
            ]),
        ]);
        app(SyriaClimateService::class)->processCity($city);
        Cache::flush();
    });

    it('documents the master data, beside the keys the previous client reads', function () {
        $res = $this->getJson('/api/v1/atlas')->assertOk();

        expect($res->json('data.groups.population.0.cities'))->toBe(['Damascus' => 2_500_000])
            ->and($res->json('data.groups.environmental.0'))->toBe(['source_id' => 1, 'cities' => ['Damascus' => 1, 'Homs' => 1]])
            ->and($res->json('data.rainfall_data.SY01.0.year'))->toBe(2023)
            // the pre-envelope keys: removed with the previous-release keys
            ->and($res->json('groups'))->toBe($res->json('data.groups'))
            ->and($res->json('rainfall_data'))->toBe($res->json('data.rainfall_data'));
        assertMatchesContract($res, 'GET', '/v1/atlas');
    });

    it('documents the environmental report, an unanswered city included', function () {
        $res = $this->getJson('/api/v1/atlas/environment')->assertOk();

        expect($res->json('data.cities.Damascus.current_conditions.temperature_celsius'))->toBe(21.4)
            ->and($res->json('data.cities.Damascus.air_quality.factors'))->toHaveKeys(['wind_speed_m_s', 'humidity_percent', 'cloud_cover_percent', 'pressure_msl_hpa'])
            ->and($res->json('data.cities.Damascus.drought_risk.drought_risk'))->toBeString()
            ->and($res->json('data.metadata.cities_analyzed'))->toBe(2)
            // an empty reading is an object, like a filled one
            ->and($res->getContent())->toContain('"current_conditions":{}')
            // the pre-envelope keys: removed with the previous-release keys
            ->and($res->json('cities'))->toBe($res->json('data.cities'))
            ->and($res->json('metadata.country'))->toBe('Syria')
            ->and($res->json('summary'))->toBe($res->json('data.summary'))
            ->and($res->json('country_level'))->toBe($res->json('data.country_level'));
        assertMatchesContract($res, 'GET', '/v1/atlas/environment');
    });

    it('answers the previous client\'s paths with the same keys, and an empty atlas with objects', function () {
        $old = $this->getJson('/api/population/master')->assertOk();
        expect($old->json('groups.population.0.source_id'))->toBe(4)
            ->and($old->json('rainfall_data.SY01'))->toHaveCount(1);
        expect($this->getJson('/api/population/env-report')->assertOk()->json('cities.Damascus.population'))->toBe(2_500_000);

        PopulationDemographic::query()->delete();
        PopulationRainfall::query()->delete();
        PopulationEnvironmentalLog::query()->delete();
        Cache::flush();

        $empty = $this->getJson('/api/v1/atlas')->assertOk();
        expect($empty->getContent())->toContain('"data":{"groups":{},"rainfall_data":{}}');
        assertMatchesContract($empty, 'GET', '/v1/atlas');
        assertMatchesContract($this->getJson('/api/v1/atlas/environment')->assertOk(), 'GET', '/v1/atlas/environment');
    });
});

describe('compass', function () {
    it('documents the aggregate, with runs and without', function () {
        $empty = $this->getJson('/api/v1/compass/stats')->assertOk();
        expect($empty->json('data.stats.total'))->toBe(0)
            ->and($empty->getContent())->toContain('"questions":{}');
        assertMatchesContract($empty, 'GET', '/v1/compass/stats');

        compassRun();
        compassRun(['version' => 'full']);
        Cache::flush();

        $res = $this->getJson('/api/v1/compass/stats')->assertOk();
        expect($res->json('data.stats.total'))->toBe(2)
            ->and($res->json('data.stats.bySpectrum.all'))->not->toBeEmpty()
            ->and($res->json('data.stats.questions'))->not->toBeEmpty();
        assertMatchesContract($res, 'GET', '/v1/compass/stats');
    });
});

describe('app icon', function () {
    it('documents a found icon and a miss', function () {
        Http::fake([
            'itunes.apple.com/lookup?id=1*' => Http::response(['results' => [['artworkUrl512' => 'https://cdn.example/icon.png']]]),
            'itunes.apple.com/*' => Http::response(['results' => []]),
        ]);

        $found = $this->getJson('/api/v1/app-icon?store=apple&id=123456789')->assertOk();
        expect($found->json('data.icon'))->toBe('https://cdn.example/icon.png')
            // the pre-envelope key: removed with the previous-release keys
            ->and($found->json('icon'))->toBe('https://cdn.example/icon.png');
        assertMatchesContract($found, 'GET', '/v1/app-icon');

        $miss = $this->getJson('/api/v1/app-icon?store=apple&id=999')->assertOk();
        expect($miss->json('data'))->toBe(['icon' => null]);
        assertMatchesContract($miss, 'GET', '/v1/app-icon');
    });
});

describe('maps', function () {
    it('answers the place and hotel pins as bare GeoJSON, as documented', function () {
        Place::factory()->approved()->create(['name' => 'قلعة حلب']);

        $places = $this->getJson('/api/v1/places/map')->assertOk();
        expect($places->json('type'))->toBe('FeatureCollection')
            ->and($places->json('features.0.geometry.type'))->toBe('Point')
            ->and($places->json('data'))->toBeNull()
            ->and($places->headers->get('ETag'))->not->toBeNull();
        assertMatchesContract($places, 'GET', '/v1/places/map');

        $hotels = $this->getJson('/api/v1/hotels/map')->assertOk();
        expect($hotels->json('type'))->toBe('FeatureCollection')
            ->and($hotels->json('data'))->toBeNull()
            ->and($hotels->headers->get('ETag'))->not->toBeNull();
        assertMatchesContract($hotels, 'GET', '/v1/hotels/map');
    });
});

describe('guess who', function () {
    beforeEach(function () {
        config([
            'broadcasting.connections.reverb.secret' => 'test-secret',
            'broadcasting.connections.reverb.key' => 'test-key',
        ]);
        $this->category = GuessWhoCategory::create(['name_ar' => 'فئة', 'name_en' => 'Category', 'slug' => 'cat-'.Str::random(8), 'is_active' => true]);
        foreach (range(1, 12) as $i) {
            GuessWhoCharacter::create(['category_id' => $this->category->id, 'name_ar' => 'شخصية '.$i, 'name_en' => 'Character '.$i, 'image_path' => 'img/'.$i.'.png', 'is_active' => true]);
        }
    });

    it('documents a whole game: open, join, move, state, and the socket authorization', function () {
        $created = $this->postJson('/api/v1/guesswho/rooms', ['category_id' => (string) $this->category->id, 'player_session' => 'contract-A'])->assertCreated();
        $code = $created->json('data.room_code');
        // the pre-envelope key: removed with the previous-release keys
        expect($code)->toBeString()->and($created->json('room_code'))->toBe($code);
        assertMatchesContract($created, 'POST', '/v1/guesswho/rooms');

        $joined = $this->postJson("/api/v1/guesswho/rooms/{$code}/join", ['player_session' => 'contract-B'])->assertOk();
        expect($joined->json('data'))->toBe(['role' => 'player_2'])
            // the pre-envelope keys: removed with the previous-release keys
            ->and($joined->json('status'))->toBe('joined')
            ->and($joined->json('role'))->toBe('player_2');
        assertMatchesContract($joined, 'POST', '/v1/guesswho/rooms/{roomCode}/join');

        $room = GuessWhoGame::where('room_code', $code)->firstOrFail();
        $this->postJson("/api/v1/guesswho/rooms/{$code}/actions", [
            'sender_session' => 'contract-A', 'action' => 'select_ready', 'payload' => ['id' => $room->character_ids[0]],
        ])->assertOk();
        $moved = $this->postJson("/api/v1/guesswho/rooms/{$code}/actions", [
            'sender_session' => 'contract-B', 'action' => 'select_ready', 'payload' => ['id' => $room->character_ids[1]],
        ])->assertOk();
        expect($moved->json('data'))->toBe(['turn' => 'player_1', 'status' => 'playing', 'winner' => null])
            // the pre-envelope keys: removed with the previous-release keys
            ->and($moved->json('status'))->toBe('ok')
            ->and($moved->json('state'))->toBe($moved->json('data'));
        assertMatchesContract($moved, 'POST', '/v1/guesswho/rooms/{roomCode}/actions');

        $state = $this->getJson("/api/v1/guesswho/rooms/{$code}/state?sender_session=contract-A")->assertOk();
        expect($state->json('data.self'))->toBe('player_1')
            ->and($state->json('data.myCharacterId'))->toBe($room->character_ids[0])
            // the pre-envelope keys: removed with the previous-release keys
            ->and($state->json('self'))->toBe('player_1')
            ->and($state->json('turn'))->toBe('player_1')
            ->and($state->json('myCharacterId'))->toBe($room->character_ids[0]);
        assertMatchesContract($state, 'GET', '/v1/guesswho/rooms/{roomCode}/state');

        // The Pusher protocol's own body, never enveloped.
        $auth = $this->withHeader('X-Guess-Who-Session-ID', 'contract-A')
            ->postJson('/api/v1/guesswho/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "presence-guesswho.{$code}"])->assertOk();
        expect(array_keys($auth->json()))->toBe(['auth', 'channel_data']);
        assertMatchesContract($auth, 'POST', '/v1/guesswho/broadcasting/auth');
    });

    it('still answers the earlier release\'s room paths with the keys it reads', function () {
        $created = $this->postJson('/guesswho/rooms', ['category_id' => (string) $this->category->id, 'player_session' => 'old-session-A'])->assertSuccessful();
        $code = $created->json('room_code');
        expect($code)->toBeString();

        $this->postJson("/guesswho/room/{$code}/join", ['player_session' => 'old-session-B'])
            ->assertOk()->assertJsonPath('status', 'joined')->assertJsonPath('role', 'player_2');
        $this->getJson("/guesswho/room/{$code}/state?sender_session=old-session-A")
            ->assertOk()->assertJsonPath('self', 'player_1')->assertJsonPath('status', 'selecting');
    });
});
