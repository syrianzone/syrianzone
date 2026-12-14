<?php

namespace App\Exceptions\Chess;

use App\Exceptions\DomainActionException;

/**
 * Domain refusal from the online «شطرنج» service. bootstrap/app.php renders
 * it as `{message}` with httpStatus().
 */
class ChessActionException extends DomainActionException
{
    public const NOT_FOUND = 'not_found';

    public const NOT_PARTICIPANT = 'not_participant';

    public const BANNED = 'banned';

    public const NO_HANDLE = 'no_handle';

    public const NOT_WAITING = 'not_waiting';

    public const NOT_ACTIVE = 'not_active';

    public const NOT_YOUR_TURN = 'not_your_turn';

    public const ILLEGAL_MOVE = 'illegal_move';

    public const STALE = 'stale';

    public const OWN_GAME = 'own_game';

    public const NOT_CREATOR = 'not_creator';

    public const NO_DRAW_OFFER = 'no_draw_offer';

    public const TOO_MANY_WAITING = 'too_many_waiting';

    public const TOO_MANY_ACTIVE = 'too_many_active';

    public static function notFound(): self
    {
        return new self(self::NOT_FOUND, 'المباراة غير موجودة');
    }

    public static function playerNotFound(): self
    {
        return new self(self::NOT_FOUND, 'اللاعب غير موجود');
    }

    public static function notParticipant(): self
    {
        return new self(self::NOT_PARTICIPANT, 'لست طرفاً في هذه المباراة');
    }

    public static function banned(): self
    {
        return new self(self::BANNED, 'حسابك موقوف عن اللعب');
    }

    public static function noHandle(): self
    {
        return new self(self::NO_HANDLE, 'اختر لقباً قبل أن تلعب');
    }

    public static function notWaiting(): self
    {
        return new self(self::NOT_WAITING, 'هذه المباراة لم تعد تنتظر خصماً');
    }

    public static function notActive(): self
    {
        return new self(self::NOT_ACTIVE, 'هذه المباراة ليست جارية');
    }

    public static function notYourTurn(): self
    {
        return new self(self::NOT_YOUR_TURN, 'ليس دورك');
    }

    public static function illegalMove(): self
    {
        return new self(self::ILLEGAL_MOVE, 'هذه النقلة غير قانونية');
    }

    public static function stale(int $ply = 0): self
    {
        return new self(self::STALE, 'تغيّرت المباراة منذ آخر تحديث، أعد المحاولة', ['ply' => $ply]);
    }

    public static function ownGame(): self
    {
        return new self(self::OWN_GAME, 'لا يمكنك الانضمام إلى مباراتك');
    }

    public static function notCreator(): self
    {
        return new self(self::NOT_CREATOR, 'يلغي المباراة من أنشأها فقط');
    }

    public static function noDrawOffer(): self
    {
        return new self(self::NO_DRAW_OFFER, 'لا يوجد عرض تعادل من خصمك');
    }

    public static function tooManyWaiting(int $limit = 3): self
    {
        return new self(self::TOO_MANY_WAITING, "لديك {$limit} مباريات تنتظر خصماً، ألغِ إحداها أولاً", ['limit' => $limit]);
    }

    public static function tooManyActive(int $limit = 20): self
    {
        return new self(self::TOO_MANY_ACTIVE, "لديك {$limit} مباراة جارية، أنهِ بعضها أولاً", ['limit' => $limit]);
    }

    public function httpStatus(): int
    {
        return match ($this->kind) {
            self::NOT_FOUND => 404,
            self::NOT_PARTICIPANT, self::BANNED, self::NOT_CREATOR => 403,
            self::ILLEGAL_MOVE => 422,
            default => 409,
        };
    }
}
