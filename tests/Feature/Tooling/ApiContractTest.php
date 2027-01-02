<?php

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\CompassFigure;
use App\Models\CompassPersona;
use App\Models\EmergencyAlert;
use App\Models\GovtOfficeSlot;
use App\Models\GovtOfficial;
use App\Models\JobListing;
use App\Models\Place;
use App\Models\Poll;
use App\Models\Promise;
use App\Models\PromiseSpeaker;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Atlas\Import\RainfallImporter;
use App\Services\GovWeb\GovWebService;
use App\Services\Promises\PromiseEditor;
use App\Support\Auth\Actor;
use App\Support\Facts;
use Database\Seeders\AbroadSeeder;
use Database\Seeders\CrossingSeeder;
use Database\Seeders\GovAppsSeeder;
use Database\Seeders\HouseMembers2026Seeder;
use Database\Seeders\PhonebookSeeder;
use Database\Seeders\SyOfficialSeeder;
use Database\Seeders\SyrianSiteSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| Real responses match the documented contract
|--------------------------------------------------------------------------
|
| Each public endpoint that answers in the {data, included?, meta?}
| envelope is called with realistic data, and its body is validated against
| the schema docs/reference/openapi.json documents for it (see
| tests/Support/Contract.php). A module joins this list in the PR that moves
| its public API to the envelope.
|
*/

describe('GovtCvs', function () {
    beforeEach(function () {
        // Two officials in one single-seat slot, so each tenure has a
        // predecessor or a successor; a CV entry and languages, so every
        // part of an official's detail has something to check.
        $slot = GovtOfficeSlot::create([
            'slug' => 'minister-of-finance', 'title_ar' => 'وزير المالية', 'institution_name_ar' => 'وزارة المالية',
            'tier' => 'minister', 'is_single_seat' => true, 'status' => 'active',
        ]);
        $official = GovtOfficial::create([
            'slug' => 'contract-official', 'full_name_ar' => 'مسؤول', 'display_name_ar' => 'مسؤول',
            'publish_status' => 'published', 'office_status' => 'in_office', 'highest_tier' => 'minister',
            'languages' => ['العربية', 'الإنكليزية'], 'published_at' => now(),
        ]);
        $previous = GovtOfficial::create([
            'slug' => 'previous-official', 'full_name_ar' => 'مسؤول سابق', 'display_name_ar' => 'مسؤول سابق',
            'publish_status' => 'published', 'office_status' => 'out_of_office', 'highest_tier' => 'minister', 'published_at' => now(),
        ]);
        $admin = $this->actingAs(User::factory()->superadmin()->create());

        $admin->postJson("/api/v1/admin/govtcvs/officials/{$previous->id}/tenures", [
            'office_slot_id' => $slot->id, 'role_title_ar' => 'وزير المالية', 'tier' => 'minister',
            'status' => 'current', 'started_at' => '2024-12-20',
        ])->assertCreated();
        $admin->postJson("/api/v1/admin/govtcvs/officials/{$official->id}/tenures", [
            'office_slot_id' => $slot->id, 'role_title_ar' => 'وزير المالية', 'tier' => 'minister',
            'status' => 'current', 'started_at' => '2025-03-29', 'auto_close_incumbent' => true,
        ])->assertCreated();
        $admin->postJson("/api/v1/admin/govtcvs/officials/{$official->id}/cv-entries", [
            'section' => 'education', 'title_ar' => 'إجازة في الاقتصاد', 'organization_ar' => 'جامعة دمشق', 'start_year' => 2001, 'end_year' => 2005,
        ])->assertCreated();
        app('auth')->forgetGuards();
    });

    it('documents each public response', function (string $url, string $path) {
        assertMatchesContract($this->getJson($url)->assertOk(), 'GET', $path);
    })->with([
        'directory' => ['/api/v1/govtcvs', '/v1/govtcvs'],
        'movements' => ['/api/v1/govtcvs/movements', '/v1/govtcvs/movements'],
        'options' => ['/api/v1/govtcvs/options', '/v1/govtcvs/options'],
        'official' => ['/api/v1/govtcvs/contract-official', '/v1/govtcvs/{slug}'],
    ]);

    it('checks an official with a predecessor, a CV entry and languages', function () {
        // Guards the fixture: without these, those parts of the shape go unchecked.
        $detail = $this->getJson('/api/v1/govtcvs/contract-official')->assertOk();

        expect($detail->json('data.tenures.0.predecessor.official_slug'))->toBe('previous-official')
            ->and($detail->json('data.cv_sections.0.entries'))->toHaveCount(1)
            ->and($detail->json('data.languages'))->toBe(['العربية', 'الإنكليزية']);
    });
});

