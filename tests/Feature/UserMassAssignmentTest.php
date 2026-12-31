<?php

use App\Models\User;

test('User::fill ignores privileged authorization and moderation attributes', function () {
    $user = User::factory()->create([
        'role' => 'user',
        'permissions' => [],
        'permission_scopes' => null,
        'is_banned' => true,
    ]);

    $user->fill([
        'name' => 'Updated Name',
        'role' => 'superadmin',
        'permissions' => ['*', 'users.manage'],
        'permission_scopes' => ['transit' => ['damascus']],
        'is_banned' => false,
    ]);
    $user->save();

    $fresh = $user->fresh();

    expect($fresh->name)->toBe('Updated Name')
        ->and($fresh->role)->toBe('user')
        ->and($fresh->permissions)->toBe([])
        ->and($fresh->permission_scopes)->toBeNull()
        ->and($fresh->is_banned)->toBeTrue();
});
