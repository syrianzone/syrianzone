<?php

use App\Models\GovtOfficial;
use App\Models\Poll;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/*
| Every endpoint answers on one canonical /api/v1 path. The older aliases are
| gone (no external consumers), and the last test here keeps them gone.
*/

test('transit reads answer under /api/v1/transit', function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }

    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
    Cache::forget('transit:cities:api');
    Cache::forget('transit:routes:homs');
    Cache::forget('transit:map-data:homs');

    $this->getJson('/api/v1/transit/cities')->assertOk()->assertJsonFragment(['id' => 'homs']);
    $this->getJson('/api/v1/transit/cities/homs/routes')->assertOk();
    $this->getJson('/api/v1/transit/cities/homs/map-data')->assertOk();
    $this->getJson('/api/v1/transit/search?q=')->assertOk()->assertJson(['data' => ['routes' => [], 'stops' => []]]);
});

test('/api/v1/transit/pois validates and serves POI search', function () {
    Http::fake([
        'photon.komoot.io/*' => Http::response([
            'features' => [photonFeature('جامع خالد بن الوليد', 'place_of_worship', 36.71, 34.73)],
        ], 200),
    ]);

    $this->getJson('/api/v1/transit/pois?q=ab')->assertStatus(422);

    expect($this->getJson('/api/v1/transit/pois?q='.urlencode('جامع'))->assertOk()->json('data'))->toHaveCount(1);
});

test('/api/v1/search/global serves cross-module results', function () {
    expect($this->getJson('/api/v1/search/global?q=a')->assertOk()->json('data'))
        ->toHaveKeys(['routes', 'places', 'phonebook', 'officials', 'govapps', 'govtcvs']);
});

test('global search returns published government officials by name, alias, and role while hiding drafts', function () {
    $published = GovtOfficial::create([
        'slug' => 'ahmad-rawwad-ramadan',
        'full_name_ar' => 'أحمد رواد رمضان',
        'display_name_ar' => 'رواد رمضان',
        'full_name_en' => 'Ahmad Rawwad Ramadan',
        'honorific_ar' => 'المهندس',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'published',
    ]);
    $published->aliases()->create(['alias_ar' => 'أحمد رمضان']);
    $published->tenures()->create([
        'role_title_ar' => 'وزير الاقتصاد والتجارة الخارجية',
        'institution_name_ar' => 'وزارة الاقتصاد والتجارة الخارجية',
        'tier' => 'minister',
        'status' => 'current',
        'started_at' => '2026-11-18',
    ]);

    GovtOfficial::create([
        'slug' => 'draft-minister',
        'full_name_ar' => 'رواد مسودة',
        'display_name_ar' => 'رواد مسودة',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
    ]);

    // Arabic name search
    $byName = $this->getJson('/api/v1/search/global?q='.urlencode('رواد'))->assertOk()->json('data');
    expect($byName['govtcvs'])->toHaveCount(1)
        ->and($byName['govtcvs'][0]['slug'])->toBe('ahmad-rawwad-ramadan')
        ->and($byName['govtcvs'][0]['roleTitleAr'])->toBe('وزير الاقتصاد والتجارة الخارجية');

    // Folded alias search (without hamza)
    $byAlias = $this->getJson('/api/v1/search/global?q='.urlencode('احمد رمضان'))->assertOk()->json('data');
    expect($byAlias['govtcvs'])->toHaveCount(1)
        ->and($byAlias['govtcvs'][0]['slug'])->toBe('ahmad-rawwad-ramadan');

    // Role title search
    $byRole = $this->getJson('/api/v1/search/global?q='.urlencode('وزير الاقتصاد'))->assertOk()->json('data');
    expect($byRole['govtcvs'])->toHaveCount(1)
        ->and($byRole['govtcvs'][0]['slug'])->toBe('ahmad-rawwad-ramadan');
});

test('/api/v1/polls/{idOrSlug}/ballots and /api/v1/polls/{idOrSlug}/leaderboard answer', function () {
    $poll = Poll::create([
        'id' => '00000000-0000-0000-0000-000000000099',
        'title' => 'Standard Poll',
        'slug' => 'standard-poll',
        'timezone' => 'Europe/Amsterdam',
        'is_active' => true,
    ]);

    $this->getJson("/api/v1/polls/{$poll->slug}/leaderboard")
        ->assertOk()
        ->assertJsonPath('data.poll.slug', 'standard-poll');

    $this->postJson("/api/v1/polls/{$poll->slug}/ballots", [
        'tiers' => ['S' => [['candidateId' => '00000000-0000-0000-0000-0000000000c1']]],
        'deviceId' => '1234567890',
    ])
        ->assertStatus(422)
        ->assertJsonPath('message', 'يجب اختيار 3 مرشحين على الأقل.');
});

