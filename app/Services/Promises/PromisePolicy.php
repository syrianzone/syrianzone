<?php

namespace App\Services\Promises;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each Promises write needs.
 *
 * The same map the routes (`promises_admin:<capability>`) and the MCP tools
 * use, applied inside PromiseEditor, PromiseModerationService,
 * PromiseSpeakerService and PromiseSectorService so every caller is held to it.
 */
final class PromisePolicy
{
    /** Create a promise. */
    public const CREATE = PermissionCatalogue::PROMISES_CREATE;

    /** Edit a promise and its progress updates. */
    public const EDIT = PermissionCatalogue::PROMISES_EDIT;

    /** Delete a promise. */
    public const DELETE = PermissionCatalogue::PROMISES_DELETE;

    /** Rule on a promise: verdicts, undoing them, and rescheduling. */
    public const RULE = PermissionCatalogue::PROMISES_RULE;

    /** Publish, unpublish or reject; approve or reject speakers; resolve reports. */
    public const REVIEW = PermissionCatalogue::PROMISES_REVIEW;

    /** Manage speakers and sectors. */
    public const SPEAKERS = PermissionCatalogue::PROMISES_SPEAKERS;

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
