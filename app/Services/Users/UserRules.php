<?php

namespace App\Services\Users;

use App\Models\User;
use App\Support\Agents\TokenIssuer;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Validation\Rule;

/**
 * Validation for the admin's user management and agent token pages.
 */
class UserRules
{
    /** Roles an admin may give an account. */
    public const ROLES = ['superadmin', 'user'];

    /**
     * Creating an account (password required), or editing `$user` (password
     * optional, its own email allowed).
     *
     * @return array<string, mixed>
     */
    public static function account(?User $user = null, bool $isUpdate = false): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => [
                'required',
                'string',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($user?->id),
            ],
            'password' => $isUpdate
                ? ['nullable', 'string', 'min:8', 'max:255']
                : ['required', 'string', 'min:8', 'max:255'],
            'role' => ['required', 'string', Rule::in(self::ROLES)],
            'is_banned' => ['sometimes', 'boolean'],
            'permissions' => ['sometimes', 'array'],
            'permissions.*' => ['string'],
            'transit_scope' => ['sometimes', 'array'],
            'transit_scope.*' => ['string', 'exists:cities,id'],
        ];
    }

    /**
     * Minting an agent token. A superadmin names the owner; anyone else mints
     * for themselves, so for them the owner may be left out. Read when the
     * rules run, from the requesting user.
     *
     * @return array<string, mixed>
     */
    public static function token(): array
    {
        return [
            // A self-service user can only mint for themselves, so the owner
            // defaults to them and any other id is refused below.
            'user_id' => [Rule::requiredIf(fn () => (bool) request()->user()?->isSuperAdmin()), 'nullable', 'integer', Rule::exists('users', 'id')],
            'name' => 'required|string|max:255',
            'ttl' => ['required', Rule::in(array_keys(TokenIssuer::TTL_OPTIONS))],
            'permissions' => ['required', 'array', 'min:1'],
            'permissions.*' => [Rule::in(PermissionCatalogue::all())],
        ];
    }

    /**
     * Setting one account's banned state to an explicit value.
     *
     * @return array<string, mixed>
     */
    public static function ban(): array
    {
        return [
            'user_id' => 'required|integer|min:1',
            'is_banned' => 'required|boolean',
        ];
    }

    /**
     * The dashboard's ban request: the state the account should end in, so a
     * retried request cannot undo the first.
     *
     * @return array<string, mixed>
     */
    public static function banState(): array
    {
        return [
            // Optional for one release (ADR-0003): the previous web release
            // sends no body and means "toggle". Make it required when the
            // previous-client routes are retired.
            'banned' => 'sometimes|boolean',
        ];
    }
}
