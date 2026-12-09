<?php

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Transit\TransitActionException;
use App\Models\Route;
use App\Models\RouteDraft;
use App\Models\Stop;
use App\Models\User;
use App\Services\Transit\StudioDrafts;
use App\Services\Transit\TransitAdminService;
use App\Services\Transit\TransitCache;
use App\Services\Transit\TransitImports;
use App\Services\Transit\TransitRouteComposer;
use App\Services\Transit\TransitRules;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/*
|--------------------------------------------------------------------------
| Transit: what a submission may carry, and who may change what
|--------------------------------------------------------------------------
|
| Studio drafts are open to guests, so their size and geometry are bounded
| like an import's. A draft's life is pending → approved or rejected, and
| only an editor reopens an approved one. Publishing without review is an
| approval. The spatial inserts cannot run on SQLite, so these cover the
| rules around them.
|
*/

beforeEach(function () {
    seedCity('homs');
    seedCity('aleppo');
});

/** A draft body the way the web Studio builds it. */
function studioPayload(array $overrides = []): array
{
    return array_merge([
        'city_id' => 'homs',
        'name_ar' => 'خط مقترح',
        'name_en' => null,
        'price' => 2000,
        'notes' => 'يمر من الساحة',
        'color_index' => 2,
        'route_id' => null,
        'geojson' => [
            'type' => 'FeatureCollection',
            'features' => [
                ['type' => 'Feature', 'properties' => ['colorIndex' => 2], 'geometry' => ['type' => 'LineString', 'coordinates' => [[36.66, 34.73], [36.68, 34.735]]]],
                ['type' => 'Feature', 'properties' => ['nameAr' => 'موقف الساحة'], 'geometry' => ['type' => 'Point', 'coordinates' => [36.66, 34.73]]],
            ],
        ],
    ], $overrides);
}

function studioLine(array $coordinates, array $properties = []): array
{
    return ['type' => 'FeatureCollection', 'features' => [
        ['type' => 'Feature', 'properties' => $properties, 'geometry' => ['type' => 'LineString', 'coordinates' => $coordinates]],
    ]];
}

function hardeningActor(array $capabilities, ?array $cities = null): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => capabilityUser($capabilities, $cities));

    return Actor::fromRequest($request);
}

// ---- What a Studio draft may carry -----------------------------------------

it('rejects unauthenticated transit studio route submissions with 401', function () {
    $this->postJson('/api/v1/transit/studio/routes', studioPayload())
        ->assertUnauthorized();
});

it('accepts what the Studio and the mobile app send', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->postJson('/api/v1/transit/studio/routes', studioPayload())->assertCreated();

    // The mobile client wraps a stop's coordinates once more.
    $mobile = studioPayload();
    $mobile['geojson']['features'][1]['geometry']['coordinates'] = [[36.66, 34.73]];

    $id = $this->actingAs($user)->postJson('/api/v1/transit/studio/routes', $mobile)->assertCreated()->json('data.id');

    expect(RouteDraft::find($id)->geojson['features'][1]['geometry']['coordinates'])->toBe([36.66, 34.73]);
});

it('refuses a draft whose geometry the map could not store', function (array $geojson) {
    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/transit/studio/routes', studioPayload(['geojson' => $geojson]))
        ->assertStatus(422);

    expect(RouteDraft::count())->toBe(0);
})->with([
    'a stop that is not a coordinate pair' => [['type' => 'FeatureCollection', 'features' => [
        ['type' => 'Feature', 'properties' => [], 'geometry' => ['type' => 'Point', 'coordinates' => ['not', 'numbers']]],
    ]]],
    'a line of one vertex' => [fn () => studioLine([[36.66, 34.73]])],
    'a vertex out of range' => [fn () => studioLine([[36.66, 34.73], [436.0, 34.7]])],
    'more vertices than a route has' => [fn () => studioLine(array_map(
        fn (int $i) => [36.0 + $i / 100000, 34.0 + $i / 100000],
        range(1, 5001),
    ))],
    'more property keys than a feature has' => [fn () => studioLine(
        [[36.66, 34.73], [36.68, 34.735]],
        array_fill_keys(array_map(fn (int $i) => "k{$i}", range(1, TransitRules::MAX_FEATURE_PROPERTIES + 1)), 1),
    )],
    'a property blob' => [fn () => studioLine([[36.66, 34.73], [36.68, 34.735]], ['nameAr' => str_repeat('a', 5000)])],
    'a blob outside the geometry' => [fn () => studioLine([[36.66, 34.73], [36.68, 34.735]]) + ['extra' => str_repeat('a', TransitRules::MAX_GEOJSON_BYTES)]],
]);

