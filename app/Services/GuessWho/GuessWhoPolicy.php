<?php

namespace App\Services\GuessWho;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each Guess Who editor write needs: the same one the admin
 * routes (`guesswho_admin:<capability>`) and the MCP tools declare, applied
 * inside GuessWhoEditor so every caller is held to it. The game itself
 * (rooms and moves) is public and not covered here.
 */
final class GuessWhoPolicy
{
    /** Create, edit or delete a category or a character. */
    public const MANAGE = PermissionCatalogue::GUESSWHO_MANAGE;

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }
}
