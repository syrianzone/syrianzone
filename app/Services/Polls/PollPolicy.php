<?php

namespace App\Services\Polls;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Which capability each Polls write needs.
 *
 * The same map the routes (`polls_admin:<capability>`) and the MCP tools use,
 * applied inside PollEditor so every caller is held to it: creating a poll,
 * a category or a candidate is part of building a poll (`polls.create`);
 * changing them takes `polls.edit`; removing them takes `polls.delete`.
 */
final class PollPolicy
{
    /** Create a poll, a candidate group or a candidate. */
    public const CREATE = PermissionCatalogue::POLLS_CREATE;

    /** Change a poll, a candidate group or a candidate (archive and restore included). */
    public const EDIT = PermissionCatalogue::POLLS_EDIT;

    /** Delete a poll, a candidate group or a candidate. */
    public const DELETE = PermissionCatalogue::POLLS_DELETE;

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
