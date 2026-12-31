<?php

namespace App\Services\Users;

use App\Exceptions\Users\AccountSignInException;
use App\Models\City;
use App\Models\User;
use App\Services\Account\AccountDeletion;
use App\Support\JsonMap;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Finding, creating, editing, deleting and restoring accounts for the admin's
 * user management.
 * Bans go through UserModerationService, so its refusals and the session and
 * token revocation are the same on every surface.
 */
class UserAdminService
{
    public const PER_PAGE = 25;

    public function __construct(
        private readonly UserModerationService $moderation,
    ) {}

    /**
     * Accounts matching the list filters, newest first. `$status` is
     * `active`, `banned`, `trashed` (deleted only) or anything else for all,
     * deleted included; `$role` is a role or `all`; `$q` matches the name or
     * the email.
     *
     * @return LengthAwarePaginator<int, User>
     */
    public function search(string $q, string $role, string $status): LengthAwarePaginator
    {
        $query = match ($status) {
            'trashed' => User::onlyTrashed(),
            'active' => User::query()->where('is_banned', false),
            'banned' => User::query()->where('is_banned', true),
            default => User::withTrashed(),
        };

        if ($role !== 'all') {
            $query->where('role', $role);
        }

        if ($q !== '') {
            $like = '%'.addcslashes($q, '%_\\').'%';
            $query->where(function ($sub) use ($like) {
                $sub->where('name', 'like', $like)
                    ->orWhere('email', 'like', $like);
            });
        }

        return $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString();
    }

    /**
     * Cities a transit scope can name, by Arabic name.
     *
     * @return Collection<int, City>
     */
    public function scopeCities(): Collection
    {
        return City::query()->orderBy('name_ar')->get(['id', 'name_ar']);
    }

    /**
     * A live account.
     *
     * @throws ModelNotFoundException
     */
    public function findOrFail(int|string $id): User
    {
        return User::findOrFail($id);
    }

    /**
     * An account, deleted or not.
     *
     * @throws ModelNotFoundException
     */
    public function findWithTrashedOrFail(int $id): User
    {
        return User::withTrashed()->findOrFail($id);
    }

    /**
     * A deleted account.
     *
     * @throws ModelNotFoundException
     */
    public function findTrashedOrFail(int $id): User
    {
        return User::onlyTrashed()->findOrFail($id);
    }

    public function hasOtherSuperAdmin(User $excluding): bool
    {
        return User::query()
            ->where('role', 'superadmin')
            ->where('id', '!=', $excluding->id)
            ->exists();
    }

    /**
     * Creates an account from validated UserRules::account data, banned
     * straight away when asked.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, bool $wantsBanned, ?User $actor): User
    {
        $permissions = $this->mergePermissions($data['permissions'] ?? [], []);
        $permissionScopes = $this->mergePermissionScopes(
            $data['transit_scope'] ?? [],
            [],
            $this->hasTransitPermissions($permissions),
        );

        return DB::transaction(function () use ($data, $permissions, $permissionScopes, $wantsBanned, $actor): User {
            $created = new User;
            $created->forceFill([
                'name' => trim($data['name']),
                'email' => trim($data['email']),
                'password' => Hash::make($data['password']),
                'role' => $data['role'],
                'is_banned' => false,
                'permissions' => $permissions,
                'permission_scopes' => $permissionScopes,
            ])->save();

            if ($wantsBanned) {
                $this->moderation->setBanned($created, true, $actor);
            }

            return $created->fresh();
        });
    }

    /**
     * Applies validated UserRules::account data to `$user`. Permissions keep
     * capabilities the form does not know; the transit scope keeps other
     * modules' scopes.
     *
     * @param  array<string, mixed>  $data
     */
    public function update(User $user, array $data, bool $hasBanChange, bool $targetBanned, ?User $actor): User
    {
        return DB::transaction(function () use ($user, $data, $hasBanChange, $targetBanned, $actor): User {
            $user->name = trim($data['name']);
            $user->email = trim($data['email']);
            $user->role = $data['role'];

            if (filled($data['password'] ?? null)) {
                $user->password = Hash::make($data['password']);
            }

            if (array_key_exists('permissions', $data)) {
                $user->permissions = $this->mergePermissions(
                    is_array($data['permissions']) ? $data['permissions'] : [],
                    is_array($user->permissions) ? $user->permissions : [],
                );
            }

            if (array_key_exists('transit_scope', $data)) {
                $mergedPermissions = is_array($user->permissions) ? $user->permissions : [];
                $user->permission_scopes = $this->mergePermissionScopes(
                    is_array($data['transit_scope']) ? $data['transit_scope'] : [],
                    is_array($user->permission_scopes) ? $user->permission_scopes : [],
                    $this->hasTransitPermissions($mergedPermissions),
                );
            }

            $user->save();

            // Enforce ban changes through UserModerationService so superadmin/self-ban
            // refusals and session/token revocation match every other surface.
            if ($hasBanChange && $targetBanned !== (bool) $user->is_banned) {
                $this->moderation->setBanned($user, $targetBanned, $actor);
            }

            return $user->fresh();
        });
    }

