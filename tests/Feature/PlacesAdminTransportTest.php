<?php

use App\Models\AdminAuditEvent;
use App\Models\Place;

/*
| The Places admin JSON API lives in routes/admin.php: the browser admin
| pages moderate with it over their session, a mobile token is refused, every
| write is audited, and the capability tags still decide who may do what.
*/

it('lets a moderator approve a place, and audits it', function () {
    $place = Place::factory()->create(['status' => 'pending']);
    $moderator = capabilityUser('places.approve');

    $this->actingAs($moderator)
        ->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertOk();

    expect($place->fresh()->status)->toBe('approved');

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.places.approve')
        ->and($event->channel)->toBe('session')
        ->and($event->token_id)->toBeNull()
        ->and($event->user_id)->toBe($moderator->id);
});

it('refuses a mobile token, whatever its owner may do', function () {
    $place = Place::factory()->create(['status' => 'pending']);
    $token = capabilityUser('places.approve')->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertForbidden();

    expect($place->fresh()->status)->toBe('pending')
        ->and(AdminAuditEvent::count())->toBe(0);
});

it('still refuses a session without the capability', function () {
    $place = Place::factory()->create(['status' => 'pending']);

    $this->actingAs(capabilityUser('places.review'))
        ->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertForbidden();

    expect($place->fresh()->status)->toBe('pending')
        ->and(AdminAuditEvent::pluck('status')->all())->toBe([403]);
});

it('counts each request once against the module limit of 60 a minute', function () {
    $reviewer = capabilityUser('places.review');

    foreach (range(1, 60) as $_) {
        $this->actingAs($reviewer)->getJson('/api/v1/admin/places')->assertOk();
    }

    $this->actingAs($reviewer)->getJson('/api/v1/admin/places')->assertTooManyRequests();
});