it('bounds the notes and the price of a draft', function (array $field) {
    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/transit/studio/routes', studioPayload($field))
        ->assertStatus(422)
        ->assertJsonValidationErrors(array_keys($field));
})->with([
    'long notes' => [['notes' => str_repeat('ن', 5001)]],
    'a negative price' => [['price' => -1]],
    'an absurd price' => [['price' => 1000001]],
]);

it('holds an edit to a draft to the same geometry rules', function () {
    $user = User::factory()->create();
    $draft = transitDraft('homs', ['user_id' => $user->id]);

    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['geojson' => studioLine([[36.66, 34.73]])])
        ->assertStatus(422);

    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['notes' => str_repeat('ن', 5001)])
        ->assertStatus(422);
});

it('gives anonymous drafts a daily ceiling per address on top of the per-minute one', function () {
    $limits = RateLimiter::limiter('studio-submit')(Request::create('/api/v1/transit/studio/routes', 'POST'));

    $daily = collect($limits)->first(fn (Limit $limit) => $limit->decaySeconds === 86400);

    expect($limits)->toHaveCount(2)
        ->and($daily)->not->toBeNull()
        ->and($daily->maxAttempts)->toBe(100)
        ->and($daily->key)->toContain('ip:');
});

it('lists an oversized stored draft without its geometry, and the others whole', function () {
    $normal = transitDraft('homs', ['geojson' => studioLine([[36.66, 34.73], [36.68, 34.735]]), 'created_at' => now()->subMinute()]);
    $huge = transitDraft('homs', [
        'notes' => str_repeat('a', 50000),
        'geojson' => studioLine([[36.66, 34.73], [36.68, 34.735]], ['blob' => str_repeat('a', 3 * TransitRules::MAX_GEOJSON_BYTES)]),
    ]);

    $queries = [];
    DB::listen(function ($query) use (&$queries): void {
        $queries[] = $query->sql;
    });

    $rows = $this->actingAs(moduleStaff('transit'))
        ->getJson('/api/v1/admin/route-drafts')
        ->assertOk()
        ->json('data');

    expect(array_column($rows, 'id'))->toBe([$huge->id, $normal->id])
        ->and($rows[0]['geojson'])->toBeNull()
        ->and(strlen($rows[0]['notes']))->toBe(2000)
        ->and($rows[0])->toHaveKeys(array_keys($rows[1]))
        ->and($rows[1]['geojson']['features'][0]['geometry']['type'])->toBe('LineString')
        ->and(implode("\n", $queries))->toContain('CAST(geojson AS CHAR)')
        ->not->toContain('AS TEXT');
});

// ---- A draft's life ---------------------------------------------------------

it('does not let a contributor reopen an approved draft', function () {
    $user = User::factory()->create();
    $draft = transitDraft('homs', ['user_id' => $user->id, 'status' => 'approved']);

    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['name_ar' => 'اسم آخر'])
        ->assertStatus(422);

    $this->actingAs($user)->deleteJson("/api/v1/transit/studio/routes/{$draft->id}")->assertStatus(422);

    expect($draft->fresh()->status)->toBe('approved')
        ->and($draft->fresh()->name_ar)->toBe('مسودة');
});

it('does not let a save that loaded the draft before its approval reopen it', function () {
    $user = User::factory()->create();
    $stale = transitDraft('homs', ['user_id' => $user->id, 'status' => 'pending']);

    // Approved after the save loaded it, and before the save writes.
    RouteDraft::whereKey($stale->id)->update(['status' => 'approved']);

    expect(fn () => app(StudioDrafts::class)->resubmit($user, $stale, ['name_ar' => 'متأخر'], false))
        ->toThrow(TransitActionException::class);

    expect($stale->fresh()->status)->toBe('approved')
        ->and($stale->fresh()->name_ar)->toBe('مسودة');
});

it('still lets a contributor resubmit a rejected draft', function () {
    $user = User::factory()->create();
    $draft = transitDraft('homs', ['user_id' => $user->id, 'status' => 'rejected', 'rejection_reason' => 'الاسم']);

    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['name_ar' => 'اسم أدق'])
        ->assertOk();

    expect($draft->fresh()->status)->toBe('pending');
});

it('still lets a transit editor reopen an approved draft', function () {
    $draft = transitDraft('homs', ['status' => 'approved']);

    $this->actingAs(moduleStaff('transit'))
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['name_ar' => 'تصحيح'])
        ->assertOk();

    expect($draft->fresh()->status)->toBe('pending');
});

