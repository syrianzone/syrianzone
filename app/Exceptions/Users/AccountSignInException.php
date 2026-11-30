<?php

namespace App\Exceptions\Users;

use App\Exceptions\DomainActionException;

/**
 * A sign-in, or a restore, refused because of how the account was deleted.
 */
class AccountSignInException extends DomainActionException
{
    /** An administrator deleted the account; only a superadmin restore reopens it. */
    public const DELETED_BY_ADMIN = 'deleted_by_admin';

    /** The account's personal data is already erased; there is nothing to restore. */
    public const PURGED = 'purged';

    public static function deletedByAdmin(): self
    {
        return new self(self::DELETED_BY_ADMIN, 'تم حذف حسابك من قبل الإدارة.');
    }

    public static function purged(): self
    {
        return new self(self::PURGED, 'لا يمكن استعادة هذا الحساب: حُذفت بياناته نهائياً.');
    }

    public function httpStatus(): int
    {
        return $this->kind === self::PURGED ? 422 : 403;
    }
}
