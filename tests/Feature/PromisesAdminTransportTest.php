<?php

use App\Models\AdminAuditEvent;
use App\Models\Promise;

/*
| The Promises admin JSON API lives in routes/admin.php: the browser admin
| pages write to it over their session, a mobile token is refused, every write
| is audited, and the capability tags still decide who may do what.
*/

it('lets staff create a promise, and audits it', function () {
    $staff = moduleStaff('promises');

    $this->actingAs($staff)
        ->postJson('/api/v1/admin/promises', promisePayload())
        ->assertCreated();

    expect(Promise::count())->toBe(1);

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.promises.store')
        ->and($event->channel)->toBe('session')
        ->and($event->token_id)->toBeNull()
        ->and($event->user_id)->toBe($staff->id);
});

it('refuses a mobile token, whatever its owner may do', function () {
    $token = moduleStaff('promises')->createToken('Phone', ['mobile'])->plainTextToken;

    $this->withToken($token)
        ->postJson('/api/v1/admin/promises', promisePayload())
        ->assertForbidden();

    expect(Promise::count())->toBe(0)
        ->and(AdminAuditEvent::count())->toBe(0);
});

it('still refuses a session without the capability', function () {
    $promise = Promise::factory()->create();

    $this->actingAs(capabilityUser('promises.edit'))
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
