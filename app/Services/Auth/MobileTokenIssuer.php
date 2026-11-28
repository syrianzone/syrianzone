<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Support\Agents\TokenAbilities;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\NewAccessToken;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Mints and rotates mobile session tokens (ability `mobile`).
 *
 * Every token carries its own `expires_at`, so a lost or leaked phone token
 * stops working on its own. The lifetime is per token rather than Sanctum's
 * global `expiration`, which would also cap agent tokens below the lifetime
 * their minting admin chose.
 */
final class MobileTokenIssuer
{
    public function issue(User $user, string $deviceName): NewAccessToken
    {
        return $user->createToken($deviceName, [TokenAbilities::MOBILE], $this->expiresAt());
    }

    /**
     * Replace a live mobile token with a fresh one for the same device, or
     * return null when the token was already rotated or revoked.
     *
     * Deleting the old row is the gate: two overlapping refreshes of the same
     * token both authenticate, but only one DELETE can remove the row, so only
     * that request mints a replacement. The delete and the insert share a
     * transaction, so a refresh never leaves two valid tokens behind and never
     * leaves the caller with none.
     */
    public function rotate(PersonalAccessToken $current): ?NewAccessToken
    {
        return DB::transaction(function () use ($current): ?NewAccessToken {
            if (PersonalAccessToken::whereKey($current->getKey())->delete() !== 1) {
                return null;
            }

            /** @var User $user */
            $user = $current->tokenable;

            return $this->issue($user, $current->name);
        });
    }

    public function expiresAt(): CarbonImmutable
    {
        $days = max(1, (int) config('sanctum.mobile_token_ttl_days', 90));

        return CarbonImmutable::now()->addDays($days);
    }
}
