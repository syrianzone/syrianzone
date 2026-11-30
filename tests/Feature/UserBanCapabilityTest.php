<?php

use App\Models\User;
use App\Support\Agents\TokenIssuer;
use App\Support\Permissions\PermissionCatalogue;

/*
|--------------------------------------------------------------------------
| User banning
|--------------------------------------------------------------------------
|
| Banning used to be authorised by a role list inline in the controller
| (admin / transit_admin / superadmin) and the route was declared inside the
| transit_admin group, which gated by transit capability. So a user holding only
| `transit.review_drafts` could ban anyone, while a role-based check could not
| be granted to one person without granting it to everyone sharing that role.
|
| It is now the `users.ban` capability, in its own general (non-module) group.
|
*/

it('refuses a transit capability holder from banning a user', function () {
    // The exact over-grant this move exists to close.
    $moderator = User::factory()->create([
        'role' => 'user',
        'permissions' => ['transit.review_drafts'],
    ]);

    $target = User::factory()->create();

    $this->actingAs($moderator)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertForbidden();

    expect($target->fresh()->is_banned)->toBeFalse();
});

it('refuses a transit-scoped account from banning a user', function () {
    // Holding a whole module must not imply user moderation: transit capabilities
    // say nothing about users.ban, which has to be granted in its own right.
    $staff = moduleStaff('transit');

    $target = User::factory()->create();

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertForbidden();

    expect($target->fresh()->is_banned)->toBeFalse();
});

it('lets a users.ban holder ban and unban', function () {
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['users.ban']]);
    $target = User::factory()->create();

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertOk()
        ->assertJsonPath('data.id', $target->id)
        ->assertJsonPath('data.is_banned', true)
        ->assertJsonPath('meta.message', 'تم حظر المستخدم بنجاح');

    expect($target->fresh()->is_banned)->toBeTrue();

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => false])
        ->assertOk()
        ->assertJsonPath('data.is_banned', false)
        ->assertJsonPath('meta.message', 'تم إلغاء حظر المستخدم');

    expect($target->fresh()->is_banned)->toBeFalse();
});

it('names the state, so a retried request does not undo the first', function () {
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['users.ban']]);
    $target = User::factory()->create();

    foreach ([1, 2] as $_) {
        $this->actingAs($staff)
            ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
            ->assertOk()
            ->assertExactJson([
                'data' => ['id' => $target->id, 'is_banned' => true],
                'meta' => ['message' => 'تم حظر المستخدم بنجاح'],
                // The previous release's keys; removed with the previous-release keys.
                'ok' => true,
                'is_banned' => true,
                'message' => 'تم حظر المستخدم بنجاح',
            ]);
    }

    expect($target->fresh()->is_banned)->toBeTrue();
});

it('toggles a ban request that does not say which state it wants, as the previous web release sends it', function () {
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['users.ban']]);
    $target = User::factory()->create();

    $this->actingAs($staff)->patchJson("/api/v1/admin/users/{$target->id}/ban")->assertOk();
    expect($target->fresh()->is_banned)->toBeTrue();

    $this->actingAs($staff)->patchJson("/api/v1/admin/users/{$target->id}/ban")->assertOk();
    expect($target->fresh()->is_banned)->toBeFalse();
});

it('refuses a ban state that is not a boolean', function () {
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['users.ban']]);
    $target = User::factory()->create();

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => 'maybe'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('banned');

    expect($target->fresh()->is_banned)->toBeFalse();
});

it('lets a users-scoped account ban and unban', function () {
    $staff = moduleStaff('users');
    $target = User::factory()->create();

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertOk();

    expect($target->fresh()->is_banned)->toBeTrue();
});

it('keeps superadmin and a full-catalogue account working', function () {
    // Was 'keeps admin and superadmin working', covering the two broad shapes:
    // the retired `admin` alias and superadmin. The alias is gone in phase G, so
    // the second broad shape is a `user` holding the whole catalogue — which is
    // what a formerly-`admin` account is migrated to.
    $target = User::factory()->create();

    $this->actingAs(User::factory()->withPermissions(PermissionCatalogue::all())->create())
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertOk();

    $second = User::factory()->create();
    $this->actingAs(User::factory()->create(['role' => 'superadmin']))
        ->patchJson("/api/v1/admin/users/{$second->id}/ban", ['banned' => true])
        ->assertOk();

    expect($target->fresh()->is_banned)->toBeTrue()
        ->and($second->fresh()->is_banned)->toBeTrue();
});

it('still refuses to ban a superadmin', function () {
    // Domain rule, not authorisation: stays even though the caller may act.
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['users.ban']]);
    $target = User::factory()->create(['role' => 'superadmin']);

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertForbidden()
        ->assertJsonPath('message', 'Cannot ban a superadmin');

    expect($target->fresh()->is_banned)->toBeFalse();
});

it('404s on a user that does not exist', function () {
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['users.ban']]);

    $this->actingAs($staff)
        ->patchJson('/api/v1/admin/users/999999/ban', ['banned' => true])
        ->assertNotFound();
});

it('registers users.ban as a real, grantable capability', function () {
    expect(PermissionCatalogue::isKnown('users.ban'))->toBeTrue()
        ->and(PermissionCatalogue::forModule('users'))->toBe(['users.ban'])
        ->and(PermissionCatalogue::groupMeta())->toHaveKey('users')
        ->and(PermissionCatalogue::label('users.ban'))->not->toBe('users.ban');

    // And a token can be minted carrying it, so an agent could hold it too if a
    // tool ever uses it.
    $owner = User::factory()->withPermissions(PermissionCatalogue::all())->create();
    $issued = app(TokenIssuer::class)->issue($owner, 'mod', ['users.ban']);

    expect($issued['token']->accessToken->abilities)->toBe(['users.ban']);
});

it('is granted by the wildcard', function () {
    $staff = User::factory()->create(['role' => 'user', 'permissions' => ['*']]);
    $target = User::factory()->create();

    $this->actingAs($staff)
        ->patchJson("/api/v1/admin/users/{$target->id}/ban", ['banned' => true])
        ->assertOk();
});
