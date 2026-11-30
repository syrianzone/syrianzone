<?php

namespace App\Services\Users;

use App\Models\User;
use App\Support\Agents\TokenAbilities;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Collection;
use Laravel\Sanctum\NewAccessToken;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Finding agent API tokens for the token admin page. Minting and revoking
 * rules live in ApiTokenIssuer and TokenIssuer.
 */
class ApiTokens
{
    /** Most tokens the page lists. */
    public const LIST_LIMIT = 200;

    /**
     * A token that was just minted, as the page shows it once: the plaintext
     * (only its hash is stored), the capabilities it carries, and the
     * requested ones its owner does not hold (`dropped`).
     *
     * @param  array{token: NewAccessToken, abilities: array<int, string>, dropped: array<int, string>}  $issued
     * @return array{plain_text_token: string, abilities: list<string>, dropped: list<string>, expires_at: string|null}
     */
    public function minted(array $issued): array
    {
        return [
            'plain_text_token' => $issued['token']->plainTextToken,
            'abilities' => array_values($issued['abilities']),
            'dropped' => array_values($issued['dropped']),
            'expires_at' => $issued['token']->accessToken->expires_at?->toIso8601String(),
        ];
    }

    /**
     * Agent tokens, newest first, with their owner; only `$owner`'s when
     * given. Mobile app sessions are not agent tokens and are left out.
     *
     * @return Collection<int, PersonalAccessToken>
     */
    public function list(?User $owner = null): Collection
    {
        return PersonalAccessToken::query()
            ->where('tokenable_type', User::class)
            ->when($owner, fn ($q) => $q->where('tokenable_id', $owner->id))
            ->with('tokenable:id,name,role,is_banned')
            ->latest('id')
            ->limit(self::LIST_LIMIT)
            ->get()
            ->reject(fn (PersonalAccessToken $token) => TokenAbilities::isMobileToken($token))
            ->values()
            ->toBase();
    }

    /**
     * A token `$actor` may manage: any user's for a superadmin, otherwise
     * only their own. Someone else's token is a 404, not a 403, so ids
     * cannot be probed.
     *
     * @throws ModelNotFoundException
     */
    public function findManageableOrFail(User $actor, int $id): PersonalAccessToken
    {
        return PersonalAccessToken::query()
            ->where('tokenable_type', User::class)
            ->when(! $actor->isSuperAdmin(), fn ($q) => $q->where('tokenable_id', $actor->id))
            ->findOrFail($id);
    }
}