it('keeps an edit of a live route in the route\'s governorate', function () {
    $user = User::factory()->create();
    $route = transitRoute('route-homs-1', 'homs');
    $draft = transitDraft('homs', ['user_id' => $user->id, 'route_id' => $route->id]);

    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['city_id' => 'aleppo'])
        ->assertStatus(422);

    expect($draft->fresh()->city_id)->toBe('homs');

    // Naming the city it is already in changes nothing and is not refused.
    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['city_id' => 'homs'])
        ->assertOk();
});

it('refuses a banned contributor an edit or a withdrawal', function () {
    $user = User::factory()->create(['is_banned' => true]);
    $draft = transitDraft('homs', ['user_id' => $user->id]);

    $this->actingAs($user)
        ->putJson("/api/v1/transit/studio/routes/{$draft->id}", ['name_ar' => 'اسم آخر'])
        ->assertForbidden()
        ->assertJsonPath('message', 'تم حظر حسابك من تقديم المسارات.');
    $this->actingAs($user)
        ->deleteJson("/api/v1/transit/studio/routes/{$draft->id}")
        ->assertForbidden()
        ->assertJsonPath('message', 'تم حظر حسابك من تقديم المسارات.');

    expect($draft->fresh()?->name_ar)->toBe('مسودة');
});

it('approves a draft once, even from a copy read before the first approval', function () {
    $service = app(TransitAdminService::class);
    $actor = Actor::system(User::factory()->create());

    $draft = transitDraft('homs');
    $stale = RouteDraft::find($draft->id);

    $service->approveDraft($actor, $draft, null);

    expect(fn () => $service->approveDraft($actor, $stale, null))
        ->toThrow(TransitActionException::class, 'is already approved');
    expect(Route::count())->toBe(1);
});

it('applies an approved edit to a hidden route without showing it again', function () {
    $route = transitRoute('route-homs-1', 'homs', ['status' => 'hidden', 'price_new' => 3000]);
    $draft = transitDraft('homs', ['route_id' => $route->id, 'name_ar' => 'الاسم المصحح', 'price' => null]);

    app(TransitAdminService::class)->approveDraft(Actor::system(User::factory()->create()), $draft, null);

    expect($route->fresh()->status)->toBe('hidden')
        ->and($route->fresh()->name_ar)->toBe('الاسم المصحح')
        ->and($route->fresh()->price_new)->toBe(3000);
});

it('takes the fare from an approved edit that carries one', function () {
    $route = transitRoute('route-homs-1', 'homs', ['price_new' => 3000]);
    $draft = transitDraft('homs', ['route_id' => $route->id, 'price' => 4000]);

    app(TransitAdminService::class)->approveDraft(Actor::system(User::factory()->create()), $draft, null);

    expect($route->fresh()->price_new)->toBe(4000)
        ->and($route->fresh()->status)->toBe('published');
});

// ---- Publishing without review, combining and splitting ---------------------

it('refuses a direct import to an editor who cannot approve', function () {
    $editor = capabilityUser([
        PermissionCatalogue::TRANSIT_REVIEW_DRAFTS,
        PermissionCatalogue::TRANSIT_EDIT_ROUTES,
    ]);

    $this->actingAs($editor)
        ->postJson('/api/v1/admin/routes/import-publish', studioPayload(['mode' => 'direct']))
        ->assertForbidden();

    expect(Route::count())->toBe(0);

    // The reviewed path stays open to the same editor.
    $this->actingAs($editor)
        ->postJson('/api/v1/admin/routes/import-publish', studioPayload(['mode' => 'draft']))
        ->assertCreated()
        ->assertJsonPath('data.user_id', $editor->id);
});

it('authorizes imports in the service, whoever calls it', function () {
    $imports = app(TransitImports::class);
    $validated = ['city_id' => 'homs', 'name_ar' => 'خط'];

    // Without approve; without the governorate; without the capability to import at all.
    expect(fn () => $imports->publishDirect(hardeningActor(['transit.edit_routes']), $validated, []))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $imports->publishDirect(hardeningActor(['transit.edit_routes', 'transit.approve'], ['aleppo']), $validated, []))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $imports->createDraft(hardeningActor(['transit.review_drafts']), $validated + ['geojson' => []]))
        ->toThrow(ActionNotAllowed::class);

    expect(Route::count())->toBe(0)->and(RouteDraft::count())->toBe(0);
});

