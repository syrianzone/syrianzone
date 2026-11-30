<?php

namespace App\Services\GovApps;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each government-apps write needs: the same map the admin
 * routes (`govapps_admin:<capability>`) and the MCP tools declare, applied
 * inside GovAppService so every caller is held to it.
 */
final class GovAppPolicy
{
    public const CREATE = PermissionCatalogue::GOVAPPS_CREATE;

    public const EDIT = PermissionCatalogue::GOVAPPS_EDIT;

    /** Showing or hiding an app. */
    public const TOGGLE = PermissionCatalogue::GOVAPPS_TOGGLE;

    public const DELETE = PermissionCatalogue::GOVAPPS_DELETE;

    public const REORDER = PermissionCatalogue::GOVAPPS_REORDER;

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