test('the atlas answers under /api/v1/atlas', function () {
    $this->getJson('/api/v1/atlas')
        ->assertOk()
        ->assertJsonStructure(['groups', 'rainfall_data']);

    $this->getJson('/api/v1/app-icon?store=invalid')
        ->assertStatus(400)
        ->assertJsonPath('message', 'المتجر غير مدعوم.')
        ->assertJsonPath('icon', null);
});

test('canonical /api/v1/user/settings and /api/v1/account routes work for authenticated users', function () {
    $user = User::factory()->create(['name' => 'Initial Name']);

    $this->actingAs($user)
        ->patchJson('/api/v1/user/settings', [
            'settings' => ['theme' => 'dark', 'language' => 'ar'],
        ])
        ->assertOk()
        ->assertJsonPath('data.theme', 'dark')
        // removed with the previous-release keys (ADR-0003)
        ->assertJsonPath('status', 'ok')
        ->assertJsonPath('settings.theme', 'dark');

    $this->actingAs($user)
        ->patchJson('/api/v1/account', [
            'name' => 'Updated Name',
            'email' => $user->email,
        ])
        // JSON, not a redirect: the browser would replay the PATCH elsewhere.
        ->assertOk()
        ->assertJsonPath('data.name', 'Updated Name');

    expect($user->fresh()->name)->toBe('Updated Name');
});

test('the account and settings writes answer one verb each', function () {
    $user = User::factory()->create();

    // PATCH is the only write verb for both; the PUT and POST copies are gone.
    $this->actingAs($user)->putJson('/api/v1/account', ['name' => 'x'])->assertStatus(405);
    $this->actingAs($user)->putJson('/api/v1/user/settings', ['settings' => []])->assertStatus(405);
    $this->actingAs($user)->postJson('/api/v1/user/settings', ['settings' => []])->assertStatus(405);
});

test('the old aliases are gone', function (string $method, string $path) {
    // Phase 3 of docs/architecture/api-platform-plan.md: one path per endpoint.
    expect($this->json($method, $path)->getStatusCode())->toBeIn([404, 405]);
})->with([
    ['GET', '/api/weather'],
    ['GET', '/api/prayer-times'],
    ['GET', '/api/events/today'],
    ['GET', '/api/feed'],
    ['GET', '/api/answers'],
    ['GET', '/api/recipe-of-the-day'],
    ['GET', '/api/v1/recipe-of-the-day'],
    ['GET', '/api/app-icon'],
    ['GET', '/api/contributors'],
    ['GET', '/api/v1/population/master'],
    ['GET', '/api/v1/transit/cities/homs/map'],
    ['PATCH', '/api/v1/transit/studio/routes/1'],
    ['POST', '/api/v1/auth/google'],
    ['POST', '/api/v1/compass/share'],
    ['POST', '/api/v1/admin/users/1/toggle-ban'],
]);

test('the previous web release\'s paths answer one more release, marked deprecated', function () {
    // Pages opened before the Phase 3 deploy still call these (ADR-0003).
    // routes/api-previous-client.php and the `previous_client` blocks in
    // routes/admin.php and routes/web.php are deleted in the next release;
    // move these paths to the list above then.
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);

    foreach (['/api/v1/cities', '/api/v1/cities/homs/routes', '/api/v1/cities/homs/map-data', '/api/v1/search?q=', '/api/v1/global-search?q=a', '/api/population/master'] as $path) {
        $this->getJson($path)->assertOk()->assertHeader('Deprecation', 'true');
    }

    // Same validation and auth as the canonical routes.
    $this->getJson('/api/v1/stops/nearby')->assertUnprocessable()->assertHeader('Deprecation', 'true');
    $this->getJson('/api/v1/geo/poi?q=ab')->assertUnprocessable();
    $this->getJson('/api/v1/studio/routes')->assertUnauthorized();
    // Shipped mobile builds refresh the account here: null for a guest.
    $this->getJson('/api/v1/auth/user')->assertOk()->assertHeader('Deprecation', 'true');
    $this->getJson('/guesswho/room/ZZZZZZ/state?sender_session=x')->assertNotFound()->assertHeader('Deprecation', 'true');
    $this->postJson('/api/v1/admin/routes/1/status', ['status' => 'hidden'])->assertUnauthorized();
    $this->postJson('/api/v1/admin/api-tokens/revoke-all/1')->assertUnauthorized();
});
