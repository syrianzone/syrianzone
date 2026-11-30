<?php

use App\Models\AdminAuditEvent;
use App\Models\Place;

/*
| The Places admin JSON API lives in routes/admin.php: a first-party Bearer
| token (the mobile app) can moderate with it, every write is audited, and
| the capability tags still decide who may do what.
*/

it('lets a moderator with a mobile token approve a place, and audits it', function () {
    $place = Place::factory()->create(['status' => 'pending']);
    $moderator = capabilityUser('places.approve');
    $access = $moderator->createToken('Phone', ['mobile']);

    $this->withToken($access->plainTextToken)
        ->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertOk();

    expect($place->fresh()->status)->toBe('approved');

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.places.approve')
        ->and($event->channel)->toBe('bearer')
        ->and($event->token_id)->toBe($access->accessToken->id)
        ->and($event->user_id)->toBe($moderator->id);
});

it('still refuses a mobile token without the capability', function () {
    $place = Place::factory()->create(['status' => 'pending']);
    $token = capabilityUser('places.review')->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->postJson("/api/v1/admin/places/{$place->id}/approve")
        ->assertForbidden();

    expect($place->fresh()->status)->toBe('pending')
        ->and(AdminAuditEvent::pluck('status')->all())->toBe([403]);
});

it('counts each request once against the module limit of 60 a minute', function () {
    $token = capabilityUser('places.review')->createToken('Phone', ['mobile'])->plainTextToken;

    foreach (range(1, 60) as $_) {
        $this->withToken($token)->getJson('/api/v1/admin/places')->assertOk();
    }

    $this->withToken($token)->getJson('/api/v1/admin/places')->assertTooManyRequests();
});
