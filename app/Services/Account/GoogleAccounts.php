<?php

namespace App\Services\Account;

use App\Models\User;

/**
 * The one account pool web and mobile sign-in share: a Google identity
 * resolves to the same `users` row on both, with its role grants, custom
 * avatar and contributions.
 */
class GoogleAccounts
{
    /**
     * Shared cross-platform user lookup/upsert by email so Web and Flutter
     * share a single account pool, role grants, custom avatar, and drafts.
     */
    public function resolve(
        string $email,
        ?string $googleId,
        ?string $name,
        ?string $avatar,
    ): User {
        // Resolve by immutable google_id first so an unrelated account cannot
        // pre-claim a victim's email. Fall back to matching by email only when
        // google_id is null (pre-seeded/legacy accounts and SUPERADMIN_EMAIL).
        // withTrashed: a soft-deleted account still holds the unique email.
        $user = null;
        if ($googleId !== null && $googleId !== '') {
            $user = User::withTrashed()->where('google_id', $googleId)->first();
        }
        if (! $user) {
            $user = User::withTrashed()
                ->where('email', $email)
                ->whereNull('google_id')
                ->first();
        }

        $superadminEmail = config('app.superadmin_email');
        $isSuperAdmin = $superadminEmail !== '' && $email === $superadminEmail;

        if ($user) {
            if ($user->trashed()) {
                $user->restore();
            }

            if ($googleId !== null && $googleId !== '' && $user->google_id === null) {
                $user->google_id = $googleId;
            }

            if ($user->email !== $email && ! User::withTrashed()->where('email', $email)->where('id', '!=', $user->id)->exists()) {
                $user->email = $email;
            }

            if ($isSuperAdmin) {
                $user->role = 'superadmin';
            }

            // Refresh the Google avatar only when the user has not uploaded a custom
            // one; a custom avatar lives under our media disk's avatars/ prefix.
            if (! $this->hasCustomAvatar($user) && $avatar !== null) {
                $user->avatar_url = $avatar;
            }

            $user->save();

            return $user;
        }

        // Self-registration: unknown emails become regular users so the
        // community can contribute (places, comments).
        return User::create([
            'email' => $email,
            'google_id' => $googleId,
            'name' => $name ?: explode('@', $email)[0],
            'password' => bcrypt(str()->random(16)),
            'role' => $isSuperAdmin ? 'superadmin' : 'user',
            'avatar_url' => $avatar,
        ]);
    }

    private function hasCustomAvatar(?User $user): bool
    {
        if (! $user || $user->avatar_url === null) {
            return false;
        }
        // Structural match on the url path (/avatars/{id}/ under any base): a
        // MEDIA_DISK switch changes the base url, and a prefix check against the
        // current disk would let the Google avatar clobber pre-switch uploads.
        $path = parse_url($user->avatar_url, PHP_URL_PATH) ?? '';

        return is_string($path) && str_contains($path, "/avatars/{$user->id}/");
    }
}
