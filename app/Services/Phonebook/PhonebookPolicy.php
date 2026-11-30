<?php

namespace App\Services\Phonebook;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\Model;

/**
 * Which capability each Phonebook write needs: the same map the admin routes
 * (`phonebook_admin:<capability>`) and the MCP tools declare, applied inside
 * PhonebookDirectoryService so every caller is held to it.
 */
final class PhonebookPolicy
{
    public const CREATE = PermissionCatalogue::PHONEBOOK_CREATE;

    public const EDIT = PermissionCatalogue::PHONEBOOK_EDIT;

    /** Showing or hiding a category or an entry. */
    public const TOGGLE = PermissionCatalogue::PHONEBOOK_TOGGLE;

    public const DELETE = PermissionCatalogue::PHONEBOOK_DELETE;

    public const REORDER = PermissionCatalogue::PHONEBOOK_REORDER;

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