describe('Chess', function () {
    it('documents a whole online game: handle, lobby, join, moves, a draw offer, a finish, the leaderboard and a profile', function () {
        $white = User::factory()->create();
        $black = User::factory()->create();

        assertMatchesContract($this->actingAs($white, 'sanctum')->getJson('/api/v1/chess/me')->assertOk(), 'GET', '/v1/chess/me');
        assertMatchesContract($this->actingAs($white, 'sanctum')->putJson('/api/v1/chess/me', ['handle' => 'فارس'])->assertOk(), 'PUT', '/v1/chess/me');
        $this->actingAs($black, 'sanctum')->putJson('/api/v1/chess/me', ['handle' => 'knight'])->assertOk();

        $created = $this->actingAs($white, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz', 'colour' => 'white'])->assertCreated();
        assertMatchesContract($created, 'POST', '/v1/chess/games');
        $code = $created->json('data.code');
        assertMatchesContract($this->getJson('/api/v1/chess/games')->assertOk(), 'GET', '/v1/chess/games');

        assertMatchesContract($this->actingAs($black, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertOk(), 'POST', '/v1/chess/games/{code}/join');
        assertMatchesContract($this->actingAs($white, 'sanctum')->postJson("/api/v1/chess/games/{$code}/reactions", ['reaction' => 'good_luck'])->assertCreated(), 'POST', '/v1/chess/games/{code}/reactions');
        assertMatchesContract($this->actingAs($black, 'sanctum')->getJson("/api/v1/chess/games/{$code}/reactions")->assertOk(), 'GET', '/v1/chess/games/{code}/reactions');
        foreach (['e2e4', 'e7e5', 'g1f3'] as $ply => $move) {
            $moved = $this->actingAs($ply % 2 === 0 ? $white : $black, 'sanctum')
                ->postJson("/api/v1/chess/games/{$code}/moves", ['move' => $move, 'ply' => $ply])->assertOk();
            assertMatchesContract($moved, 'POST', '/v1/chess/games/{code}/moves');
        }
        assertMatchesContract($this->actingAs($white, 'sanctum')->getJson('/api/v1/chess/me')->assertOk(), 'GET', '/v1/chess/me');
        assertMatchesContract($this->actingAs($white, 'sanctum')->postJson("/api/v1/chess/games/{$code}/draw", ['action' => 'offer'])->assertOk(), 'POST', '/v1/chess/games/{code}/draw');

        $resigned = $this->actingAs($black, 'sanctum')->postJson("/api/v1/chess/games/{$code}/resign")->assertOk();
        expect($resigned->json('data.rating_change'))->not->toBeNull();
        assertMatchesContract($resigned, 'POST', '/v1/chess/games/{code}/resign');
        assertMatchesContract($this->getJson("/api/v1/chess/games/{$code}")->assertOk(), 'GET', '/v1/chess/games/{code}');
        assertMatchesContract($this->getJson('/api/v1/chess/leaderboard')->assertOk(), 'GET', '/v1/chess/leaderboard');
        assertMatchesContract($this->getJson('/api/v1/chess/players/knight')->assertOk(), 'GET', '/v1/chess/players/{handle}');

        $waiting = $this->actingAs($white, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])->json('data.code');
        assertMatchesContract($this->actingAs($white, 'sanctum')->postJson("/api/v1/chess/games/{$waiting}/cancel")->assertOk(), 'POST', '/v1/chess/games/{code}/cancel');
    });
});

describe('Arbaa', function () {
    it('documents a whole online game: handle, lobby, join, moves, a finish, the leaderboard and a profile', function () {
        $one = User::factory()->create();
        $two = User::factory()->create();

        assertMatchesContract($this->actingAs($one, 'sanctum')->getJson('/api/v1/arbaa/me')->assertOk(), 'GET', '/v1/arbaa/me');
        assertMatchesContract($this->actingAs($one, 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => 'صقر'])->assertOk(), 'PUT', '/v1/arbaa/me');
        $this->actingAs($two, 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => 'falcon'])->assertOk();

        $created = $this->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->assertCreated();
        assertMatchesContract($created, 'POST', '/v1/arbaa/games');
        $code = $created->json('data.code');
        assertMatchesContract($this->getJson('/api/v1/arbaa/games')->assertOk(), 'GET', '/v1/arbaa/games');

        assertMatchesContract($this->actingAs($two, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")->assertOk(), 'POST', '/v1/arbaa/games/{code}/join');
        foreach (str_split('121213') as $ply => $digit) {
            $moved = $this->actingAs($ply % 2 === 0 ? $one : $two, 'sanctum')
                ->postJson("/api/v1/arbaa/games/{$code}/moves", ['column' => (int) $digit - 1, 'ply' => $ply])->assertOk();
            assertMatchesContract($moved, 'POST', '/v1/arbaa/games/{code}/moves');
        }
        assertMatchesContract($this->actingAs($one, 'sanctum')->getJson('/api/v1/arbaa/me')->assertOk(), 'GET', '/v1/arbaa/me');

        // A won game: the winning line and the rating change are filled.
        $won = $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/moves", ['column' => 0, 'ply' => 6])->assertOk();
        expect($won->json('data.winning_line'))->not->toBeEmpty()->and($won->json('data.rating_change'))->not->toBeNull();
        assertMatchesContract($won, 'POST', '/v1/arbaa/games/{code}/moves');
        assertMatchesContract($this->getJson("/api/v1/arbaa/games/{$code}")->assertOk(), 'GET', '/v1/arbaa/games/{code}');

        $resignable = $this->actingAs($two, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'daily'])->json('data.code');
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$resignable}/join")->assertOk();
        assertMatchesContract($this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$resignable}/resign")->assertOk(), 'POST', '/v1/arbaa/games/{code}/resign');

        $cancellable = $this->actingAs($two, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');
        assertMatchesContract($this->actingAs($two, 'sanctum')->postJson("/api/v1/arbaa/games/{$cancellable}/cancel")->assertOk(), 'POST', '/v1/arbaa/games/{code}/cancel');

        app('auth')->forgetGuards();
        $board = $this->getJson('/api/v1/arbaa/leaderboard')->assertOk();
        expect($board->json('data'))->toHaveCount(2);
        assertMatchesContract($board, 'GET', '/v1/arbaa/leaderboard');
        $profile = $this->getJson('/api/v1/arbaa/players/falcon')->assertOk();
        expect($profile->json('data.recent'))->toHaveCount(2);
        assertMatchesContract($profile, 'GET', '/v1/arbaa/players/{handle}');
    });
});

