<?php

use App\Models\AdminAuditEvent;
use App\Models\User;

/*
|--------------------------------------------------------------------------
| Users, API tokens and assets run in the admin API group
|--------------------------------------------------------------------------
|
| Their routes live in routes/admin.php, so every write is audited, and the
| first-party transport rules apply: a first-party (mobile) Bearer token can
| manage what its owner may, except minting API tokens, which stays a
| browser-session action so no token can mint itself another.
|
*/

it('audits a user account change', function () {
    $superadmin = User::factory()->superadmin()->create();
    $target = User::factory()->create(['name' => 'قبل']);

    $this->actingAs($superadmin)
        ->putJson("/api/v1/admin/users/{$target->id}", ['name' => 'بعد', 'email' => $target->email, 'role' => 'user'])
        ->assertOk();

    $event = AdminAuditEvent::sole();
    expect($event->action)->toBe('api.v1.admin.users.update')
        ->and($event->user_id)->toBe($superadmin->id);
});

it('refuses to mint an API token from a first-party bearer token', function () {
    $owner = User::factory()->superadmin()->create();
    $plain = $owner->createToken('Phone', ['mobile'])->plainTextToken;
    $this->app['auth']->forgetGuards();

    $this->withToken($plain)
        ->postJson('/api/v1/admin/api-tokens', [
            'user_id' => $owner->id, 'name' => 'from-phone', 'ttl' => '30d', 'permissions' => ['places.review'],
        ])
        ->assertForbidden();

    expect($owner->tokens()->count())->toBe(1);
});
