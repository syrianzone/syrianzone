<?php

use App\Models\AdminAuditEvent;
use App\Models\Promise;

/*
| The Promises admin JSON API lives in routes/admin.php: a first-party Bearer
| token (the mobile app) can write to it, every write is audited, and the
| capability tags still decide who may do what.
*/

it('lets staff with a mobile token create a promise, and audits it', function () {
    $staff = moduleStaff('promises');
    $access = $staff->createToken('Phone', ['mobile']);

    $this->withToken($access->plainTextToken)
        ->postJson('/api/v1/admin/promises', promisePayload())
        ->assertCreated();

    expect(Promise::count())->toBe(1);

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.promises.store')
        ->and($event->channel)->toBe('bearer')
        ->and($event->token_id)->toBe($access->accessToken->id)
        ->and($event->user_id)->toBe($staff->id);
});

it('still refuses a mobile token without the capability', function () {
    $promise = Promise::factory()->create();
    $token = capabilityUser('promises.edit')->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->postJson("/api/v1/admin/promises/{$promise->id}/publish")
        ->assertForbidden();

    expect(AdminAuditEvent::pluck('status')->all())->toBe([403]);
});

it('reschedules only on the audited admin API, not on a page path', function () {
    expect(Route::has('admin.promises.reschedule'))->toBeFalse()
        ->and(Route::has('api.v1.admin.promises.reschedule'))->toBeTrue();

    $promise = Promise::factory()->published()->create();

    $this->actingAs(capabilityUser('promises.rule'))
        ->postJson("/admin/promises/{$promise->id}/reschedule", [])
        ->assertNotFound();
});