describe('Promises', function () {
    it('documents the public reads', function (string $url, string $path) {
        $promise = Promise::factory()->published()->create();
        // A sourced verdict and a note, so the detail's sources and update
        // log have rows for their item schemas to be checked against.
        $editor = app(PromiseEditor::class);
        $editor->changeStatus(Actor::system(), $promise, 'in_progress', ['happened_on' => now()->format('Y-m-d'), 'source_url' => 'https://example.com/v']);
        $editor->addUpdate(Actor::system(), $promise, ['type' => 'note', 'happened_on' => now()->format('Y-m-d'), 'body' => 'ملاحظة']);
        $url = str_replace('{number}', (string) $promise->number, $url);

        $res = $this->getJson($url)->assertOk();

        expect($res->json('data'))->not->toBeEmpty();
        if ($path === '/v1/promises/{number}') {
            expect($res->json('data.sources'))->not->toBeEmpty()->and($res->json('data.updates'))->toHaveCount(2);
        }
        assertMatchesContract($res, 'GET', $path);
    })->with([
        'list' => ['/api/v1/promises', '/v1/promises'],
        'options' => ['/api/v1/promises/options', '/v1/promises/options'],
        'one promise' => ['/api/v1/promises/{number}', '/v1/promises/{number}'],
    ]);

    it('documents the vote tally', function () {
        $promise = Promise::factory()->published()->create();
        $res = $this->postJson("/api/v1/promises/{$promise->number}/vote", ['believes' => true, 'device_id' => 'dev-1'])->assertOk();

        assertMatchesContract($res, 'POST', '/v1/promises/{number}/vote');
    });

    it('documents speaker search', function () {
        PromiseSpeaker::factory()->create(['name' => 'سامر المعتمد']);
        $res = $this->getJson('/api/v1/promises/speakers?q='.urlencode('سامر'))->assertOk();

        expect($res->json('data'))->not->toBeEmpty();
        assertMatchesContract($res, 'GET', '/v1/promises/speakers');
    });

    it('documents a report and a suggestion', function () {
        $promise = Promise::factory()->published()->create();
        $user = User::factory()->create();

        assertMatchesContract($this->actingAs($user)->postJson("/api/v1/promises/{$promise->number}/reports", [
            'kind' => 'progress', 'body' => 'بدأ العمل في المشروع', 'source_url' => 'https://example.com/n',
        ])->assertCreated(), 'POST', '/v1/promises/{number}/reports');

        assertMatchesContract($this->actingAs($user)->postJson('/api/v1/promises', [
            'speaker_name' => 'متحدث رسمي جديد', 'title' => 'افتتاح الجسر قبل الشتاء',
            'quote' => 'سنفتتح الجسر قبل حلول الشتاء', 'statement_date' => '2025-09-01',
            'source_urls' => ['https://example.com/news/1'],
        ])->assertCreated(), 'POST', '/v1/promises');
    });
});

describe('Places', function () {
    beforeEach(function () {
        Storage::fake('public');
        $this->owner = User::factory()->create();
        $this->place = Place::factory()->approved()->create(['user_id' => $this->owner->id, 'lat' => 33.51, 'lng' => 36.29]);
        placePhoto($this->place->id, 0, 'a.jpg');
        placePhoto($this->place->id, 1, 'b.jpg');
    });

    it('documents the public reads', function (Closure $url, string $path) {
        $res = $this->getJson($url($this->place))->assertOk();

        expect($res->json('data'))->not->toBeEmpty();
        assertMatchesContract($res, 'GET', $path);
    })->with([
        'list' => [fn () => '/api/v1/places', '/v1/places'],
        'nearby' => [fn () => '/api/v1/places/nearby?lat=33.51&lng=36.29', '/v1/places/nearby'],
        'one place' => [fn (Place $p) => "/api/v1/places/{$p->id}", '/v1/places/{id}'],
        'photo wall' => [fn () => '/api/v1/places/photos', '/v1/places/photos'],
        'guides' => [fn () => '/api/v1/guides', '/v1/guides'],
    ]);

    it('documents geocoding, with results and without a key', function () {
        config(['services.google_places.key' => 'test-key']);
        Http::fake(['places.googleapis.com/*' => Http::response(['places' => [
            ['displayName' => ['text' => 'الجامع الأموي'], 'formattedAddress' => 'دمشق القديمة', 'location' => ['latitude' => 33.5116, 'longitude' => 36.3065]],
            ['displayName' => ['text' => ''], 'location' => ['latitude' => 1, 'longitude' => 2]],
        ]])]);

        $res = $this->getJson('/api/v1/places/geocode?q='.urlencode('الأموي'))->assertOk();

        expect($res->json('data'))->toBe([['name' => 'الجامع الأموي', 'address' => 'دمشق القديمة', 'lat' => 33.5116, 'lng' => 36.3065]]);
        assertMatchesContract($res, 'GET', '/v1/places/geocode');

        config(['services.google_places.key' => null]);
        assertMatchesContract($this->getJson('/api/v1/places/geocode?q='.urlencode('دمشق'))->assertOk(), 'GET', '/v1/places/geocode');
    });

    it('documents the owner\'s lists and writes', function () {
        $as = $this->actingAs($this->owner);
        $id = $this->place->id;
        $photoId = $this->place->photos()->first()->id;

        assertMatchesContract($as->getJson('/api/v1/my/places')->assertOk(), 'GET', '/v1/my/places');
        assertMatchesContract($as->postJson("/api/v1/places/{$id}/save")->assertOk(), 'POST', '/v1/places/{id}/save');
        assertMatchesContract($as->getJson('/api/v1/my/saves')->assertOk(), 'GET', '/v1/my/saves');
        assertMatchesContract($as->deleteJson("/api/v1/places/{$id}/save")->assertOk(), 'DELETE', '/v1/places/{id}/save');
        assertMatchesContract($as->postJson("/api/v1/my/place-photos/{$photoId}/rotate")->assertOk(), 'POST', '/v1/my/place-photos/{id}/rotate');
        assertMatchesContract($as->postJson("/api/v1/my/places/{$id}/photos", ['photo' => UploadedFile::fake()->image('c.jpg', 800, 600)])->assertCreated(), 'POST', '/v1/my/places/{id}/photos');
        assertMatchesContract($as->deleteJson("/api/v1/my/place-photos/{$photoId}")->assertOk(), 'DELETE', '/v1/my/place-photos/{id}');
        assertMatchesContract($as->patchJson("/api/v1/my/places/{$id}", ['name' => 'اسم جديد'])->assertOk(), 'PATCH', '/v1/my/places/{id}');
        assertMatchesContract($as->patchJson("/api/v1/my/places/{$id}/location", ['lat' => 33.52, 'lng' => 36.3])->assertOk(), 'PATCH', '/v1/my/places/{id}/location');

        $this->place->update(['status' => 'rejected']);
        assertMatchesContract($as->postJson("/api/v1/my/places/{$id}/resubmit")->assertOk(), 'POST', '/v1/my/places/{id}/resubmit');

        assertMatchesContract($as->post('/api/v1/places', [
            'name' => 'مقهى النوفرة', 'category' => 'cultural',
            'description' => 'مقهى تاريخي قديم في دمشق القديمة قرب الجامع الأموي',
            'lat' => 33.5104, 'lng' => 36.2913,
            'photos' => [UploadedFile::fake()->image('n.jpg', 800, 600)],
        ], ['Accept' => 'application/json'])->assertCreated(), 'POST', '/v1/places');
    });

    it('documents a report', function () {
        $res = $this->actingAs(User::factory()->create())
            ->postJson("/api/v1/places/{$this->place->id}/report", ['reason' => 'spam'])
            ->assertCreated();

        assertMatchesContract($res, 'POST', '/v1/places/{id}/report');
    });
});

