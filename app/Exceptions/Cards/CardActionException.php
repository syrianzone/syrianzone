<?php

namespace App\Exceptions\Cards;

use App\Exceptions\DomainActionException;

/**
 * Domain refusal from the online tables («طرنيب», «تركس», «لودو» and «برسيس»).
 * bootstrap/app.php renders it as `{message}` with httpStatus().
 */
class CardActionException extends DomainActionException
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

    public const SEAT_TAKEN = 'seat_taken';

    public const TABLE_FULL = 'table_full';

    public const NO_SUCH_SEAT = 'no_such_seat';

    public const NOT_CREATOR = 'not_creator';

    public const CREATOR_STAYS = 'creator_stays';

    public const TOO_MANY_WAITING = 'too_many_waiting';

    public const TOO_MANY_ACTIVE = 'too_many_active';

    public static function notFound(): self
    {
        return new self(self::NOT_FOUND, 'الطاولة غير موجودة');
    }

    public static function playerNotFound(): self
    {
        return new self(self::NOT_FOUND, 'اللاعب غير موجود');
    }

    public static function notParticipant(): self
    {
        return new self(self::NOT_PARTICIPANT, 'لست جالساً على هذه الطاولة');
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
        return new self(self::NOT_WAITING, 'بدأت اللعبة على هذه الطاولة أو انتهت');
    }

    public static function notActive(): self
    {
        return new self(self::NOT_ACTIVE, 'اللعبة على هذه الطاولة ليست جارية');
    }

    public static function notYourTurn(): self
    {
        return new self(self::NOT_YOUR_TURN, 'ليس دورك');
    }

    public static function illegalMove(): self
    {
        return new self(self::ILLEGAL_MOVE, 'هذه الحركة غير مسموحة في القوانين');
    }

    public static function stale(int $step = 0): self
    {
        return new self(self::STALE, 'تغيّرت الطاولة منذ آخر تحديث، أعد المحاولة', ['step' => $step]);
    }

    public static function seatTaken(): self
    {
        return new self(self::SEAT_TAKEN, 'هذا المقعد محجوز');
    }

    public static function tableFull(): self
    {
        return new self(self::TABLE_FULL, 'لا مقعد فارغ على هذه الطاولة');
    }

    public static function noSuchSeat(): self
    {
        return new self(self::NO_SUCH_SEAT, 'لا مقعد بهذا الرقم على هذه الطاولة');
    }

    public static function notCreator(): self
    {
        return new self(self::NOT_CREATOR, 'يبدأ الطاولة أو يلغيها من أنشأها فقط');
    }

    public static function creatorStays(): self
    {
        return new self(self::CREATOR_STAYS, 'صاحب الطاولة لا يغادرها، بل يلغيها');
    }

    public static function tooManyWaiting(int $limit = 2): self
    {
        return new self(self::TOO_MANY_WAITING, "لديك {$limit} طاولات تنتظر لاعبين، ألغِ إحداها أولاً", ['limit' => $limit]);
    }

    public static function tooManyActive(int $limit = 5): self
    {
        return new self(self::TOO_MANY_ACTIVE, "لديك {$limit} طاولات جارية، أنهِ بعضها أولاً", ['limit' => $limit]);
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
