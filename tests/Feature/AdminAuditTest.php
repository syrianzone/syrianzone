<?php

use App\Http\Middleware\AuditAdminWrites;
use App\Http\Middleware\FirstPartyAdminTransport;
use App\Models\AdminAuditEvent;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;

/*
|--------------------------------------------------------------------------
| Admin API writes are audited
|--------------------------------------------------------------------------
|
| Every successful write to routes/admin.php leaves one admin_audit_events
| row: who, the route and the redacted input. MCP writes already had this
| trail (mcp_tool_calls); browser admin writes did not. The admin API takes
| sessions only, so no row is ever written for a Bearer token.
|
*/

beforeEach(function () {
    $this->admin = User::factory()->superadmin()->create();
});

it('records a session write', function () {
    $id = $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/crossings', ['name_ar' => 'معبر', 'name_en' => 'Nasib', 'status' => 'open'])
        ->assertCreated()
        ->json('data.id');

    $event = AdminAuditEvent::sole();

    expect($event->user_id)->toBe($this->admin->id)
        ->and($event->channel)->toBe('session')
        ->and($event->token_id)->toBeNull()
        ->and($event->action)->toBe('api.v1.admin.crossings.store')
        ->and($event->method)->toBe('POST')
        ->and($event->path)->toBe('/api/v1/admin/crossings')
        ->and($event->status)->toBe(201)
        ->and($event->input)->toMatchArray(['name_en' => 'Nasib', 'status' => 'open'])
        ->and($event->created_at)->not->toBeNull()
        ->and($id)->not->toBeNull();
});

it('records the route parameters of a write', function () {
    $id = $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/sites', ['name' => 'موقع', 'url' => 'https://example.org'])
        ->json('data.id');

    $this->actingAs($this->admin)
        ->putJson("/api/v1/admin/sites/{$id}", ['description' => 'وصف'])
        ->assertOk();

    $event = AdminAuditEvent::latest('id')->first();

    expect($event->channel)->toBe('session')
        ->and($event->action)->toBe('api.v1.admin.sites.update')
        ->and($event->route_parameters)->toBe(['id' => (string) $id]);
});

it('records nothing for a mobile token, which the admin API refuses', function () {
    $token = $this->admin->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->postJson('/api/v1/admin/sites', ['name' => 'موقع', 'url' => 'https://example.org'])
        ->assertForbidden();

    expect(AdminAuditEvent::count())->toBe(0);
});

it('records nothing for reads, invalid writes and failed writes', function () {
    $this->actingAs($this->admin)->getJson('/api/v1/admin/crossings')->assertOk();
    $this->actingAs($this->admin)->postJson('/api/v1/admin/crossings', [])->assertUnprocessable();
    $this->actingAs($this->admin)->deleteJson('/api/v1/admin/crossings/999999')->assertNotFound();
    $this->actingAs(User::factory()->create())->getJson('/api/v1/admin/crossings')->assertForbidden();

    expect(AdminAuditEvent::count())->toBe(0);
});

it('records a write refused as forbidden, without its input', function () {
    $staff = User::factory()->create();

    $this->actingAs($staff)
        ->postJson('/api/v1/admin/crossings', ['name_ar' => 'معبر', 'name_en' => 'Nasib'])
        ->assertForbidden();

    $event = AdminAuditEvent::sole();

    expect($event->user_id)->toBe($staff->id)
        ->and($event->status)->toBe(403)
        ->and($event->action)->toBe('api.v1.admin.crossings.store')
        ->and($event->method)->toBe('POST')
        ->and($event->path)->toBe('/api/v1/admin/crossings')
        ->and($event->input)->toBeNull();
});

it('records a write a module capability guard refuses', function () {
    $staff = capabilityUser('places.review');

    $this->actingAs($staff)->deleteJson('/api/v1/admin/places/1')->assertForbidden();

    expect(AdminAuditEvent::sole())
        ->status->toBe(403)
        ->method->toBe('DELETE')
        ->user_id->toBe($staff->id);
});

it('never fails a refused request when the audit row cannot be written', function () {
    Schema::drop('admin_audit_events');
    Log::spy();

    $this->actingAs(User::factory()->create())
        ->postJson('/api/v1/admin/crossings', ['name_ar' => 'معبر'])
        ->assertForbidden();

    Log::shouldHaveReceived('warning')->withArgs(fn ($message) => $message === 'admin.audit.write_failed')->once();
});

it('never fails the request when the audit row cannot be written', function () {
    Schema::drop('admin_audit_events');
    Log::spy();

    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/crossings', ['name_ar' => 'معبر', 'name_en' => 'Jaber'])
        ->assertCreated();

    Log::shouldHaveReceived('warning')->withArgs(
        fn ($message, $context) => $message === 'admin.audit.write_failed'
            && ! str_contains(json_encode($context), 'Jaber'),
    )->once();
});

describe('input', function () {
    beforeEach(function () {
        Route::middleware(['api', 'auth:sanctum', AuditAdminWrites::class])
            ->post('/api/v1/admin/_audit-probe', fn () => response()->json([], 201))
            ->name('api.v1.admin.audit-probe');
    });

    it('redacts credentials at any depth', function () {
        $this->actingAs($this->admin)->postJson('/api/v1/admin/_audit-probe', [
            'name' => 'kept',
            'password' => 'hunter2',
            'nested' => ['Token' => 'sz_secret', 'note' => 'kept'],
            'access_token' => 'ya29.secret',
            'new_password' => 'hunter3',
            'clientSecret' => 'shh',
            'headers' => ['X-Api-Key' => 'k', 'Authorization' => 'Bearer t'],
        ])->assertCreated();

        expect(AdminAuditEvent::sole()->input)->toBe([
            'name' => 'kept',
            'password' => '[redacted]',
            'nested' => ['Token' => '[redacted]', 'note' => 'kept'],
            'access_token' => '[redacted]',
            'new_password' => '[redacted]',
            'clientSecret' => '[redacted]',
            'headers' => ['X-Api-Key' => '[redacted]', 'Authorization' => '[redacted]'],
        ]);
    });

    it('stores an uploaded file as its name, size and type', function () {
        $this->actingAs($this->admin)->post('/api/v1/admin/_audit-probe', [
            'image' => UploadedFile::fake()->create('portrait.png', 12, 'image/png'),
        ], ['Accept' => 'application/json'])->assertCreated();

        expect(AdminAuditEvent::sole()->input['image'])->toMatchArray(['file' => 'portrait.png', 'type' => 'image/png'])
            ->toHaveKey('size');
    });

    it('summarises an oversized payload', function () {
        $this->actingAs($this->admin)->postJson('/api/v1/admin/_audit-probe', [
            'body' => str_repeat('a', 40_000),
        ])->assertCreated();

        expect(AdminAuditEvent::sole()->input)->toMatchArray(['_truncated' => true])
            ->and(AdminAuditEvent::sole()->input['_bytes'])->toBeGreaterThan(40_000);
    });
});

it('is applied to every route in routes/admin.php', function () {
    $adminRoutes = collect(Route::getRoutes())
        ->filter(fn ($route) => str_starts_with($route->uri(), 'api/v1/admin/')
            && in_array(FirstPartyAdminTransport::class, $route->gatherMiddleware(), true)
            && ! in_array('web', $route->gatherMiddleware(), true));

    expect($adminRoutes)->not->toBeEmpty();
    foreach ($adminRoutes as $route) {
        expect($route->gatherMiddleware())->toContain(AuditAdminWrites::class);
    }
});