describe('Transit', function () {
    beforeEach(function () {
        // SQLite has no spatial functions: geometry is stored as GeoJSON text
        // and ST_AsGeoJSON passes it through, as the transit tests do.
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);

        seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
        $this->route = transitRoute('route-homs-1', 'homs', ['name_ar' => 'خط الساعة', 'status' => 'published']);
        DB::table('route_geometries')->insert([
            'route_id' => $this->route->id,
            'geometry' => json_encode(['type' => 'LineString', 'coordinates' => [[36.70, 34.72], [36.74, 34.75]]]),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('stops')->insert([
            'id' => 'stop-homs-1', 'city_id' => 'homs', 'name_ar' => 'موقف الساعة',
            'geometry' => json_encode(['type' => 'Point', 'coordinates' => [36.72, 34.73]]),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('route_stop')->insert(['route_id' => $this->route->id, 'stop_id' => 'stop-homs-1', 'order' => 1, 'created_at' => now(), 'updated_at' => now()]);
    });

    it('documents the public reads', function (string $url, string $path) {
        $res = $this->getJson($url)->assertOk();

        expect($res->json('data'))->not->toBeEmpty();
        assertMatchesContract($res, 'GET', $path);
    })->with([
        'cities' => ['/api/v1/transit/cities', '/v1/transit/cities'],
        'a city\'s routes' => ['/api/v1/transit/cities/homs/routes', '/v1/transit/cities/{id}/routes'],
        'the map' => ['/api/v1/transit/cities/homs/map-data', '/v1/transit/cities/{id}/map-data'],
        'search' => ['/api/v1/transit/search?q='.urlencode('الساعة').'&city_id=homs', '/v1/transit/search'],
    ]);

    it('documents point-of-interest search', function () {
        Cache::flush();
        Http::preventStrayRequests();
        Http::fake(['photon.komoot.io*' => Http::response(['features' => [
            photonFeature('جامع الأموي', 'place_of_worship', 36.29, 33.51),
            photonFeature('مقهى الروضة', 'cafe', 36.28, 33.52),
            photonFeature('مطعم بيت ورد', 'restaurant', 36.27, 33.53),
        ]], 200)]);

        $res = $this->getJson('/api/v1/transit/pois?q='.urlencode('جامع'))->assertOk();

        expect($res->json('data'))->toHaveCount(3)
            ->and($res->json())->not->toHaveKey('places');
        assertMatchesContract($res, 'GET', '/v1/transit/pois');
    });

    it('documents a contributor\'s studio drafts', function () {
        $as = $this->actingAs(User::factory()->create());
        $payload = [
            'city_id' => 'homs', 'name_ar' => 'خط مقترح',
            'geojson' => ['type' => 'FeatureCollection', 'features' => [
                ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.70, 34.72], [36.74, 34.75]]]],
            ]],
        ];

        $created = $as->postJson('/api/v1/transit/studio/routes', $payload)->assertCreated();
        // PHP stores the empty `{}` as `[]`; GeoJSON properties must still go out as an object.
        expect($created->getContent())->toContain('"properties":{}');
        assertMatchesContract($created, 'POST', '/v1/transit/studio/routes');
        $id = $created->json('data.id');

        assertMatchesContract($as->getJson("/api/v1/transit/studio/routes/{$id}")->assertOk(), 'GET', '/v1/transit/studio/routes/{id}');
        assertMatchesContract($as->putJson("/api/v1/transit/studio/routes/{$id}", ['name_ar' => 'خط مقترح معدّل'] + $payload)->assertOk(), 'PUT', '/v1/transit/studio/routes/{id}');
        assertMatchesContract($as->getJson('/api/v1/transit/studio/routes')->assertOk(), 'GET', '/v1/transit/studio/routes');
        assertMatchesContract($as->deleteJson("/api/v1/transit/studio/routes/{$id}")->assertOk(), 'DELETE', '/v1/transit/studio/routes/{id}');
    });

    it('documents a draft feature with null properties, and refuses properties that are not an object', function () {
        $as = $this->actingAs(User::factory()->create());
        $line = ['type' => 'LineString', 'coordinates' => [[36.70, 34.72], [36.74, 34.75]]];

        // GeoJSON allows null properties.
        $created = $as->postJson('/api/v1/transit/studio/routes', [
            'city_id' => 'homs', 'name_ar' => 'خط بلا خصائص',
            'geojson' => ['type' => 'FeatureCollection', 'features' => [['type' => 'Feature', 'properties' => null, 'geometry' => $line]]],
        ])->assertCreated();
        expect($created->json('data.geojson.features.0.properties'))->toBeNull();
        assertMatchesContract($created, 'POST', '/v1/transit/studio/routes');

        $as->postJson('/api/v1/transit/studio/routes', [
            'city_id' => 'homs', 'name_ar' => 'خط بخصائص نصية',
            'geojson' => ['type' => 'FeatureCollection', 'features' => [['type' => 'Feature', 'properties' => 'route', 'geometry' => $line]]],
        ])->assertUnprocessable()->assertJsonValidationErrors('geojson.features.0.properties');
    });

    it('documents a published route opened for editing in the studio', function () {
        $res = $this->actingAs(User::factory()->create())->getJson("/api/v1/transit/studio/routes/{$this->route->id}/from-route")->assertOk();

        expect($res->json('data.geojson.features'))->toBe([
            ['type' => 'Feature', 'properties' => ['type' => 'route'], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.7, 34.72], [36.74, 34.75]]]],
            ['type' => 'Feature', 'properties' => ['type' => 'stop', 'nameAr' => 'موقف الساعة', 'stopId' => 'stop-homs-1'], 'geometry' => ['type' => 'Point', 'coordinates' => [36.72, 34.73]]],
        ]);
        assertMatchesContract($res, 'GET', '/v1/transit/studio/routes/{routeId}/from-route');
    });
});