it('refuses to combine a route with itself', function () {
    $route = transitRoute('route-homs-1', 'homs');

    $this->actingAs(moduleStaff('transit'))
        ->postJson('/api/v1/admin/routes/combine', [
            'route_a_id' => $route->id,
            'route_b_id' => $route->id,
            'name_ar' => 'مدموج',
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors('route_b_id');

    expect(fn () => app(TransitRouteComposer::class)->combine(Actor::system(), $route, $route, ['name_ar' => 'مدموج']))
        ->toThrow(TransitActionException::class);

    expect($route->fresh()->status)->toBe('published')
        ->and(Route::count())->toBe(1);
});

it('authorizes combine and split in the service', function () {
    $a = transitRoute('route-homs-1', 'homs');
    $b = transitRoute('route-homs-2', 'homs');
    $composer = app(TransitRouteComposer::class);

    expect(fn () => $composer->combine(hardeningActor(['transit.approve']), $a, $b, ['name_ar' => 'مدموج']))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $composer->combine(hardeningActor(['transit.edit_routes'], ['aleppo']), $a, $b, ['name_ar' => 'مدموج']))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $composer->split(hardeningActor(['transit.approve']), $a, 's1', ['name_a_ar' => 'أ', 'name_b_ar' => 'ب']))
        ->toThrow(ActionNotAllowed::class);

    expect(Route::count())->toBe(2);
});

// ---- What the public and a contributor can read -----------------------------

it('opens only a published route in the Studio, except to its editors', function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }

    $hidden = transitRoute('route-homs-hidden', 'homs', ['status' => 'hidden']);
    $live = transitRoute('route-homs-live', 'homs');
    $user = User::factory()->create();

    $this->actingAs($user)->getJson("/api/v1/transit/studio/routes/{$hidden->id}/from-route")->assertNotFound();
    $this->actingAs($user)->getJson("/api/v1/transit/studio/routes/{$live->id}/from-route")->assertOk();

    $this->actingAs(moduleStaff('transit'))
        ->getJson("/api/v1/transit/studio/routes/{$hidden->id}/from-route")
        ->assertOk()
        ->assertJsonPath('data.id', $hidden->id);
});

it('leaves a stop only unpublished routes serve off the public map', function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }

    transitRoute('route-live', 'homs');
    transitRoute('route-hidden', 'homs', ['status' => 'hidden']);

    foreach (['stop-live' => ['route-live', 'route-hidden'], 'stop-hidden' => ['route-hidden'], 'stop-unserved' => []] as $stopId => $routes) {
        Stop::create([
            'id' => $stopId,
            'city_id' => 'homs',
            'name_ar' => 'محطة',
            'geometry' => spatialValue(['type' => 'Point', 'coordinates' => [36.72, 34.73]]),
        ]);
        foreach ($routes as $routeId) {
            DB::table('route_stop')->insert(['route_id' => $routeId, 'stop_id' => $stopId, 'order' => 1]);
        }
    }
    Cache::forget(app(TransitCache::class)->mapDataKey('homs'));

    $stops = $this->getJson('/api/v1/transit/cities/homs/map-data')->assertOk()->json('data.stops.features');

    expect(collect($stops)->pluck('properties.id')->sort()->values()->all())->toBe(['stop-live', 'stop-unserved'])
        ->and(collect($stops)->firstWhere('properties.id', 'stop-live')['properties']['routeIds'])->toBe(['route-live']);
});

// ---- Query input --------------------------------------------------------------

it('answers 422, not 500, to a query that is not a bounded string', function (string $uri) {
    $this->getJson($uri)->assertStatus(422)->assertJsonValidationErrors('q');
})->with([
    'transit search, an array' => ['/api/v1/transit/search?q[]=x'],
    'transit search, too long' => ['/api/v1/transit/search?q='.str_repeat('a', 101)],
    'global search, an array' => ['/api/v1/search/global?q[]=x'],
    'global search, too long' => ['/api/v1/search/global?q='.str_repeat('a', 256)],
]);

it('still searches transit from the first character, and answers an empty query with nothing', function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }

    transitRoute('route-homs-1', 'homs', ['name_ar' => 'خط الجامعة']);

    $this->getJson('/api/v1/transit/search?q='.urlencode('ج').'&city_id=homs')
        ->assertOk()
        ->assertJsonPath('data.routes.0.id', 'route-homs-1');

    $this->getJson('/api/v1/transit/search?q=')->assertOk()->assertExactJson(['data' => ['routes' => [], 'stops' => []]]);
    $this->getJson('/api/v1/transit/search?city_id[]=homs')->assertStatus(422);
});

it('keeps answering a short global query with empty groups', function () {
    $this->getJson('/api/v1/search/global?q='.urlencode('ج'))
        ->assertOk()
        ->assertJsonPath('data.routes', []);
});

it('refuses nearby stops around a point that is not on the globe', function (string $query) {
    $this->getJson('/api/v1/transit/stops/nearby?'.$query)->assertStatus(422);
})->with([
    'latitude' => ['lat=91&lng=36'],
    'longitude' => ['lat=33&lng=181'],
    'an array' => ['lat[]=33&lng=36'],
]);
