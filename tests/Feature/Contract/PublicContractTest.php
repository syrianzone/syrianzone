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
use App\Models\Recipe;
use App\Models\Stop;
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
| counters, the empty atlas, the compass aggregate, the store icon lookup
| and the Guess Who room endpoints: each is called with data that fills every
| part of its shape, and its real body is validated against the schema
| docs/reference/openapi.json documents (tests/Support/Contract.php).
|
| Each endpoint that moved to the envelope here also asserts that its
| pre-envelope keys are gone.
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
        Recipe::create([
            'name' => 'فتة الشام',
            'slug' => 'fattet-al-sham',
            'difficulty' => 'متوسطة',
            'steps' => [['name' => null, 'items' => ['جهّز الفتة']]],
            'status' => Recipe::STATUS_APPROVED,
            'approved_at' => now(),
        ]);

        $res = $this->getJson('/api/v1/search/global?q='.urlencode('الشام'))->assertOk();

        foreach (['routes', 'places', 'phonebook', 'officials', 'govapps', 'govtcvs', 'recipes'] as $module) {
            expect($res->json("data.{$module}"))->toHaveCount(1, $module)
                ->and($res->json())->not->toHaveKey($module);
        }
        assertMatchesContract($res, 'GET', '/v1/search/global');

        // Too short to search: the same shape, every module empty.
        $short = $this->getJson('/api/v1/search/global?q=a')->assertOk();
        expect($short->json('data'))->toBe(['routes' => [], 'places' => [], 'phonebook' => [], 'officials' => [], 'govapps' => [], 'govtcvs' => [], 'recipes' => []]);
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
            ->and($answer->json())->not->toHaveKey('ok')
            ->and($answer->json())->not->toHaveKey('stats');
        assertMatchesContract($answer, 'POST', '/v1/fakenews/answer');

        $result = $this->postJson('/api/v1/fakenews/result', ['score' => 8])->assertOk();
        expect($result->json('data.scores.8'))->toBe(1)
            ->and($result->json('data.average_score'))->toBe(8)
            ->and($result->json())->not->toHaveKey('stats');
        assertMatchesContract($result, 'POST', '/v1/fakenews/result');

        $stats = $this->getJson('/api/v1/fakenews/stats')->assertOk();
        expect($stats->json('data.total_runs'))->toBe(1)
            ->and($stats->json())->not->toHaveKey('claims')
            ->and($stats->json())->not->toHaveKey('total_runs');
        assertMatchesContract($stats, 'GET', '/v1/fakenews/stats');
    });
});

describe('aman', function () {
    it('documents the counters, read and after each write', function () {
        $answer = $this->postJson('/api/v1/aman/answer', ['item_id' => 'r01', 'outcome' => 'safe'])->assertOk();
        expect($answer->json('data.items.r01'))->toBe(['safe' => 1, 'trapped' => 0])
            ->and($answer->json())->not->toHaveKey('ok')
            ->and($answer->json())->not->toHaveKey('stats');
        assertMatchesContract($answer, 'POST', '/v1/aman/answer');

        $result = $this->postJson('/api/v1/aman/result', ['score' => 6])->assertOk();
        expect($result->json('data.simulator_scores.6'))->toBe(1)
            ->and($result->json('data.average_score'))->toBe(6)
            ->and($result->json())->not->toHaveKey('stats');
        assertMatchesContract($result, 'POST', '/v1/aman/result');

        $stats = $this->getJson('/api/v1/aman/stats')->assertOk();
        expect($stats->json('data.total_runs'))->toBe(1)
            ->and($stats->json())->not->toHaveKey('items')
            ->and($stats->json())->not->toHaveKey('total_runs');
        assertMatchesContract($stats, 'GET', '/v1/aman/stats');
    });
});

describe('atlas', function () {
    it('answers an empty atlas with objects, before anything is imported', function () {
        $empty = $this->getJson('/api/v1/atlas')->assertOk();

        expect($empty->getContent())->toContain('"values":{}')->toContain('"estimated":{}');
        assertMatchesContract($empty, 'GET', '/v1/atlas');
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
            ->and($found->json())->not->toHaveKey('icon');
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
        expect($code)->toBeString()->and($created->json())->not->toHaveKey('room_code');
        assertMatchesContract($created, 'POST', '/v1/guesswho/rooms');

        $joined = $this->postJson("/api/v1/guesswho/rooms/{$code}/join", ['player_session' => 'contract-B'])->assertOk();
        expect($joined->json('data'))->toBe(['role' => 'player_2'])
            ->and($joined->json())->not->toHaveKey('status')
            ->and($joined->json())->not->toHaveKey('role');
        assertMatchesContract($joined, 'POST', '/v1/guesswho/rooms/{roomCode}/join');

        $room = GuessWhoGame::where('room_code', $code)->firstOrFail();
        $this->postJson("/api/v1/guesswho/rooms/{$code}/actions", [
            'sender_session' => 'contract-A', 'action' => 'select_ready', 'payload' => ['id' => $room->character_ids[0]],
        ])->assertOk();
        $moved = $this->postJson("/api/v1/guesswho/rooms/{$code}/actions", [
            'sender_session' => 'contract-B', 'action' => 'select_ready', 'payload' => ['id' => $room->character_ids[1]],
        ])->assertOk();
        expect($moved->json('data'))->toBe(['turn' => 'player_1', 'status' => 'playing', 'winner' => null])
            ->and($moved->json())->not->toHaveKey('status')
            ->and($moved->json())->not->toHaveKey('state');
        assertMatchesContract($moved, 'POST', '/v1/guesswho/rooms/{roomCode}/actions');

        $state = $this->getJson("/api/v1/guesswho/rooms/{$code}/state?sender_session=contract-A")->assertOk();
        expect($state->json('data.self'))->toBe('player_1')
            ->and($state->json('data.myCharacterId'))->toBe($room->character_ids[0])
            ->and($state->json())->not->toHaveKey('self')
            ->and($state->json())->not->toHaveKey('turn')
            ->and($state->json())->not->toHaveKey('myCharacterId');
        assertMatchesContract($state, 'GET', '/v1/guesswho/rooms/{roomCode}/state');

        // The Pusher protocol's own body, never enveloped.
        $auth = $this->withHeader('X-Guess-Who-Session-ID', 'contract-A')
            ->postJson('/api/v1/guesswho/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "presence-guesswho.{$code}"])->assertOk();
        expect(array_keys($auth->json()))->toBe(['auth', 'channel_data']);
        assertMatchesContract($auth, 'POST', '/v1/guesswho/broadcasting/auth');
    });
});
