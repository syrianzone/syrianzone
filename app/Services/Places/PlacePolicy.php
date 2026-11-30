<?php

namespace App\Services\Places;

use App\Exceptions\ActionNotAllowed;
use App\Models\Place;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each Places write needs, and when a place's owner may act
 * without one.
 *
 * The same map the routes (`places_admin:<capability>`) and the MCP tools
 * use, applied inside PlaceModerationService and PlaceMergeService so every
 * caller is held to it.
 *
 * The owner of a place may edit it, manage its photos and delete it without
 * any staff capability: that is the "my places" surface. Ownership counts
 * only for a signed-in person (a browser session or a first-party token); an
 * MCP agent always needs the capability, even on its owner's own place.
 */
final class PlacePolicy
{
    /** Approve or reject a pending place, or unpublish an approved one. */
    public const APPROVE = PermissionCatalogue::PLACES_APPROVE;

    /** Edit a place's details or add a photo to it. */
    public const EDIT = PermissionCatalogue::PLACES_EDIT;

    /** Rotate, replace or delete an existing photo. */
    public const MODERATE_PHOTOS = PermissionCatalogue::PLACES_MODERATE_PHOTOS;

    /** Delete a place. */
    public const DELETE = PermissionCatalogue::PLACES_DELETE;

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }

    /**
     * Allow the place's owner, or anyone holding the capability.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeOwnerOr(Actor $actor, Place $place, string $capability): void
    {
        if ($this->owns($actor, $place)) {
            return;
        }

        $this->authorize($actor, $capability);
    }

    private function owns(Actor $actor, Place $place): bool
    {
        return $actor->channel !== Actor::CHANNEL_AGENT
            && $actor->user !== null
            && ! $actor->user->is_banned
            && $place->user_id !== null
            && (int) $place->user_id === (int) $actor->user->id;
    }
}