describe('Atlas', function () {
    beforeEach(function () {
        // The fixture atlas: Aleppo with two districts and Damascus, one DTM
        // round and three dekads of rain, so values, estimates and both
        // levels are all in the answer.
        Cache::flush();
        (new AdminDivisionsImporter(DATASET_FIXTURE))->import();
        (new DtmImporter(DATASET_FIXTURE))->import();
        (new RainfallImporter(DATASET_FIXTURE))->import();
    });

    it('documents each published response', function (string $url, string $path) {
        assertMatchesContract($this->getJson($url)->assertOk(), 'GET', $path);
    })->with([
        'atlas' => ['/api/v1/atlas', '/v1/atlas'],
        'one level' => ['/api/v1/atlas?level=district', '/v1/atlas'],
        'governorate' => ['/api/v1/atlas/units/gov:aleppo', '/v1/atlas/units/{unit}'],
        'history' => ['/api/v1/atlas/units/gov:aleppo/history', '/v1/atlas/units/{unit}/history'],
    ]);

    it('documents the live readings', function () {
        Http::preventStrayRequests();
        $count = count(Facts::governorates());
        Http::fake([
            'air-quality-api.open-meteo.com/*' => Http::response(array_fill(0, $count, [
                'utc_offset_seconds' => 10800,
                'current' => ['time' => '2026-12-10T22:00', 'us_aqi' => 33, 'pm2_5' => 6.5, 'pm10' => 7.5, 'dust' => 0.0],
            ])),
            'api.open-meteo.com/*' => Http::response(array_fill(0, $count, [
                'utc_offset_seconds' => 10800,
                'current' => [
                    'time' => '2026-12-10T22:45', 'temperature_2m' => 5.1, 'apparent_temperature' => 2.6, 'relative_humidity_2m' => 92,
                    'weather_code' => 1, 'wind_speed_10m' => 7.4, 'wind_direction_10m' => 256, 'is_day' => 0,
                ],
                'daily' => [
                    'time' => ['2026-12-10', '2026-12-11'], 'temperature_2m_max' => [13.2, 13.4], 'temperature_2m_min' => [0.8, 2.5],
                    'precipitation_sum' => [0.0, 1.2], 'weather_code' => [45, 3],
                ],
            ])),
        ]);

        assertMatchesContract($this->getJson('/api/v1/atlas/environment')->assertOk(), 'GET', '/v1/atlas/environment');
    });
});

describe('Abroad', function () {
    beforeEach(function () {
        // The committed directory: missions with channels, resources with and
        // without a country, internal links and a sensitive programme.
        (new AbroadSeeder)->run();
    });

    it('documents each public response', function (string $url, string $path) {
        assertMatchesContract($this->getJson($url)->assertOk(), 'GET', $path);
    })->with([
        'countries' => ['/api/v1/abroad/countries', '/v1/abroad/countries'],
        'country' => ['/api/v1/abroad/countries/germany', '/v1/abroad/countries/{slug}'],
        'resources' => ['/api/v1/abroad/resources', '/v1/abroad/resources'],
    ]);
});

describe('Account', function () {
    it('documents Google sign-in, the signed-in user, token refresh and the settings', function () {
        Config::set('services.google.client_id', 'web-client-id.apps.googleusercontent.com');
        Config::set('services.google.allowed_client_ids', ['web-client-id.apps.googleusercontent.com']);
        Http::fake(['https://oauth2.googleapis.com/tokeninfo?id_token=valid-id-token' => Http::response([
            'aud' => 'web-client-id.apps.googleusercontent.com', 'sub' => 'google-sub-1',
            'email' => 'contract@syrian.zone', 'email_verified' => 'true', 'name' => 'Contract User',
        ], 200)]);

        $signedIn = $this->postJson('/api/v1/auth/google/token', ['id_token' => 'valid-id-token', 'device_name' => 'contract'])->assertOk();
        assertMatchesContract($signedIn, 'POST', '/v1/auth/google/token');

        $token = $signedIn->json('data.token');
        $settings = [
            'theme' => 'dark', 'fontFamily' => 'system', 'showWeather' => true, 'customLat' => 33.51, 'muslimMethod' => 4,
            'prayerLog' => ['2026-11-29' => ['fajr' => true, 'dhuhr' => false]],
            'customLinks' => [['id' => 'l1', 'label' => 'رابط', 'url' => 'https://syrian.zone']],
        ];

        assertMatchesContract($this->withToken($token)->patchJson('/api/v1/user/settings', ['settings' => $settings])->assertOk(), 'PATCH', '/v1/user/settings');
        assertMatchesContract($this->withToken($token)->getJson('/api/v1/user')->assertOk(), 'GET', '/v1/user');
        assertMatchesContract($this->withToken($token)->getJson('/api/v1/user')->assertOk(), 'GET', '/v1/user');
        assertMatchesContract($this->withToken($token)->patchJson('/api/v1/account', ['name' => 'اسم جديد'])->assertOk(), 'PATCH', '/v1/account');
        assertMatchesContract($this->withToken($token)->postJson('/api/v1/auth/token/refresh')->assertOk(), 'POST', '/v1/auth/token/refresh');
    });
});

