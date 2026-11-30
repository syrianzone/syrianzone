<?php

namespace App\Exceptions;

/**
 * A service refused a write because the actor lacks the capability.
 *
 * The transports check the same capability at their edge first, so in
 * practice this fires only for a caller that skipped that check: it is the
 * service's own guarantee, not the user-facing refusal.
 */
final class ActionNotAllowed extends DomainActionException
{
    public const FORBIDDEN = 'forbidden';

    public static function missing(string $capability): self
    {
        return new self(self::FORBIDDEN, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', ['capability' => $capability]);
    }

    public static function superadminOnly(): self
    {
        return new self(self::FORBIDDEN, 'ليس لديك صلاحية لتنفيذ هذا الإجراء.', ['capability' => 'superadmin']);
    }

    public function httpStatus(): int
    {
        return 403;
    }
}
