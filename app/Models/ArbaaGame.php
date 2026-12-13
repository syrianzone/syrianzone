<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * One online «الأربعة تربح» game. `moves` is the whole board (the columns
 * played as the digits 1-7); App\Services\Arbaa\ArbaaGames is the only writer.
 *
 * @property int $id
 * @property string $code
 * @property int|null $player_one_id
 * @property int|null $player_two_id
 * @property string $status
 * @property string $pace
 * @property int $turn_seconds
 * @property string $moves
 * @property int $turn
 * @property int|null $winner
 * @property string|null $end_reason
 * @property list<int>|null $winning_line
 * @property bool $rated
 * @property int|null $rating_change_one
 * @property int|null $rating_change_two
 * @property int $version
 * @property Carbon|null $turn_deadline_at
 * @property Carbon|null $finished_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
class ArbaaGame extends Model
{
    use HasFactory;

    public const WAITING = 'waiting';

    public const ACTIVE = 'active';

    public const FINISHED = 'finished';

    public const CANCELLED = 'cancelled';

    /** Seconds each side has per move, by pace. */
    public const PACES = ['live' => 120, 'daily' => 86400];

    protected $fillable = [
        'code', 'player_one_id', 'player_two_id', 'status', 'pace', 'turn_seconds', 'moves', 'turn',
        'winner', 'end_reason', 'winning_line', 'rated', 'rating_change_one', 'rating_change_two',
        'version', 'turn_deadline_at', 'finished_at',
    ];

    protected $attributes = [
        'moves' => '',
        'turn' => 1,
        'rated' => false,
        'version' => 1,
    ];

    protected function casts(): array
    {
        return [
            'player_one_id' => 'integer',
            'player_two_id' => 'integer',
            'turn_seconds' => 'integer',
            'turn' => 'integer',
            'winner' => 'integer',
            'winning_line' => 'array',
            'rated' => 'boolean',
            'rating_change_one' => 'integer',
            'rating_change_two' => 'integer',
            'version' => 'integer',
            'turn_deadline_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    /** 1 for the creator, 2 for the opponent, null for anyone else. */
    public function sideOf(?User $user): ?int
    {
        if ($user === null) {
            return null;
        }

        return match ($user->id) {
            $this->player_one_id => 1,
            $this->player_two_id => 2,
            default => null,
        };
    }

    /** A waiting game nobody joined in time, or an active one whose mover ran out of time. */
    public function isOverdue(?Carbon $now = null): bool
    {
        return in_array($this->status, [self::WAITING, self::ACTIVE], true)
            && $this->turn_deadline_at !== null
            && $this->turn_deadline_at->lessThanOrEqualTo($now ?? now());
    }
}