it('sends empty account settings as an object, never a list', function () {
    // No endpoint stores an empty map today; a hand-edited row still must not break the contract.
    $user = User::factory()->create(['settings' => []]);

    // The raw body, since a decoded PHP array cannot tell {} from [].
    $me = $this->actingAs($user, 'sanctum')->getJson('/api/v1/user')->assertOk();
    expect($me->getContent())->toContain('"settings":{}');
    assertMatchesContract($me, 'GET', '/v1/user');
});

it('stores and returns settings in their documented types, whatever the input spelling', function () {
    $user = User::factory()->create(['settings' => null]);

    $saved = $this->actingAs($user, 'sanctum')->patchJson('/api/v1/user/settings', ['settings' => [
        'showWeather' => '1', 'customLat' => '33.51', 'quranLastPage' => '42',
        'prayerLog' => ['2026-11-28' => [], '2026-11-29' => ['fajr' => '1', 'dhuhr' => 0], '2026-11-30' => null],
    ]])->assertOk();

    // The raw body, since a decoded PHP array cannot tell {} from [].
    $body = $saved->getContent();
    expect($body)->toContain('"showWeather":true')
        ->toContain('"customLat":33.51')
        ->toContain('"quranLastPage":42')
        ->toContain('"2026-11-28":{}')
        ->toContain('"2026-11-29":{"fajr":true,"dhuhr":false}')
        ->toContain('"2026-11-30":null');
    assertMatchesContract($saved, 'PATCH', '/v1/user/settings');

    // Stored typed, so every later read agrees.
    expect($user->fresh()->settings['showWeather'])->toBeTrue()
        ->and($user->fresh()->settings['quranLastPage'])->toBe(42);
    assertMatchesContract($this->actingAs($user, 'sanctum')->getJson('/api/v1/user')->assertOk(), 'GET', '/v1/user');
});

it('reads settings saved before the cast in their documented types', function () {
    $user = User::factory()->create(['settings' => ['showEvents' => '0', 'muslimLat' => '36.2', 'prayerLog' => []]]);

    $me = $this->actingAs($user, 'sanctum')->getJson('/api/v1/user')->assertOk();
    expect($me->getContent())->toContain('"showEvents":false')->toContain('"muslimLat":36.2')->toContain('"prayerLog":{}');
    assertMatchesContract($me, 'GET', '/v1/user');
});

describe('Jobs', function () {
    it('documents the public job directory', function () {
        JobListing::create([
            'slug' => 'contract-job-1',
            'origin' => JobListing::ORIGIN_SYNC,
            'source_key' => 'ssf',
            'external_id' => '1',
            'title' => 'مهندس برمجيات',
            'organization' => 'الصندوق السيادي السوري',
            'org_type' => 'government',
            'field' => 'it',
            'employment_type' => 'full_time',
            'governorate' => 'damascus',
            'is_remote' => false,
            'url' => 'https://recruitment.ssf.gov.sy/Jobs/Details/1',
            'deadline' => now()->addMonth()->format('Y-m-d'),
            'status' => JobListing::OPEN,
            'is_active' => true,
        ]);

        $res = $this->getJson('/api/v1/jobs')->assertOk();
        expect($res->json('data'))->not->toBeEmpty();
        assertMatchesContract($res, 'GET', '/v1/jobs');
    });
});

describe('GovWeb', function () {
    it('documents the index, rules catalogue and site detail', function () {
        $service = app(GovWebService::class);
        $site = $service->upsertSite(Actor::system(), null, [
            'slug' => 'contract-mohe',
            'name_ar' => 'وزارة التعليم العالي',
            'name_en' => 'Ministry of Higher Education',
            'url' => 'https://mohe.gov.sy',
            'category' => 'ministry',
            'ministry_slug' => 'higher-education',
        ]);
        $service->recordAudit(Actor::system(), $site, [
            'run_month' => '2026-12',
            'vantage' => 'external',
            'health_status' => 'up',
            'http_status' => 200,
            'final_url' => 'https://mohe.gov.sy/',
            'response_time_ms' => 350,
            'tls_valid' => true,
            'tls_expires_at' => '2027-06-01',
            'rule_results' => [
                ['rule_id' => 'id-gov-sy-domain', 'status' => 'pass', 'detail' => 'نطاق رسمي'],
            ],
        ]);

        assertMatchesContract($this->getJson('/api/v1/gov-web')->assertOk(), 'GET', '/v1/gov-web');
        assertMatchesContract($this->getJson('/api/v1/gov-web/rules')->assertOk(), 'GET', '/v1/gov-web/rules');
        assertMatchesContract($this->getJson('/api/v1/gov-web/contract-mohe')->assertOk(), 'GET', '/v1/gov-web/{slug}');
    });
});

