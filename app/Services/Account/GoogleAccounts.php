<?php

namespace App\Services\Account;

use App\Exceptions\Users\AccountSignInException;
use App\Models\User;

/**
 * The one account pool web and mobile sign-in share: a Google identity
 * resolves to the same `users` row on both, with its role grants, custom
 * avatar and contributions.
 */
class GoogleAccounts
{
    private const MAX_AVATAR_URL_LENGTH = 2048;

    public function __construct(private readonly AccountDeletion $deletion) {}

    /**
     * Shared cross-platform user lookup/upsert by email so Web and Flutter
     * share a single account pool, role grants, custom avatar, and drafts.
     *
     * A deleted account answers by who deleted it: one an administrator
     * deleted is refused, one its owner deleted is reopened during the grace
     * period (and erased, then replaced by a new account, after it), and one
     * deleted before the marker existed is reopened as it always was. The
     * caller still has to refuse a banned account.
     *
     * @throws AccountSignInException<403> deletedByAdmin
     */
    public function resolve(
        string $email,
        ?string $googleId,
        ?string $name,
        ?string $avatar,
    ): User {
        $avatar = $this->normalizeAvatar($avatar);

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

        if ($user && $user->trashed()) {
            if ($user->deleted_by === AccountDeletion::BY_ADMIN) {
                throw AccountSignInException::deletedByAdmin();
            }

            if ($user->deleted_by !== AccountDeletion::BY_SELF) {
                $user->restore();
            } elseif ($user->is_banned) {
                // Refused by the caller; reopening it would also stop its erasure.
                return $user;
            } elseif ($this->deletion->graceExpired($user)) {
                $this->deletion->purge($user);
                $user = null;
            } else {
                $this->deletion->reactivate($user);
            }
        }

        if ($user) {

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
        $created = new User;
        $created->forceFill([
            'email' => $email,
            'google_id' => $googleId,
            'name' => $name ?: explode('@', $email)[0],
            'password' => bcrypt(str()->random(16)),
            'role' => $isSuperAdmin ? 'superadmin' : 'user',
            'avatar_url' => $avatar,
        ])->save();

        return $created;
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

    private function normalizeAvatar(?string $avatar): ?string
    {
        if ($avatar === null) {
            return null;
        }

        $trimmed = trim($avatar);
        if ($trimmed === '' || strlen($trimmed) > self::MAX_AVATAR_URL_LENGTH) {
            return null;
        }

        return $trimmed;
    }
}
