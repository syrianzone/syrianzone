<?php

namespace App\Models;

use App\Support\Chess\ChessPosition;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * One online «شطرنج» game. `moves` is the whole game as space-separated UCI
 * moves from the initial position; App\Services\Chess\ChessGames is the only
 * writer.
 *
 * Clocks: `white_ms` and `black_ms` are each side's bank when the current
 * turn began (`turn_started_ms`, epoch ms). Only the side to move is ticking.
 * In a live pace the banks start after both sides made their first move;
 * until then each first move has FIRST_MOVE_SECONDS. A daily game gives
 * every move a fresh day.
 *
 * @property int $id
 * @property string $code
 * @property int|null $creator_id
 * @property int|null $white_id
 * @property int|null $black_id
 * @property string $status
 * @property string $pace
 * @property int $initial_seconds
 * @property int $increment_seconds
 * @property string $moves
 * @property int $ply
 * @property string $fen
 * @property int $white_ms
 * @property int $black_ms
 * @property int|null $turn_started_ms
 * @property string|null $draw_offer
 * @property string|null $winner
 * @property string|null $end_reason
 * @property bool $rated
 * @property int|null $rating_change_white
 * @property int|null $rating_change_black
 * @property int $version
 * @property Carbon|null $turn_deadline_at
 * @property Carbon|null $finished_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
class ChessGame extends Model
{
    use HasFactory;

    public const WAITING = 'waiting';

    public const ACTIVE = 'active';

    public const FINISHED = 'finished';

    public const CANCELLED = 'cancelled';

    /** Each pace: the bank in seconds and the increment per move. Daily is a day per move. */
    public const PACES = [
        'blitz' => ['initial' => 300, 'increment' => 3],
        'rapid' => ['initial' => 600, 'increment' => 5],
        'daily' => ['initial' => 86400, 'increment' => 0],
    ];

    /** In a live pace, the time each side has for its first move before the game is aborted. */
    public const FIRST_MOVE_SECONDS = 60;

    protected $fillable = [
        'code', 'creator_id', 'white_id', 'black_id', 'status', 'pace', 'initial_seconds', 'increment_seconds',
        'moves', 'ply', 'fen', 'white_ms', 'black_ms', 'turn_started_ms', 'draw_offer', 'winner', 'end_reason',
        'rated', 'rating_change_white', 'rating_change_black', 'version', 'turn_deadline_at', 'finished_at',
    ];

    protected $attributes = [
        'moves' => '',
        'ply' => 0,
        'fen' => ChessPosition::INITIAL_FEN,
        'rated' => false,
        'version' => 1,
    ];

    protected function casts(): array
    {
        return [
            'creator_id' => 'integer',
            'white_id' => 'integer',
            'black_id' => 'integer',
            'initial_seconds' => 'integer',
            'increment_seconds' => 'integer',
            'ply' => 'integer',
            'white_ms' => 'integer',
            'black_ms' => 'integer',
            'turn_started_ms' => 'integer',
            'rated' => 'boolean',
            'rating_change_white' => 'integer',
            'rating_change_black' => 'integer',
            'version' => 'integer',
            'turn_deadline_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    /** 'w' or 'b' for a player, null for anyone else. */
    public function sideOf(?User $user): ?string
    {
        if ($user === null) {
            return null;
        }

        return match ($user->id) {
            $this->white_id => ChessPosition::WHITE,
            $this->black_id => ChessPosition::BLACK,
            default => null,
        };
    }

    /** The seat the creator took. */
    public function creatorSide(): string
    {
        return $this->creator_id !== null && $this->creator_id === $this->black_id ? ChessPosition::BLACK : ChessPosition::WHITE;
    }

    /** The side to move. */
    public function turn(): string
    {
        return $this->ply % 2 === 0 ? ChessPosition::WHITE : ChessPosition::BLACK;
    }

    public function isDaily(): bool
    {
        return $this->pace === 'daily';
    }

    /** The side whose bank is running down, or null (not active, or a live first move). */
    public function runningSide(): ?string
    {
        if ($this->status !== self::ACTIVE || $this->turn_started_ms === null) {
            return null;
        }

        return $this->isDaily() || $this->ply >= 2 ? $this->turn() : null;
    }

    public function bank(string $side): int
    {
        return $side === ChessPosition::WHITE ? $this->white_ms : $this->black_ms;
    }

    /** When the side to move runs out of time (epoch ms), or null with no clock running. */
    public function deadlineMs(): ?int
    {
        if ($this->status === self::WAITING) {
            return $this->turn_deadline_at?->getTimestampMs();
        }
        if ($this->status !== self::ACTIVE || $this->turn_started_ms === null) {
            return null;
        }
        $allowance = $this->runningSide() === null ? self::FIRST_MOVE_SECONDS * 1000 : $this->bank($this->turn());

        return $this->turn_started_ms + $allowance;
    }

    /** A waiting game nobody joined in time, or an active one whose mover ran out of time. */
    public function isOverdue(?int $nowMs = null): bool
    {
        $deadline = $this->deadlineMs();

        return $deadline !== null && $deadline <= ($nowMs ?? now()->getTimestampMs());
    }
}