    /**
     * Deleting an account from the admin console is off-boarding: every
     * credential ends and every capability is cleared, so neither a later
     * restore nor a sign-in can bring them back. Until a superadmin restores
     * it, Google sign-in refuses the account (GoogleAccounts).
     */
    public function delete(User $user): void
    {
        DB::transaction(function () use ($user): void {
            $this->moderation->endAccess($user);

            $user->permissions = null;
            $user->permission_scopes = null;
            $user->role = 'user';
            $user->deleted_by = AccountDeletion::BY_ADMIN;
            $user->save();
            $user->delete();
        });
    }

    /**
     * Reopens a deleted account, with whatever capabilities it has left: none
     * after an admin deletion. An erased account has nothing to reopen.
     *
     * @throws AccountSignInException<422> purged
     */
    public function restore(User $user): User
    {
        // Under the purge's lock (AccountDeletion::purge): a purge running now
        // either finished first, and the account stays erased, or sees it
        // restored and leaves it alone.
        DB::transaction(function () use ($user): void {
            $row = User::withTrashed()->whereKey($user->id)->lockForUpdate()->first();
            if ($row === null || $row->purged_at !== null) {
                throw AccountSignInException::purged();
            }

            $user->deleted_by = null;
            $user->restore();
        });

        return $user->fresh();
    }

    /**
     * Merge selected known capabilities with any unknown capabilities already
     * stored on the user (such as '*' or future module capabilities), matching
     * UserResource::mergePermissionFormData().
     *
     * @param  array<int, mixed>  $submitted
     * @param  array<int, mixed>  $existing
     * @return array<int, string>
     */
    private function mergePermissions(array $submitted, array $existing): array
    {
        $known = PermissionCatalogue::all();

        $selected = array_values(array_filter(
            $known,
            fn (string $capability): bool => in_array($capability, $submitted, true),
        ));

        $existingStrings = array_values(array_filter(
            $existing,
            fn ($item): bool => is_string($item) && $item !== '',
        ));

        $unknown = array_values(array_diff($existingStrings, $known));

        return array_values(array_unique(array_merge($selected, $unknown)));
    }

    /**
     * Whether a user's stored permissions grant any transit capability
     * (including the wildcard '*' grant).
     *
     * @param  array<int, mixed>  $permissions
     */
    private function hasTransitPermissions(array $permissions): bool
    {
        if (in_array('*', $permissions, true)) {
            return true;
        }

        $transitKeys = array_keys(PermissionCatalogue::groups()['transit'] ?? []);

        foreach ($permissions as $permission) {
            if (is_string($permission) && in_array($permission, $transitKeys, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Merge submitted transit city scopes into permission_scopes while keeping
     * any non-transit module scopes intact, matching UserResource::mergePermissionFormData().
     *
     * @param  array<int, mixed>  $transitScope
     * @param  array<string, mixed>  $existingScopes
     * @return array<string, array<int, string>>|null
     */
    private function mergePermissionScopes(
        array $transitScope,
        array $existingScopes,
        bool $hasTransitPermissions = true,
    ): ?array {
        if (! $hasTransitPermissions) {
            unset($existingScopes['transit']);

            return $existingScopes === [] ? null : $existingScopes;
        }

        $cleanCities = array_values(array_unique(array_filter(
            array_map(fn ($city): string => is_string($city) ? trim($city) : '', $transitScope),
            fn (string $city): bool => $city !== '',
        )));

        if ($cleanCities !== []) {
            $existingScopes['transit'] = $cleanCities;
        } else {
            unset($existingScopes['transit']);
        }

        return $existingScopes === [] ? null : $existingScopes;
    }

    /**
     * An account as the users page lists it and as its writes answer.
     * `permission_scopes` is the stored per-module scope (null when none);
     * `transit_scope` is its transit part, as governorate ids.
     *
     * @return array{id: int, name: string, email: string, role: string, is_banned: bool, avatar_url: string|null, permissions: list<string>, effective_permissions: list<string>, permission_scopes: array<string, list<string>>|null, transit_scope: list<string>, created_at: string|null, deleted_at: string|null}
     */
    public function present(User $user): array
    {
        $scopes = is_array($user->permission_scopes) ? $user->permission_scopes : [];
        $transitScope = is_array($scopes['transit'] ?? null)
            ? array_values(array_filter($scopes['transit'], fn ($city): bool => is_string($city) && $city !== ''))
            : [];

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'is_banned' => (bool) $user->is_banned,
            'avatar_url' => $user->avatar_url,
            'permissions' => is_array($user->permissions) ? array_values($user->permissions) : [],
            'effective_permissions' => $user->effectivePermissions(),
            // A keyed map: `{}` when it is stored empty, never `[]`.
            'permission_scopes' => is_array($user->permission_scopes) ? JsonMap::of($user->permission_scopes) : null,
            'transit_scope' => $transitScope,
            'created_at' => $user->created_at?->toIso8601String(),
            'deleted_at' => $user->deleted_at?->toIso8601String(),
        ];
    }
}
