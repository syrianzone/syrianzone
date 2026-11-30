<?php

namespace App\Services\Compass;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each Compass write needs: the figure roster takes
 * `compass.figures`, the persona roster `compass.personas`. The same map the
 * routes (`compass_admin:<capability>`) and the MCP tools use, applied inside
 * CompassEditor so every caller is held to it.
 */
final class CompassPolicy
{
    /** Create, edit, toggle or delete a figure, or upload its portrait. */
    public const FIGURES = PermissionCatalogue::COMPASS_FIGURES;

    /** Create, edit, toggle or delete a persona. */
    public const PERSONAS = PermissionCatalogue::COMPASS_PERSONAS;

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
