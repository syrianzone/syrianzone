<?php

use App\Services\Account\GoogleAccounts;

test('Google sign-up persists long Google avatar URLs over 255 characters', function () {
    $longAvatar = 'https://lh3.googleusercontent.com/a-/ALV-Uj'.str_repeat('AbCdEf1234', 95).'=s96-c';
    expect(strlen($longAvatar))->toBeGreaterThan(900);

    $user = app(GoogleAccounts::class)->resolve(
        email: 'long-avatar@example.com',
        googleId: '106699615780234880881',
        name: 'Maher',
        avatar: $longAvatar,
    );

    expect($user->exists)->toBeTrue()
        ->and($user->fresh()->avatar_url)->toBe($longAvatar);
});

test('Google sign-up drops impossibly long avatar URLs instead of crashing sign-in', function () {
    $hugeAvatar = 'https://lh3.googleusercontent.com/a-/'.str_repeat('x', 2100);

    $user = app(GoogleAccounts::class)->resolve(
        email: 'huge-avatar@example.com',
        googleId: '106699615780234880882',
        name: 'User',
        avatar: $hugeAvatar,
    );

    expect($user->exists)->toBeTrue()
        ->and($user->fresh()->avatar_url)->toBeNull();
});
