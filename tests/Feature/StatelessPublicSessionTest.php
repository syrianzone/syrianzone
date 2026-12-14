<?php

use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\PublicHtmlEdgeCache;
use App\Models\User;
use App\Support\Agents\AgentContext;
use Illuminate\Support\Facades\DB;

test('anonymous public html requests do not read or write the backing session store', function () {
    config(['session.driver' => 'database']);

    expect(DB::table('sessions')->count())->toBe(0);

    $response = $this->get('/games')->assertOk();

    expect($response->headers->get('Cache-Control'))->toBe(PublicHtmlEdgeCache::CACHE_CONTROL)
        ->and($response->headers->has('Set-Cookie'))->toBeFalse()
        ->and(DB::table('sessions')->count())->toBe(0);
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

test('non-cacheable responses inside web routes promote to a real session', function () {
    config(['session.driver' => 'database']);

    // /dashboard is in the web group and redirects guests to /login (302),
    // which is not edge-cacheable and must persist its session normally.
    $this->get('/dashboard')->assertRedirect();

    expect(DB::table('sessions')->count())->toBe(1);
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
