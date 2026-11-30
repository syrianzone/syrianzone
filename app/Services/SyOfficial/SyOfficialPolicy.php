<?php

namespace App\Services\SyOfficial;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\Model;

/**
 * Which capability each SyOfficial write needs: the same map the admin routes
 * (`syofficial_admin:<capability>`) and the MCP tools declare, applied inside
 * SyOfficialDirectoryService so every caller is held to it.
 */
final class SyOfficialPolicy
{
    public const CREATE = PermissionCatalogue::SYOFFICIAL_CREATE;

    public const EDIT = PermissionCatalogue::SYOFFICIAL_EDIT;

    /** Showing or hiding a category or an entity. */
    public const TOGGLE = PermissionCatalogue::SYOFFICIAL_TOGGLE;

    public const DELETE = PermissionCatalogue::SYOFFICIAL_DELETE;

    public const REORDER = PermissionCatalogue::SYOFFICIAL_REORDER;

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
     * An edit of `$row`: any field but `is_active` needs EDIT, and changing
     * `is_active` needs TOGGLE. Sending the current visibility unchanged (as
     * the edit form does) needs nothing more than EDIT.
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeChanges(Actor $actor, Model $row, array $attributes): void
    {
        if (array_diff(array_keys($attributes), ['is_active']) !== []) {
            $this->authorize($actor, self::EDIT);
        }

        if (array_key_exists('is_active', $attributes) && (bool) $attributes['is_active'] !== (bool) $row->getAttribute('is_active')) {
            $this->authorize($actor, self::TOGGLE);
        }
    }
}
