<?php

namespace App\Services\Civic;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;

/**
 * The civic datasets (border crossings, Syrian sites, House members 2026) are
 * superadmin-only: the same rule as the `superadmin` route middleware and the
 * MCP tools' gate, applied inside CivicEditor so every caller is held to it.
 */
final class CivicPolicy
{
    /**
     * @throws ActionNotAllowed<403> superadminOnly
     */
    public function authorize(Actor $actor): void
    {
        if (! $actor->isSuperAdmin()) {
            throw ActionNotAllowed::superadminOnly();
        }
    }
}