describe('Polls', function () {
    it('documents the public poll reads and leaderboard', function () {
        $poll = Poll::factory()->create(['slug' => 'contract-poll', 'is_active' => true]);
        $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'is_default' => true]);
        Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id]);

        assertMatchesContract($this->getJson('/api/v1/polls')->assertOk(), 'GET', '/v1/polls');
        assertMatchesContract($this->getJson("/api/v1/polls/{$poll->slug}")->assertOk(), 'GET', '/v1/polls/{idOrSlug}');
        assertMatchesContract($this->getJson("/api/v1/polls/{$poll->slug}/candidates")->assertOk(), 'GET', '/v1/polls/{idOrSlug}/candidates');
        assertMatchesContract($this->getJson("/api/v1/polls/{$poll->slug}/scores")->assertOk(), 'GET', '/v1/polls/{idOrSlug}/scores');
        assertMatchesContract($this->getJson("/api/v1/polls/{$poll->slug}/leaderboard")->assertOk(), 'GET', '/v1/polls/{slug}/leaderboard');
    });
});

describe('Compass', function () {
    it('documents the public config and stats', function () {
        CompassFigure::create([
            'name' => 'شخصية افتراضية',
            'category' => 'civ',
            'align' => 'neutral',
            'positions' => ['econ' => 1.5, 'soc' => -0.5],
            'enabled' => true,
            'sort_order' => 1,
        ]);
        CompassPersona::create([
            'slug' => 'contract-persona',
            'name' => 'توجّه افتراضي',
            'icon' => 'compass',
            'short' => 'وصف مختصر',
            'stances' => ['موقف أول'],
            'factoid' => 'معلومة',
            'center' => ['econ' => 0, 'soc' => 0],
            'enabled' => true,
            'sort_order' => 1,
        ]);

        assertMatchesContract($this->getJson('/api/v1/compass/config')->assertOk(), 'GET', '/v1/compass/config');
        assertMatchesContract($this->getJson('/api/v1/compass/stats')->assertOk(), 'GET', '/v1/compass/stats');
    });
});

