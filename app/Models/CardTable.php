<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * One online table: the card games «طرنيب» and «تركس» (four seats), or the
 * race games «لودو» and «برسيس» (two to four seats, `options.players`).
 * App\Services\Cards\CardTables is the only writer.
 *
 * `state` holds every hand in a card game, so the model hides it: nothing
 * serialises a table as is. App\Services\Cards\CardPresenter gives each
 * viewer only its own hand.
 *
 * @property int $id
 * @property string $code
 * @property string $game
 * @property string $status
 * @property int|null $creator_id
 * @property int|null $seat_0
 * @property int|null $seat_1
 * @property int|null $seat_2
 * @property int|null $seat_3
 * @property array{teams?: bool, players?: int} $options
 * @property list<int|null> $away
 * @property array<string, mixed>|null $state
 * @property int $step
 * @property int|null $due_at_ms
 * @property Carbon|null $due_at
 * @property bool $rated
 * @property array{totals: list<int>, winner: int|null}|null $result
 * @property list<int|null>|null $rating_changes
 * @property string|null $end_reason
 * @property int $version
 * @property Carbon|null $started_at
 * @property Carbon|null $finished_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
class CardTable extends Model
{
    public const WAITING = 'waiting';

    public const ACTIVE = 'active';

    public const FINISHED = 'finished';

    public const CANCELLED = 'cancelled';

    public const GAMES = ['tarneeb', 'trix', 'ludo', 'barsis'];

    /** The race games: dice or shells, pieces on a board, a seat count to choose. */
    public const RACE_GAMES = ['ludo', 'barsis'];

    public const SEATS = [0, 1, 2, 3];

    protected $fillable = [
        'code', 'game', 'status', 'creator_id', 'seat_0', 'seat_1', 'seat_2', 'seat_3', 'options', 'away', 'state',
        'step', 'due_at_ms', 'due_at', 'rated', 'result', 'rating_changes', 'end_reason', 'version', 'started_at', 'finished_at',
    ];

    protected $hidden = ['state'];

    protected $attributes = [
        'away' => '[null,null,null,null]',
        'options' => '{}',
        'step' => 0,
        'rated' => false,
        'version' => 1,
    ];

    protected function casts(): array
    {
        return [
            'creator_id' => 'integer',
            'seat_0' => 'integer',
            'seat_1' => 'integer',
            'seat_2' => 'integer',
            'seat_3' => 'integer',
            'options' => 'array',
            'away' => 'array',
            'state' => 'array',
            'step' => 'integer',
            'due_at_ms' => 'integer',
            'due_at' => 'datetime',
            'rated' => 'boolean',
            'result' => 'array',
            'rating_changes' => 'array',
            'version' => 'integer',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    /**
     * The table's seats, 0 up: four in a card game, `options.players` in a race game.
     *
     * @return list<int>
     */
    public function seats(): array
    {
        if (! in_array($this->game, self::RACE_GAMES, true)) {
            return self::SEATS;
        }

        return range(0, (int) ($this->options['players'] ?? 4) - 1);
    }

    /** The account in a seat, or null for an empty seat (a computer once the table started). */
    public function userAt(int $seat): ?int
    {
        return $this->getAttribute("seat_{$seat}");
    }

    /** The seat `$userId` sits in, or null. */
    public function seatOf(?int $userId): ?int
    {
        if ($userId === null) {
            return null;
        }
        foreach ($this->seats() as $seat) {
            if ($this->userAt($seat) === $userId) {
                return $seat;
            }
        }

        return null;
    }

    /** A seat the computer plays: empty once the table started. */
    public function isBot(int $seat): bool
    {
        return $this->status !== self::WAITING && $this->userAt($seat) === null;
    }

    public function isAway(int $seat): bool
    {
        return ($this->away[$seat] ?? null) !== null;
    }

    /**
     * Seats that hold an account.
     *
     * @return list<int>
     */
    public function humanSeats(): array
    {
        return array_values(array_filter($this->seats(), fn (int $seat) => $this->userAt($seat) !== null));
    }

    /**
     * Tables where `$userId` holds a seat.
     *
     * @param  Builder<CardTable>  $query
     * @return Builder<CardTable>
     */
    public function scopeSeating(Builder $query, int $userId): Builder
    {
        return $query->where(fn (Builder $q) => $q->where('seat_0', $userId)->orWhere('seat_1', $userId)
            ->orWhere('seat_2', $userId)->orWhere('seat_3', $userId));
    }
}
