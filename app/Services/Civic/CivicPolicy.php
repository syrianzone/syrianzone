<?php

namespace App\Services\Civic;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;

/**
 * The civic datasets (border crossings, Syrian sites, House members 2026) are
 * superadmin-only: the same rule as the `superadmin` route middleware and the
 * MCP tools' gate, applied inside CivicEditor so every caller is held to it.
 *
 * An agent token is a ceiling even for a superadmin, so on that channel the
 * token must also carry the dataset's own `civic.*` ability.
 */
final class CivicPolicy
{
    /**
     * @param  string  $capability  The dataset's `civic.*` capability id.
     *
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->isSuperAdmin($capability)) {
            throw ActionNotAllowed::superadminOnly();
        }
    }
}