describe('Cards', function () {
    it('documents handle, lobby, table creation, show and cancel', function () {
        $host = User::factory()->create();

        assertMatchesContract($this->actingAs($host, 'sanctum')->getJson('/api/v1/cards/tarneeb/me')->assertOk(), 'GET', '/v1/cards/{game}/me');
        assertMatchesContract($this->actingAs($host, 'sanctum')->putJson('/api/v1/cards/tarneeb/me', ['handle' => 'طربوش'])->assertOk(), 'PUT', '/v1/cards/{game}/me');

        $created = $this->actingAs($host, 'sanctum')->postJson('/api/v1/cards/tarneeb/tables', [])->assertCreated();
        assertMatchesContract($created, 'POST', '/v1/cards/{game}/tables');
        $code = $created->json('data.code');

        assertMatchesContract($this->getJson('/api/v1/cards/tarneeb/tables')->assertOk(), 'GET', '/v1/cards/{game}/tables');
        assertMatchesContract($this->actingAs($host, 'sanctum')->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertOk(), 'GET', '/v1/cards/{game}/tables/{code}');
        assertMatchesContract($this->actingAs($host, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/cancel")->assertOk(), 'POST', '/v1/cards/{game}/tables/{code}/cancel');
    });
});

describe('Recipes', function () {
    it('documents the public recipe catalogue endpoints', function () {
        $city = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus', 'sort_order' => 1]);
        $tag = RecipeTag::create(['name' => 'شامي', 'slug' => 'shami', 'category' => 'cuisine', 'sort_order' => 1]);
        $ingredient = RecipeIngredient::create(['name' => 'بندورة', 'slug' => 'tomato']);
        $recipe = Recipe::create([
            'name' => 'شاكرية شامية',
            'slug' => 'contract-shakriyeh',
            'recipe_city_id' => $city->id,
            'difficulty' => 'متوسطة',
            'steps' => [['name' => null, 'items' => ['الخطوة الأولى']]],
            'status' => Recipe::STATUS_APPROVED,
            'approved_at' => now(),
        ]);
        RecipeIngredientItem::create([
            'recipe_id' => $recipe->id,
            'ingredient_id' => $ingredient->id,
            'amount' => '2',
            'unit' => 'حبة',
            'sort_order' => 0,
        ]);
        $recipe->tags()->sync([$tag->id]);

        assertMatchesContract($this->getJson('/api/v1/recipes')->assertOk(), 'GET', '/v1/recipes');
        assertMatchesContract($this->getJson('/api/v1/recipes/today')->assertOk(), 'GET', '/v1/recipes/today');
        assertMatchesContract($this->getJson('/api/v1/recipes/cities')->assertOk(), 'GET', '/v1/recipes/cities');
        assertMatchesContract($this->getJson('/api/v1/recipes/tags')->assertOk(), 'GET', '/v1/recipes/tags');
        assertMatchesContract($this->getJson('/api/v1/recipes/ingredients')->assertOk(), 'GET', '/v1/recipes/ingredients');
        assertMatchesContract($this->getJson('/api/v1/recipes/contract-shakriyeh')->assertOk(), 'GET', '/v1/recipes/{slug}');
    });
});

describe('Aman', function () {
    it('documents stats, answer recording and simulator result', function () {
        assertMatchesContract($this->getJson('/api/v1/aman/stats')->assertOk(), 'GET', '/v1/aman/stats');
        assertMatchesContract($this->postJson('/api/v1/aman/answer', ['item_id' => 'r01', 'outcome' => 'safe'])->assertOk(), 'POST', '/v1/aman/answer');
        assertMatchesContract($this->postJson('/api/v1/aman/result', ['score' => 6])->assertOk(), 'POST', '/v1/aman/result');
    });
});

describe('Directories', function () {
    it('documents phonebook, syofficial, govapps, sites, house, crossings, wildlife, ministries and governorates', function () {
        (new PhonebookSeeder)->run();
        (new SyOfficialSeeder)->run();
        (new GovAppsSeeder)->run();
        (new SyrianSiteSeeder)->run();
        (new HouseMembers2026Seeder)->run();
        (new CrossingSeeder)->run();

        assertMatchesContract($this->getJson('/api/v1/phonebook')->assertOk(), 'GET', '/v1/phonebook');
        assertMatchesContract($this->getJson('/api/v1/syofficial')->assertOk(), 'GET', '/v1/syofficial');

        $govapps = $this->getJson('/api/v1/govapps')->assertOk();
        assertMatchesContract($govapps, 'GET', '/v1/govapps');
        $govappId = $govapps->json('data.0.id');
        if ($govappId !== null) {
            assertMatchesContract($this->getJson("/api/v1/govapps/{$govappId}")->assertOk(), 'GET', '/v1/govapps/{id}');
        }

        $sites = $this->getJson('/api/v1/sites')->assertOk();
        assertMatchesContract($sites, 'GET', '/v1/sites');
        $siteSlug = $sites->json('data.0.slug');
        if ($siteSlug !== null) {
            assertMatchesContract($this->getJson("/api/v1/sites/{$siteSlug}")->assertOk(), 'GET', '/v1/sites/{slug}');
        }

        $house = $this->getJson('/api/v1/house/members')->assertOk();
        assertMatchesContract($house, 'GET', '/v1/house/members');
        $memberNumber = $house->json('data.0.member_number');
        if ($memberNumber !== null) {
            assertMatchesContract($this->getJson("/api/v1/house/members/{$memberNumber}")->assertOk(), 'GET', '/v1/house/members/{memberNumber}');
        }

        $crossings = $this->getJson('/api/v1/crossings')->assertOk();
        assertMatchesContract($crossings, 'GET', '/v1/crossings');
        $crossingSlug = $crossings->json('data.0.slug');
        if ($crossingSlug !== null) {
            assertMatchesContract($this->getJson("/api/v1/crossings/{$crossingSlug}")->assertOk(), 'GET', '/v1/crossings/{slug}');
        }

        $wildlife = $this->getJson('/api/v1/wildlife')->assertOk();
        assertMatchesContract($wildlife, 'GET', '/v1/wildlife');
        $wildlifeSlug = $wildlife->json('data.0.slug');
        if ($wildlifeSlug !== null) {
            assertMatchesContract($this->getJson("/api/v1/wildlife/{$wildlifeSlug}")->assertOk(), 'GET', '/v1/wildlife/{slug}');
        }

        $ministries = $this->getJson('/api/v1/ministries')->assertOk();
        assertMatchesContract($ministries, 'GET', '/v1/ministries');
        $ministrySlug = $ministries->json('data.0.slug');
        if ($ministrySlug !== null) {
            assertMatchesContract($this->getJson("/api/v1/ministries/{$ministrySlug}")->assertOk(), 'GET', '/v1/ministries/{slug}');
        }

        $governorates = $this->getJson('/api/v1/governorates')->assertOk();
        assertMatchesContract($governorates, 'GET', '/v1/governorates');
        $govId = $governorates->json('data.0.id');
        if ($govId !== null) {
            assertMatchesContract($this->getJson("/api/v1/governorates/{$govId}")->assertOk(), 'GET', '/v1/governorates/{id}');
        }
    });
});

describe('Platform Shell', function () {
    it('documents bootstrap, navigation and global search', function () {
        assertMatchesContract($this->getJson('/api/v1/bootstrap')->assertOk(), 'GET', '/v1/bootstrap');
        assertMatchesContract($this->getJson('/api/v1/navigation')->assertOk(), 'GET', '/v1/navigation');
        assertMatchesContract($this->getJson('/api/v1/search/global?q='.urlencode('دمشق'))->assertOk(), 'GET', '/v1/search/global');
    });
});

describe('EmergencyAlerts', function () {
    it('documents alerts index, active banner, and detail responses', function () {
        $alert = EmergencyAlert::query()->create([
            'slug' => '2026-12-29-contract1',
            'identifier' => 'urn:oid:2.49.0.1.760.1.2026.12.29.12.26.0',
            'chain_key' => 'urn:oid:2.49.0.1.760.1.2026.12.29.12.26.0',
            'is_latest_in_chain' => true,
            'sender' => 'mhews@med.gov.sy',
            'sender_name' => 'وزارة الطوارئ وإدارة الكوارث',
            'sent_at' => now()->subHour(),
            'status' => 'Actual',
            'msg_type' => 'Alert',
            'scope' => 'Public',
            'language' => 'ar',
            'category' => 'Met',
            'categories' => ['Met'],
            'event' => 'تنبيه جوي',
            'event_code' => 'OET-103',
            'response_types' => ['Prepare'],
            'urgency' => 'Expected',
            'severity' => 'Moderate',
            'certainty' => 'Likely',
            'audience' => 'الأهالي',
            'headline' => 'تنبيه جوي في دمشق',
            'description' => 'وصف رسمي للتحذير.',
            'instruction' => 'تعليمات السلامة.',
            'contact' => 'mhews@med.gov.sy',
            'effective_at' => now()->subHour(),
            'onset_at' => now()->subMinutes(30),
            'expires_at' => now()->addHours(6),
            'areas' => [['desc' => 'دمشق', 'polygon_count' => 1, 'circles' => [], 'geocodes' => []]],
            'geojson' => ['type' => 'FeatureCollection', 'features' => []],
            'governorates' => ['damascus'],
            'is_nationwide' => false,
            'area_summary' => 'دمشق',
            'centroid_lat' => 33.5138,
            'centroid_lng' => 36.2765,
            'bbox' => [36.2, 33.4, 36.4, 33.6],
            'source_web_url' => 'https://climweb.med.gov.sy/alert',
            'source_xml_url' => 'https://climweb.med.gov.sy/api/cap/test.xml',
        ]);

        assertMatchesContract($this->getJson('/api/v1/alerts')->assertOk(), 'GET', '/v1/alerts');
        assertMatchesContract($this->getJson('/api/v1/alerts/active')->assertOk(), 'GET', '/v1/alerts/active');
        assertMatchesContract($this->getJson("/api/v1/alerts/{$alert->slug}")->assertOk(), 'GET', '/v1/alerts/{slug}');
    });
});
