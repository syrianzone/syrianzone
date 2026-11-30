<?php

use App\Models\AdminAuditEvent;
use App\Support\Permissions\PermissionCatalogue;

/*
| The Transit admin JSON API lives in routes/admin.php: the browser admin
| pages moderate with it over their session, a mobile token is refused, every
| write is audited, and the capability tags and the governorate scope still decide who may do what.
*/

it('lets a reviewer change a route status, and audits it', function () {
    seedCity('homs');
    $route = transitRoute('route-homs-1', 'homs', ['status' => 'published']);
    $reviewer = capabilityUser(PermissionCatalogue::forModule('transit'), ['homs']);

    $this->actingAs($reviewer)
        ->patchJson("/api/v1/admin/routes/{$route->id}/status", ['status' => 'hidden'])
        ->assertOk();

    expect($route->fresh()->status)->toBe('hidden');

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.transit.routes.status')
        ->and($event->channel)->toBe('session')
        ->and($event->token_id)->toBeNull()
        ->and($event->user_id)->toBe($reviewer->id);
});

it('refuses a mobile token, whatever its owner may do', function () {
    seedCity('homs');
    $route = transitRoute('route-homs-1', 'homs', ['status' => 'published']);
    $token = capabilityUser(PermissionCatalogue::forModule('transit'), ['homs'])->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->patchJson("/api/v1/admin/routes/{$route->id}/status", ['status' => 'hidden'])
        ->assertForbidden();

    expect($route->fresh()->status)->toBe('published')
        ->and(AdminAuditEvent::count())->toBe(0);
});

it('still refuses a session outside the governorate scope', function () {
    seedCity('homs');
    seedCity('aleppo');
    $route = transitRoute('route-aleppo-1', 'aleppo', ['status' => 'published']);

    $this->actingAs(capabilityUser(PermissionCatalogue::forModule('transit'), ['homs']))
        ->patchJson("/api/v1/admin/routes/{$route->id}/status", ['status' => 'hidden'])
        ->assertForbidden();

    expect($route->fresh()->status)->toBe('published')
        ->and(AdminAuditEvent::pluck('status')->all())->toBe([403]);
});

it('still refuses a session without the capability', function () {
    seedCity('homs');
    $route = transitRoute('route-homs-1', 'homs');

    $this->actingAs(capabilityUser('transit.review_drafts', ['homs']))->deleteJson("/api/v1/admin/routes/{$route->id}")->assertForbidden();

    expect(AdminAuditEvent::pluck('status')->all())->toBe([403]);
});

it('keeps the POST status alias the dashboard calls', function () {
    seedCity('homs');
    $route = transitRoute('route-homs-1', 'homs', ['status' => 'published']);

    $this->actingAs(moduleStaff('transit'))
        ->patchJson("/api/v1/admin/routes/{$route->id}/status", ['status' => 'hidden'])
        ->assertOk();

    expect($route->fresh()->status)->toBe('hidden');
});

it('counts each import request once against its limit of 30 a minute', function () {
    $staff = moduleStaff('transit');

    // An empty preview is a 422: each of these reached the controller, so the
    // caller is allowed and only the limit can refuse the next one.
    foreach (range(1, 30) as $_) {
        $this->actingAs($staff)->postJson('/api/v1/admin/routes/import-preview', [])->assertStatus(422);
    }

    $this->actingAs($staff)->postJson('/api/v1/admin/routes/import-preview', [])->assertTooManyRequests();
});
