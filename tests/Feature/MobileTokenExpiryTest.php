<?php

use App\Models\User;
use App\Services\Auth\MobileTokenIssuer;
use App\Support\Agents\TokenAbilities;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\PersonalAccessToken;

/*
|--------------------------------------------------------------------------
| Mobile session tokens expire and can be refreshed
|--------------------------------------------------------------------------
|
| A phone token used to live forever. It now carries its own expires_at
| (config sanctum.mobile_token_ttl_days, 90 by default) and the app extends it
| with POST /api/v1/auth/token/refresh, which swaps the token for a new one.
|
*/

beforeEach(function () {
    Date::setTestNow('2026-12-01 10:00:00');
});

afterEach(function () {
    Date::setTestNow();
});

/** Forget the resolved user, as a new HTTP request would. */
function freshRequest(): void
{
    app('auth')->forgetGuards();
}

function mobileTokenFor(User $user): string
{
    return $user->createToken('Phone', [TokenAbilities::MOBILE], Date::now()->addDays(90))->plainTextToken;
}

test('the Google token exchange mints a mobile token that expires after the configured days', function () {
    Config::set('services.google.allowed_client_ids', ['our-client.apps.googleusercontent.com']);
    Config::set('sanctum.mobile_token_ttl_days', 30);
    Http::fake([
        'https://oauth2.googleapis.com/tokeninfo*' => Http::response(['aud' => 'our-client.apps.googleusercontent.com', 'sub' => 'sub-1']),
        'https://www.googleapis.com/oauth2/v3/userinfo' => Http::response([
            'sub' => 'sub-1', 'email' => 'phone@example.com', 'email_verified' => true, 'name' => 'Phone',
        ]),
    ]);

    $response = $this->postJson('/api/v1/auth/google/token', ['access_token' => 'tok', 'device_name' => 'iPhone'])
        ->assertOk()
        ->assertJsonPath('data.token_type', 'Bearer')
        ->assertJsonPath('data.expires_at', '2026-12-31T10:00:00+00:00');

    $token = PersonalAccessToken::findToken($response->json('data.token'));

    expect($token->name)->toBe('iPhone')
        ->and($token->abilities)->toBe([TokenAbilities::MOBILE])
        ->and($token->expires_at->toIso8601String())->toBe('2026-12-31T10:00:00+00:00');
});

test('an expired mobile token no longer authenticates', function () {
    $user = User::factory()->create();
    $token = mobileTokenFor($user);

    $this->withToken($token)->getJson('/api/v1/user')->assertOk();

    Date::setTestNow(Date::now()->addDays(90)->addSecond());
    freshRequest();

    $this->withToken($token)->getJson('/api/v1/user')->assertUnauthorized();
});

test('refresh rotates the token and extends its expiry', function () {
    $user = User::factory()->create();
    $old = mobileTokenFor($user);

    Date::setTestNow(Date::now()->addDays(60));

    $response = $this->withToken($old)
        ->postJson('/api/v1/auth/token/refresh')
        ->assertOk()
        ->assertJsonPath('data.token_type', 'Bearer')
        ->assertJsonPath('data.expires_at', Date::now()->addDays(90)->toIso8601String())
        ->assertJsonPath('data.user.id', $user->id)
        // removed with the previous-release keys (ADR-0003)
        ->assertJsonPath('token_type', 'Bearer')
        ->assertJsonPath('user.id', $user->id);

    $new = $response->json('data.token');
    expect($new)->not->toBe($old)
        ->and(PersonalAccessToken::findToken($old))->toBeNull()
        ->and(PersonalAccessToken::findToken($new)->name)->toBe('Phone')
        ->and($user->tokens()->count())->toBe(1);

    freshRequest();
    $this->withToken($old)->getJson('/api/v1/user')->assertUnauthorized();

    freshRequest();
    $this->withToken($new)->getJson('/api/v1/user')->assertOk()->assertJsonPath('data.id', $user->id);
});

test('overlapping refreshes of one token mint only one replacement', function () {
    $user = User::factory()->create();
    $token = PersonalAccessToken::findToken(mobileTokenFor($user));

    // Both requests authenticated with the same row before either rotated it.
    $first = app(MobileTokenIssuer::class)->rotate($token);
    $second = app(MobileTokenIssuer::class)->rotate($token);

    expect($first)->not->toBeNull()
        ->and($second)->toBeNull()
        ->and($user->tokens()->pluck('id')->all())->toBe([$first->accessToken->id]);
});

test('an expired token cannot be refreshed', function () {
    $old = mobileTokenFor(User::factory()->create());

    Date::setTestNow(Date::now()->addDays(91));

    $this->withToken($old)->postJson('/api/v1/auth/token/refresh')->assertUnauthorized();
});

test('a banned user cannot refresh', function () {
    $user = User::factory()->create();
    $old = mobileTokenFor($user);
    $user->update(['is_banned' => true]);

    $this->withToken($old)->postJson('/api/v1/auth/token/refresh')->assertUnauthorized();
});

test('a browser session cannot refresh', function () {
    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/auth/token/refresh')
        ->assertForbidden();
});

test('guests cannot refresh', function () {
    $this->postJson('/api/v1/auth/token/refresh')->assertUnauthorized();
});

test('agent tokens keep the lifetime their admin chose', function () {
    $agent = agentToken(capabilityUser('places.review'), ['places.review'], '180d');

    expect($agent->expires_at->toIso8601String())->toBe(Date::now()->addDays(180)->toIso8601String());
});
