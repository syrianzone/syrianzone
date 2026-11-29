<?php

namespace App\Exceptions\Polls;

use App\Exceptions\DomainActionException;

/**
 * Domain refusal from PollEditor. The wording is what the dashboard has
 * always shown; the HTTP status is the one the routes have always returned.
 */
final class PollActionException extends DomainActionException
{
    public const CORE_POLL_RENAME = 'core_poll_rename';

    public const CORE_POLL_DELETE = 'core_poll_delete';

    public const INACTIVE_DEFAULT = 'inactive_default';

    /** The core poll backs /tierlist by its slug, so it keeps it. */
    public static function corePollRename(): self
    {
        return new self(self::CORE_POLL_RENAME, 'لا يمكن إعادة تسمية الاستطلاع الأساسي.');
    }

    public static function corePollDelete(): self
    {
        return new self(self::CORE_POLL_DELETE, 'لا يمكن حذف الاستطلاع الأساسي.');
    }

    /** "Default" is what a guest lands on, so it must be a visible category. */
    public static function inactiveDefault(): self
    {
        return new self(self::INACTIVE_DEFAULT, 'A disabled category cannot be the default one.');
    }

    public function httpStatus(): int
    {
        return match ($this->kind) {
            self::INACTIVE_DEFAULT => 422,
            default => 403,
        };
    }
}
