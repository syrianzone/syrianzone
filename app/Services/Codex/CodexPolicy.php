<?php

namespace App\Services\Codex;

use App\Exceptions\ActionNotAllowed;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;

/**
 * Capability gate for Codex admin writes, applied inside CodexEditor so
 * web, Bearer and future MCP callers share one authorization rule.
 */
final class CodexPolicy
{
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
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeCreate(Actor $actor): void
    {
        $this->authorize($actor, PermissionCatalogue::CODEX_CREATE);
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeEdit(Actor $actor): void
    {
        $this->authorize($actor, PermissionCatalogue::CODEX_EDIT);
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeToggle(Actor $actor): void
    {
        $this->authorize($actor, PermissionCatalogue::CODEX_TOGGLE);
    }

    /**
     * @throws ActionNotAllowed<403> missing
     */
    public function authorizeDelete(Actor $actor): void
    {
        $this->authorize($actor, PermissionCatalogue::CODEX_DELETE);
    }
}
