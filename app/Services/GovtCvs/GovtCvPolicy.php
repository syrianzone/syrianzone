<?php

namespace App\Services\GovtCvs;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each GovtCvs write needs.
 *
 * The same map the routes (`govtcvs_admin:<capability>`) and the MCP tools
 * (`$permissions`) use, applied inside GovtOfficialEditor and
 * GovtTenureTracker so every caller is held to it.
 */
final class GovtCvPolicy
{
    /** Create a new official. */
    public const CREATE = PermissionCatalogue::GOVTCVS_CREATE;

    /** Edit an official, its CV entries, sources, aliases, portrait and tenures. */
    public const EDIT = PermissionCatalogue::GOVTCVS_EDIT;

    /** Publish or archive an official. */
    public const PUBLISH = PermissionCatalogue::GOVTCVS_PUBLISH;

    /** Delete an official. */
    public const DELETE = PermissionCatalogue::GOVTCVS_DELETE;

    /** Create, edit or delete government office slots. */
    public const SLOTS = PermissionCatalogue::GOVTCVS_SLOTS;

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
