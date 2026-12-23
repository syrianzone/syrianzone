<?php

use App\Http\Middleware\FirstPartyAdminTransport;
use App\Models\User;
use Illuminate\Auth\SessionGuard;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

/*
|--------------------------------------------------------------------------
| The admin JSON API in routes/admin.php
|--------------------------------------------------------------------------
|
| routes/admin.php runs in the `api` middleware group: the browser admin
| pages keep their session and CSRF through Sanctum's stateful check, and
| every Bearer token is refused (FirstPartyAdminTransport). The civic datasets
| (Crossings, Syrian Sites, House Members) are the first routes there.
|
*/

dataset('civic admin resources', [
    'crossings' => [
        '/api/v1/admin/crossings', 'crossing',
        ['name_ar' => 'معبر نصيب', 'name_en' => 'Nasib', 'type' => 'crossing', 'status' => 'open'],
        ['status' => 'closed'], 'crossings',
    ],
    'sites' => [
        '/api/v1/admin/sites', 'site',
        ['name' => 'موقع تجريبي', 'url' => 'https://example.org'],
        ['description' => 'وصف محدّث'], 'syrian_sites',
    ],
    'house members' => [
        '/api/v1/admin/house/members', 'member',
        ['name_ar' => 'عضو تجريبي', 'governorate_ar' => 'دمشق'],
        ['district' => 'المزة'], 'house_members_2026',
    ],
]);

function adminRouteMiddleware(string $name): array
{
    return array_map(
        fn (string $m): string => Str::before($m, ':'),
        app('router')->gatherRouteMiddleware(Route::getRoutes()->getByName($name)),
    );
}

it('runs the admin routes in the api group, with stateful CSRF for browsers', function (string $name) {
    $middleware = adminRouteMiddleware($name);

    expect($middleware)
        ->toContain(EnsureFrontendRequestsAreStateful::class, FirstPartyAdminTransport::class)
        ->not->toContain(PreventRequestForgery::class);
})->with([
    'api.v1.admin.crossings.store', 'api.v1.admin.crossings.update', 'api.v1.admin.crossings.destroy',
    'api.v1.admin.sites.store', 'api.v1.admin.house.members.store',
]);

it('lets a superadmin session create, update and delete', function (string $base, string $key, array $create, array $update, string $table) {
    $admin = User::factory()->superadmin()->create();

    // Every answer is the envelope, and matches the documented contract.
    $path = Str::after($base, '/api');

    $created = $this->actingAs($admin)->postJson($base, $create)
        ->assertCreated()
        ->assertHeader('Cache-Control', 'no-store, private');
    assertMatchesContract($created, 'POST', $path);
    $id = $created->json('data.id');
    $this->assertDatabaseHas($table, ['id' => $id] + $create);

    $list = $this->actingAs($admin)->getJson($base)->assertOk()->assertJsonPath('data.0.id', $id);
    assertMatchesContract($list, 'GET', $path);

    $updated = $this->actingAs($admin)->putJson("{$base}/{$id}", $update)->assertOk()->assertJsonPath('data.id', $id);
    assertMatchesContract($updated, 'PUT', "{$path}/{id}");
    $this->assertDatabaseHas($table, ['id' => $id] + $update);

    $deleted = $this->actingAs($admin)->deleteJson("{$base}/{$id}")->assertOk()->assertExactJson(['data' => null]);
    assertMatchesContract($deleted, 'DELETE', "{$path}/{id}");
    $this->assertDatabaseMissing($table, ['id' => $id]);
})->with('civic admin resources');

it('refuses a superadmin mobile token', function (string $base, string $key, array $create, array $update, string $table) {
    $token = User::factory()->superadmin()->create()->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)->postJson($base, $create)
        ->assertForbidden()
        ->assertJsonPath('message', 'لوحة الإدارة متاحة من المتصفح فقط، ولا تقبل رموز التطبيق.');
    $this->withToken($token)->getJson($base)->assertForbidden();

    $this->assertDatabaseCount($table, 0);
})->with('civic admin resources');

it('refuses guests, non-superadmins and banned owners', function (string $base, string $key, array $create) {
    $this->postJson($base, $create)->assertUnauthorized();

    $this->actingAs(User::factory()->create())->postJson($base, $create)->assertForbidden();

    app('auth')->forgetGuards();
    $banned = User::factory()->superadmin()->create();
    $token = $banned->createToken('Phone', ['mobile'])->plainTextToken;
    $banned->forceFill(['is_banned' => true])->save();
    $this->withToken($token)->postJson($base, $create)->assertUnauthorized();
})->with('civic admin resources');

/*
| Real CSRF: Laravel skips CSRF while the app runs as `testing`, so these
| switch the environment off it and log in through a genuine session, the way
| the browser admin pages do.
*/

/**
 * Log the user in through a real, persisted session and return its cookie, so
 * a request is authenticated only if its middleware actually starts the
 * session from that cookie, as in the browser.
 */
function browserSessionCookie(User $user): array
{
    config(['session.driver' => 'file']);

    $store = app('session')->driver();
    $store->setId(Str::random(40));
    $store->put('login_web_'.sha1(SessionGuard::class), $user->id);
    $store->put('_token', 'session-csrf-token');
    $store->save();
    $id = $store->getId();

    // Forget the in-memory session and guards; only the cookie carries it now.
    app('session')->forgetDrivers();
    app('auth')->forgetGuards();

    return [config('session.cookie'), $id];
}

describe('with CSRF enforced', function () {
    beforeEach(function () {
        $this->app['env'] = 'local';
        $this->admin = User::factory()->superadmin()->create();
        $this->payload = ['name_ar' => 'معبر', 'name_en' => 'Gate '.Str::random(6), 'type' => 'crossing', 'status' => 'open'];
    });

    it('accepts the admin page itself (same-origin fetch, session, no token)', function () {
        $this->withCredentials()->withCookie(...browserSessionCookie($this->admin))
            ->withHeaders(['Origin' => 'http://localhost', 'Referer' => 'http://localhost/admin/crossings', 'Sec-Fetch-Site' => 'same-origin'])
            ->postJson('/api/v1/admin/crossings', $this->payload)
            ->assertCreated();
    });

    it('accepts a session request that carries the CSRF token', function () {
        $this->withCredentials()->withCookie(...browserSessionCookie($this->admin))
            ->withHeaders(['Referer' => 'http://localhost/admin/crossings', 'X-CSRF-TOKEN' => 'session-csrf-token'])
            ->postJson('/api/v1/admin/crossings', $this->payload)
            ->assertCreated();
    });

    it('refuses a cross-site page that rides the admin session', function () {
        $this->withCredentials()->withCookie(...browserSessionCookie($this->admin))
            ->withHeaders(['Origin' => 'https://evil.example', 'Referer' => 'https://evil.example/', 'Sec-Fetch-Site' => 'cross-site'])
            ->postJson('/api/v1/admin/crossings', $this->payload)
            ->assertUnauthorized();
    });

    it('refuses a cross-site fetch without a token even from an allowed origin', function () {
        $this->withCredentials()->withCookie(...browserSessionCookie($this->admin))
            ->withHeaders(['Origin' => 'http://localhost', 'Referer' => 'http://localhost/', 'Sec-Fetch-Site' => 'cross-site'])
            ->postJson('/api/v1/admin/crossings', $this->payload)
            ->assertStatus(419);
    });

    it('refuses a Bearer token, which would write without CSRF', function () {
        $token = $this->admin->createToken('Phone', ['mobile'])->plainTextToken;

        $this->withToken($token)->postJson('/api/v1/admin/crossings', $this->payload)->assertForbidden();
    });
});
