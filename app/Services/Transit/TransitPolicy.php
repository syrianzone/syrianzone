<?php

namespace App\Services\Transit;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each Transit write needs, and in which governorate.
 *
 * The same map the routes (`transit_admin:<capability>`) and the MCP tools
 * use, applied inside TransitAdminService so every caller is held to it.
 * Transit capabilities are scoped by governorate: a moderator may hold one
 * only in some cities, so each check names the city the record actually sits
 * in, never one the caller supplied.
 */
final class TransitPolicy
{
    /** Approve a draft: publish a new route, or apply an edit to a live one. */
    public const APPROVE = PermissionCatalogue::TRANSIT_APPROVE;

    /** Reject a draft. */
    public const REJECT = PermissionCatalogue::TRANSIT_REJECT;

    /** Change a route's status, edit it or move it. */
    public const EDIT_ROUTES = PermissionCatalogue::TRANSIT_EDIT_ROUTES;

    /** Delete a route. */
    public const DELETE_ROUTES = PermissionCatalogue::TRANSIT_DELETE_ROUTES;

    /**
     * Refuse unless the actor holds the capability in every given governorate.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeIn(Actor $actor, string $capability, ?string ...$cityIds): void
    {
        foreach ($cityIds as $cityId) {
            if (! $actor->canInCity($capability, $cityId)) {
                throw ActionNotAllowed::missing($capability);
            }
        }
    }
}
