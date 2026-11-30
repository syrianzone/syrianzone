<?php

namespace App\Services\Wildlife;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each change to the wildlife guide needs: the same map the
 * MCP tools declare, applied inside WildlifeEditor so every caller is held to
 * it. Writing a draft and publishing it are separate capabilities, which is
 * what lets the guide ask for a second reviewer.
 */
final class WildlifePolicy
{
    /** Add a species, write or discard its draft, or move it in the guide. */
    public const EDIT = PermissionCatalogue::WILDLIFE_EDIT;

    /** Publish a draft, or take a species off the public site. */
    public const PUBLISH = PermissionCatalogue::WILDLIFE_PUBLISH;

    public const DELETE = PermissionCatalogue::WILDLIFE_DELETE;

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
