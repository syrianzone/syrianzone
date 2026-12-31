<?php

use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\PublicHtmlEdgeCache;
use App\Models\User;
use App\Support\Agents\AgentContext;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Support\Facades\DB;

test('anonymous public html requests do not read or write the backing session store', function () {
    config(['session.driver' => 'database']);

    expect(DB::table('sessions')->count())->toBe(0);

    $response = $this->get('/games')->assertOk();

    expect($response->headers->get('Cache-Control'))->toBe(PublicHtmlEdgeCache::CACHE_CONTROL)
        ->and($response->headers->has('Set-Cookie'))->toBeFalse()
        ->and(DB::table('sessions')->count())->toBe(0);
});

// public/sw.js opens the saved copy of a marked page while the network hangs.
test('a page drawn for a guest is marked, also when the guest has a session', function () {
    $header = PublicHtmlEdgeCache::GUEST_PAGE_HEADER;

    expect($this->get('/games')->assertOk()->headers->get($header))->toBe('1');

    $withSession = $this->withCookie(config('session.cookie'), 'guest-session')->get('/games')->assertOk();
    expect($withSession->headers->get($header))->toBe('1')
        ->and($withSession->headers->get('Cache-Control'))->toContain('private');
});

test('the page of an account, a failure and an Inertia answer are not marked', function () {
    $header = PublicHtmlEdgeCache::GUEST_PAGE_HEADER;

    expect($this->get('/no-such-page')->assertNotFound()->headers->has($header))->toBeFalse()
        ->and($this->get('/games', [
            'X-Inertia' => 'true',
            'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(request()),
        ])->assertOk()->headers->has($header))->toBeFalse()
        ->and($this->actingAs(User::factory()->create())->get('/games')->assertOk()->headers->has($header))->toBeFalse();
});

test('non-cacheable web requests still persist sessions to the backing store', function () {
    config(['session.driver' => 'database']);

    // An Inertia XHR visit is not edge-cacheable and must keep its normal session.
    $this->get('/games', [
        'X-Inertia' => 'true',
        'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(request()),
    ])->assertOk();

    expect(DB::table('sessions')->count())->toBe(1);
});

test('non-cacheable responses inside web routes promote to a real session with matching CSRF token', function () {
    config(['session.driver' => 'database']);

    // /recipes/create is a public-prefix path (candidate) that returns 401/302
    // for guests, forcing promotion from the ephemeral session to the real store.
    $response = $this->get('/recipes/create');

    expect(DB::table('sessions')->count())->toBe(1);

    $xsrf = collect($response->headers->getCookies())
        ->first(fn ($c) => $c->getName() === 'XSRF-TOKEN');
    $persisted = unserialize(base64_decode((string) DB::table('sessions')->value('payload')));
    $decryptedXsrf = CookieValuePrefix::remove(
        app('encrypter')->decrypt((string) $xsrf?->getValue(), false)
    );

    expect($xsrf)->not->toBeNull()
        ->and($persisted['_token'] ?? null)->toBe($decryptedXsrf);

    // A second cookie-less request on the same worker must receive a fresh
    // ephemeral store and never reuse the first visitor's CSRF token.
    $second = $this->get('/recipes/create');
    $secondXsrf = collect($second->headers->getCookies())
        ->first(fn ($c) => $c->getName() === 'XSRF-TOKEN');
    $secondDecrypted = CookieValuePrefix::remove(
        app('encrypter')->decrypt((string) $secondXsrf?->getValue(), false)
    );

    expect($secondXsrf)->not->toBeNull()
        ->and($secondDecrypted)->not->toBe($decryptedXsrf);
});

test('authenticated requests bypass stateless session handling', function () {
    config(['session.driver' => 'database']);
    $user = User::factory()->create();

    $this->actingAs($user)->get('/games')->assertOk();

    expect(DB::table('sessions')->count())->toBe(1);
});

test('AgentContext resets to anonymous after RequireApiToken handles a request', function () {
    $user = User::factory()->create([
        'role' => 'superadmin',
    ]);
    $token = $user->createToken('test-agent', ['places.read']);

    $this->withHeader('Authorization', 'Bearer '.$token->plainTextToken)
        ->postJson('/mcp/admin', [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => 'initialize',
            'params' => [
                'protocolVersion' => '2025-03-26',
                'capabilities' => [],
                'clientInfo' => ['name' => 'test', 'version' => '1.0'],
            ],
        ]);

    // After the request completes, resolving AgentContext from the container
    // must return an anonymous context (no cross-request leak under Octane).
    $ctx = app(AgentContext::class);
    expect($ctx->user)->toBeNull()
        ->and($ctx->token)->toBeNull();
});
