<?php

namespace App\Exceptions\Polls;

use App\Exceptions\DomainActionException;

/**
 * Domain refusal from PollEditor and VotingService. The wording is what the dashboard has
 * always shown; the HTTP status is the one the routes have always returned.
 */
final class PollActionException extends DomainActionException
{
    public const CORE_POLL_RENAME = 'core_poll_rename';

    public const CORE_POLL_DELETE = 'core_poll_delete';

    public const INACTIVE_DEFAULT = 'inactive_default';

    public const VOTING_CLOSED = 'voting_closed';

    public const ADDRESS_LIMIT = 'address_limit';

    public const GROUP_OF_ANOTHER_POLL = 'group_of_another_poll';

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

    /** A poll that is not running takes no ballots. */
    public static function votingClosed(): self
    {
        return new self(self::VOTING_CLOSED, 'التصويت في هذا الاستطلاع مغلق حالياً.');
    }

    /** Too many guest ballots from one network address in a day. */
    public static function addressLimit(): self
    {
        return new self(self::ADDRESS_LIMIT, 'وصل عدد الأصوات من شبكتك إلى الحد اليومي. سجّل الدخول لتصوّت بحسابك، أو حاول غداً.');
    }

    /** A candidate sits in a category of its own poll. */
    public static function groupOfAnotherPoll(): self
    {
        return new self(self::GROUP_OF_ANOTHER_POLL, 'الفئة المحددة لا تتبع استطلاع هذا المرشح.');
    }

    public function httpStatus(): int
    {
        return match ($this->kind) {
            self::VOTING_CLOSED => 409,
            self::ADDRESS_LIMIT => 429,
            self::INACTIVE_DEFAULT, self::GROUP_OF_ANOTHER_POLL => 422,
            default => 403,
        };
    }
}
