<?php

namespace App\Services\Cards;

use App\Events\CardTableUpdated;
use App\Exceptions\Arbaa\ArbaaActionException;
use App\Exceptions\Cards\CardActionException;
use App\Models\ArbaaPlayer;
use App\Models\CardPlayer;
use App\Models\CardTable;
use App\Models\User;
use App\Services\Arbaa\ArbaaGames;
use App\Support\Cards\CardGame;
use App\Support\Cards\IllegalAction;
use App\Support\Cards\TarneebGame;
use App\Support\Cards\TrixGame;
use App\Support\Race\BarsisGame;
use App\Support\Race\LudoGame;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Online tables for «طرنيب», «تركس», «لودو» and «برسيس»: seats, the computer in
 * empty seats, turn clocks and ratings. The rules are App\Support\Cards and
 * App\Support\Race (the PHP side of the offline games, pinned by the parity
 * fixtures); this is the table around them, the same for every game. A card
 * table has four seats; a race table has the two to four its creator picked
 * (`players`), and its dice are drawn on the server by the game itself.
 *
 * A table waits until its creator starts it (or its last seat fills); empty
 * seats then belong to the computer. Each player has TURN_MS per action. One
 * who runs out of time is marked away and the computer plays the seat until the
 * player comes back (reclaim, or just plays when it is their turn again). When
 * every player at the table is away, nothing moves; after ABANDON_MS the game
 * ends unrated.
 *
 * The table acts by itself at `due_at_ms`: a computer's action (BOT_MS after
 * the turn began, plus TRICK_HOLD_MS after a finished trick or a doubling so
 * people see it), a timed-out turn, the next deal (ROUND_HOLD_MS after one
 * ends), or the end of a question to several seats (DOUBLING_MS after it was
 * asked, whoever holds what; silence is no answer, not an absence). Like the
 * chess clocks this is settled lazily, whenever a table is read or written,
 * step by step in table time, and `cards:sweep` settles the tables nobody
 * looks at. Clients fetch the table when it is due.
 *
 * Every write holds the table row (`lockForUpdate`) in one transaction. An
 * action carries the `step` its client saw (actions applied so far); a stale
 * one is refused, so a double submit cannot apply twice.
 *
 * Ratings are per game (card_players), Elo from 1200. A table is rated when
 * players sit in at least two scoring units (teams, or seats in solo Trix).
 * Each player is compared with every player in another unit, by final score,
 * and K is shared among those comparisons. A seat the computer took over still
 * counts for its player: leaving a game does not escape its result.
 */
class CardTables
{
    public const WAITING_MS = 7_200_000;

    public const TURN_MS = 30_000;

    public const BOT_MS = 900;

    public const TRICK_HOLD_MS = 1_600;

    public const DOUBLING_MS = 12_000;

    public const ROUND_HOLD_MS = 6_000;

    public const ABANDON_MS = 300_000;

    public const MAX_WAITING = 2;

    public const MAX_ACTIVE = 5;

    public const K = 32;

    public const LEADERBOARD_PER_PAGE = 50;

    /** The most table steps one settlement applies, so a read stays quick. */
    private const MAX_STEPS = 400;

    private const CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

    public function __construct(
        private readonly CardPresenter $presenter,
        private readonly ArbaaGames $handles,
    ) {}

    public static function engine(string $game): CardGame
    {
        return match ($game) {
            'tarneeb' => new TarneebGame,
            'trix' => new TrixGame,
            'ludo' => new LudoGame,
            'barsis' => new BarsisGame,
            default => throw CardActionException::notFound(),
        };
    }

    // --- Players -----------------------------------------------------------

    /**
     * The account's handle and record in `$game`, or null before it picks a handle.
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}|null
     */
    public function me(User $user, string $game): ?array
    {
        $handle = $this->handles->playerOf($user)?->handle;
        if ($handle === null) {
            return null;
        }
        $player = CardPlayer::query()->where('game', $game)->where('user_id', $user->id)->first();

        return $this->presenter->player($handle, $player, $player === null ? null : $this->rankOf($player));
    }

    /**
     * Pick or change the account's games handle (shared with every online game).
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}
     *
     * @throws ArbaaActionException<403> banned
     * @throws ArbaaActionException<409> handleTaken
     */
    public function setHandle(User $user, string $game, string $handle): array
    {
        $this->handles->setHandle($user, $handle);

        return $this->me($user, $game) ?? throw CardActionException::noHandle();
    }

    /** Rank among rated players of the game (ties share), or null before a rated game. */
    public function rankOf(CardPlayer $player): ?int
    {
        if ($player->games === 0) {
            return null;
        }

        return $this->ranked($player->game)->where('card_players.rating', '>', $player->rating)->count() + 1;
    }

    /**
     * A page of a game's leaderboard, best rating first.
     *
     * @return array{players: list<array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}>, total: int}
     */
    public function leaderboard(string $game, int $page = 1, int $perPage = self::LEADERBOARD_PER_PAGE): array
    {
        $page = max(1, $page);
        $total = $this->ranked($game)->count();
        $rows = $this->ranked($game)
            ->select(['card_players.*', 'arbaa_players.handle as handle'])
            ->orderByDesc('card_players.rating')
            ->orderByDesc('card_players.wins')
            ->orderBy('arbaa_players.handle_key')
            ->offset(($page - 1) * $perPage)
            ->limit($perPage)
            ->get();

        $players = [];
        $previous = null;
        $rank = 0;
        foreach ($rows as $i => $player) {
            if ($previous === null) {
                $rank = $this->rankOf($player) ?? 0;
            } elseif ($player->rating !== $previous) {
                $rank = ($page - 1) * $perPage + $i + 1;
            }
            $previous = $player->rating;
            $players[] = $this->presenter->player((string) $player->getAttribute('handle'), $player, $rank);
        }

        return ['players' => $players, 'total' => $total];
    }

    /**
     * A public profile in `$game` by handle (any case): the player, its rank and
     * its last 20 finished tables.
     *
     * @return array{player: array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}, recent: list<array<string, mixed>>}
     *
     * @throws CardActionException<404> playerNotFound
     */
    public function profile(string $game, string $handle): array
    {
        $player = $this->inGoodStanding(CardPlayer::query()->where('card_players.game', $game))
            ->select(['card_players.*', 'arbaa_players.handle as handle'])
            ->where('arbaa_players.handle_key', ArbaaPlayer::keyFor($handle))
            ->first() ?? throw CardActionException::playerNotFound();

        $recent = CardTable::query()
            ->where('game', $game)
            ->where('status', CardTable::FINISHED)
            ->seating($player->user_id)
            ->orderByDesc('finished_at')
            ->orderByDesc('id')
            ->limit(20)
            ->get();

        return [
            'player' => $this->presenter->player((string) $player->getAttribute('handle'), $player, $this->rankOf($player)),
            'recent' => $this->presenter->summaries($recent),
        ];
    }

    // --- Reads -------------------------------------------------------------

    /**
     * One table, settled first.
     *
     * @throws CardActionException<404> notFound
     */
    public function show(string $game, string $code): CardTable
    {
        $table = $this->find($game, $code);

        return $this->isDue($table) ? $this->locked($game, $code, fn () => false) : $table;
    }

    /**
     * Tables waiting for players, newest first.
     *
     * @return Collection<int, CardTable>
     */
    public function lobby(string $game): Collection
    {
        $this->settleDue(CardTable::query()->where('game', $game)->where('status', CardTable::WAITING), $game, 30);

        return CardTable::query()
            ->where('game', $game)
            ->where('status', CardTable::WAITING)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(30)
            ->get();
    }

    /**
     * The account's waiting and active tables in `$game`, newest first.
     *
     * @return Collection<int, CardTable>
     */
    public function openTablesOf(User $user, string $game): Collection
    {
        $mine = fn () => CardTable::query()
            ->where('game', $game)
            ->whereIn('status', [CardTable::WAITING, CardTable::ACTIVE])
            ->seating($user->id);

        $this->settleDue($mine(), $game, self::MAX_ACTIVE);

        return $mine()->orderByDesc('created_at')->orderByDesc('id')->limit(20)->get();
    }

    // --- Writes ------------------------------------------------------------

    /**
     * Open a table with its creator in `$seat`.
     *
     * @param  array{teams?: bool, players?: int}  $options
     *
     * @throws CardActionException<403> banned
     * @throws CardActionException<409> noHandle, tooManyWaiting, tooManyActive, noSuchSeat
     */
    public function create(User $user, string $game, array $options = [], int $seat = 0): CardTable
    {
        $this->ensureNotBanned($user);
        $options = match ($game) {
            'trix' => ['teams' => (bool) ($options['teams'] ?? false)],
            'ludo' => ['players' => LudoGame::players($options)],
            'barsis' => ['players' => BarsisGame::players($options)],
            default => [],
        };
        if ($seat >= (int) ($options['players'] ?? 4)) {
            throw CardActionException::noSuchSeat();
        }

        return DB::transaction(function () use ($user, $game, $options, $seat): CardTable {
            // Holding the handle row serialises one account's creates.
            $this->lockHandle($user);

            $waiting = CardTable::query()->where('status', CardTable::WAITING)->where('creator_id', $user->id)
                ->where('due_at_ms', '>', $this->nowMs())->count();
            if ($waiting >= self::MAX_WAITING) {
                throw CardActionException::tooManyWaiting(self::MAX_WAITING);
            }
            $this->ensureRoom($user);

            $due = $this->nowMs() + self::WAITING_MS;

            return CardTable::query()->create([
                'code' => $this->newCode(),
                'game' => $game,
                'status' => CardTable::WAITING,
                'creator_id' => $user->id,
                "seat_{$seat}" => $user->id,
                'options' => $options,
                'away' => [null, null, null, null],
                'due_at_ms' => $due,
                'due_at' => $this->second($due),
            ]);
        });
    }

    /**
     * Sit at a waiting table: in `$seat`, or the first empty one. A player
     * already seated moves to `$seat`. The table starts when every seat holds
     * a player.
     *
     * @throws CardActionException<403> banned
     * @throws CardActionException<404> notFound
     * @throws CardActionException<409> noHandle, notWaiting, seatTaken, tableFull, tooManyActive, noSuchSeat
     */
    public function join(User $user, string $game, string $code, ?int $seat = null): CardTable
    {
        $this->ensureNotBanned($user);
        if ($this->handles->playerOf($user) === null) {
            throw CardActionException::noHandle();
        }

        return $this->locked($game, $code, function (CardTable $table) use ($user, $seat): bool {
            if ($table->status !== CardTable::WAITING) {
                throw CardActionException::notWaiting();
            }
            $current = $table->seatOf($user->id);
            if ($current !== null && ($seat === null || $seat === $current)) {
                return false;
            }
            if ($seat === null) {
                $seat = collect($table->seats())->first(fn (int $s) => $table->userAt($s) === null)
                    ?? throw CardActionException::tableFull();
            } elseif (! in_array($seat, $table->seats(), true)) {
                throw CardActionException::noSuchSeat();
            } elseif ($table->userAt($seat) !== null) {
                throw CardActionException::seatTaken();
            }
            if ($current === null) {
                $this->ensureRoom($user);
            } else {
                $table->setAttribute("seat_{$current}", null);
            }
            $table->setAttribute("seat_{$seat}", $user->id);

            if (count($table->humanSeats()) === count($table->seats())) {
                $this->begin($table);
            }

            return true;
        });
    }

    /**
     * Give up a seat at a waiting table. The creator cancels instead.
     *
     * @throws CardActionException<403> banned, notParticipant
     * @throws CardActionException<404> notFound
     * @throws CardActionException<409> notWaiting, creatorStays
     */
    public function leave(User $user, string $game, string $code): CardTable
    {
        $this->ensureNotBanned($user);

        return $this->locked($game, $code, function (CardTable $table) use ($user): bool {
            $seat = $table->seatOf($user->id) ?? throw CardActionException::notParticipant();
            if ($table->status !== CardTable::WAITING) {
                throw CardActionException::notWaiting();
            }
            if ($table->creator_id === $user->id) {
                throw CardActionException::creatorStays();
            }
            $table->setAttribute("seat_{$seat}", null);

            return true;
        });
    }

    /**
     * Deal: the creator starts the table, and the computer takes every empty seat.
     *
     * @throws CardActionException<403> banned, notCreator
     * @throws CardActionException<404> notFound
     * @throws CardActionException<409> notWaiting
     */
    public function start(User $user, string $game, string $code): CardTable
    {
        $this->ensureNotBanned($user);

        return $this->locked($game, $code, function (CardTable $table) use ($user): bool {
            if ($table->creator_id !== $user->id) {
                throw CardActionException::notCreator();
            }
            if ($table->status !== CardTable::WAITING) {
                throw CardActionException::notWaiting();
            }
            $this->begin($table);

            return true;
        });
    }

    /**
     * Withdraw a table that has not started. Its creator only.
     *
     * @throws CardActionException<403> banned, notCreator
     * @throws CardActionException<404> notFound
     * @throws CardActionException<409> notWaiting
     */
    public function cancel(User $user, string $game, string $code): CardTable
    {
        $this->ensureNotBanned($user);

        return $this->locked($game, $code, function (CardTable $table) use ($user): bool {
            if ($table->creator_id !== $user->id) {
                throw CardActionException::notCreator();
            }
            if ($table->status !== CardTable::WAITING) {
                throw CardActionException::notWaiting();
            }
            $this->close($table, 'cancelled');

            return true;
        });
    }

    /**
     * Bid, pass, name trump or a contract, double, play a card, roll, or move a piece.
     * `$step` is the number of steps the client saw. A player the computer
     * stood in for takes the seat back by acting.
     *
     * @param  array{type: string, value?: int, suit?: string, card?: string, contract?: string, cards?: list<string>, piece?: int, index?: int}  $action
     *
     * @throws CardActionException<403> banned, notParticipant
     * @throws CardActionException<404> notFound
     * @throws CardActionException<409> notActive, stale, notYourTurn
     * @throws CardActionException<422> illegalMove
     */
    public function act(User $user, string $game, string $code, int $step, array $action): CardTable
    {
        $this->ensureNotBanned($user);

        return $this->locked($game, $code, function (CardTable $table) use ($user, $step, $action): bool {
            $seat = $table->seatOf($user->id) ?? throw CardActionException::notParticipant();
            if ($table->status !== CardTable::ACTIVE) {
                throw CardActionException::notActive();
            }
            if ($step !== $table->step) {
                throw CardActionException::stale($table->step);
            }
            $engine = self::engine($table->game);
            $asked = $engine->asked($table->state);
            if ($asked === null ? $engine->turn($table->state) !== $seat : ! in_array($seat, $asked, true)) {
                throw CardActionException::notYourTurn();
            }
            try {
                $next = $engine->act($table->state, $seat, $action);
            } catch (IllegalAction) {
                throw CardActionException::illegalMove();
            }
            if ($asked !== null) {
                // Kept without a new version, step or updated_at: each would tell the table that a holder has said.
                $table->state = $next;
                CardTable::withoutTimestamps(fn () => $table->save());

                return false;
            }
            $this->markBack($table, $seat);
            $this->apply($table, $engine, $next, $this->nowMs());

            return true;
        });
    }

    /**
     * Take the seat back from the computer after running out of time.
     *
     * @throws CardActionException<403> banned, notParticipant
     * @throws CardActionException<404> notFound
     * @throws CardActionException<409> notActive
     */
    public function reclaim(User $user, string $game, string $code): CardTable
    {
        $this->ensureNotBanned($user);

        return $this->locked($game, $code, function (CardTable $table) use ($user): bool {
            $seat = $table->seatOf($user->id) ?? throw CardActionException::notParticipant();
            if ($table->status !== CardTable::ACTIVE) {
                throw CardActionException::notActive();
            }
            if (! $table->isAway($seat)) {
                return false;
            }
            $this->markBack($table, $seat);
            $engine = self::engine($table->game);
            if ($engine->asked($table->state) === null) {
                $this->schedule($table, $engine, $this->nowMs(), false);
            }

            return true;
        });
    }

    /** Settle every due table; answers how many changed. */
    public function sweep(): int
    {
        $settled = 0;
        CardTable::query()
            ->whereIn('status', [CardTable::WAITING, CardTable::ACTIVE])
            ->where('due_at', '<=', now())
            ->select(['id', 'code', 'game'])
            ->chunkById(200, function ($tables) use (&$settled) {
                foreach ($tables as $table) {
                    $settled += $this->settleOne($table->game, $table->code) ? 1 : 0;
                }
            });

        return $settled;
    }

    /**
     * Player one's Elo change against player two for score `$score` (1, 0.5, 0), K = 32.
     */
    public static function eloChange(int $rating, int $opponent, float $score): float
    {
        return self::K * ($score - 1 / (1 + 10 ** (($opponent - $rating) / 400)));
    }

    // --- Internals ---------------------------------------------------------

    /**
     * Run `$change` on the locked table after settling it. `$change` answers
     * whether it changed the table and refuses by throwing before it changes
     * anything; the settlement is kept and the refusal thrown after the commit.
     *
     * @param  Closure(CardTable): bool  $change
     *
     * @throws CardActionException<404> notFound
     */
    private function locked(string $game, string $code, Closure $change): CardTable
    {
        $refusal = null;
        $changed = false;

        $table = DB::transaction(function () use ($game, $code, $change, &$refusal, &$changed): CardTable {
            $table = CardTable::query()->where('game', $game)->where('code', $code)->lockForUpdate()->first()
                ?? throw CardActionException::notFound();

            $changed = $this->settle($table, $this->nowMs());
            try {
                if ($change($table)) {
                    $changed = true;
                }
            } catch (CardActionException $e) {
                $refusal = $e;
            }

            if ($changed) {
                $table->version++;
                $table->save();
            }

            return $table;
        });

        if ($changed) {
            $this->broadcast($table);
        }
        if ($refusal !== null) {
            throw $refusal;
        }

        return $table;
    }

    private function settleOne(string $game, string $code): bool
    {
        $before = (int) CardTable::query()->where('code', $code)->value('version');

        return $this->locked($game, $code, fn () => false)->version !== $before;
    }

    /**
     * @param  Builder<CardTable>  $query
     */
    private function settleDue(Builder $query, string $game, int $limit): void
    {
        foreach ($query->where('due_at_ms', '<=', $this->nowMs())->limit($limit)->pluck('code') as $code) {
            $this->settleOne($game, $code);
        }
    }

    private function isDue(CardTable $table): bool
    {
        return in_array($table->status, [CardTable::WAITING, CardTable::ACTIVE], true)
            && $table->due_at_ms !== null && $table->due_at_ms <= $this->nowMs();
    }

    /**
     * Play the table forward to `$now`, one due step at a time, each at the
     * moment it fell due. Does not save. True when anything happened.
     */
    private function settle(CardTable $table, int $now): bool
    {
        if ($table->status === CardTable::WAITING) {
            if ($table->due_at_ms !== null && $table->due_at_ms <= $now) {
                $this->close($table, 'expired');

                return true;
            }

            return false;
        }

        $changed = false;
        for ($i = 0; $i < self::MAX_STEPS && $this->isDue($table); $i++) {
            $this->tick($table, (int) $table->due_at_ms);
            $changed = true;
        }

        return $changed;
    }

    /** The one thing the table does at `$at`. */
    private function tick(CardTable $table, int $at): void
    {
        $engine = self::engine($table->game);
        $state = $table->state;
        $seat = $engine->turn($state);

        if ($seat === null) {
            foreach ($engine->asked($state) ?? [] as $other) {
                if ($table->isBot($other) || $table->isAway($other)) {
                    $state = $engine->act($state, $other, $engine->bot($state, $other));
                }
            }
            $this->apply($table, $engine, $engine->advance($state), $at);

            return;
        }
        if ($this->everyoneAway($table)) {
            // Nobody came back in ABANDON_MS: the game ends without a result.
            $this->finish($table, $engine, 'abandoned');

            return;
        }
        if (! $table->isBot($seat) && ! $table->isAway($seat)) {
            // The player ran out of time: the computer plays the seat from now on.
            $away = $table->away;
            $away[$seat] = $at;
            $table->away = $away;
            if ($this->everyoneAway($table)) {
                $this->schedule($table, $engine, $at, false);

                return;
            }
        }
        $this->apply($table, $engine, $engine->act($state, $seat, $engine->bot($state, $seat)), $at);
    }

    /**
     * Take `$next` as the table's state at `$at`, then finish the game or set
     * when the table acts next. Does not save.
     *
     * @param  array<string, mixed>  $next
     */
    private function apply(CardTable $table, CardGame $engine, array $next, int $at): void
    {
        $held = $engine->tricksPlayed($next) > $engine->tricksPlayed($table->state);
        $table->state = $next;
        $table->step++;
        if ($engine->isOver($next)) {
            $this->finish($table, $engine, 'complete');

            return;
        }
        $this->schedule($table, $engine, $at, $held);
    }

    /** Set when the table acts next, counting from `$at`. Does not save. */
    private function schedule(CardTable $table, CardGame $engine, int $at, bool $held): void
    {
        $seat = $engine->turn($table->state);
        $due = match (true) {
            $engine->asked($table->state) !== null => $at + self::DOUBLING_MS,
            $seat === null => $at + self::ROUND_HOLD_MS,
            ! $table->isBot($seat) && ! $table->isAway($seat) => $at + self::TURN_MS,
            $this->everyoneAway($table) => $this->lastAway($table) + self::ABANDON_MS,
            default => $at + self::BOT_MS + ($held ? self::TRICK_HOLD_MS : 0),
        };
        $table->due_at_ms = $due;
        $table->due_at = $this->second($due);
    }

    /** Deal and start: empty seats become the computer. Does not save. */
    private function begin(CardTable $table): void
    {
        $engine = self::engine($table->game);
        $units = $engine->units($table->options);
        $seated = array_filter($units, fn (array $unit) => array_filter($unit, fn (int $seat) => $table->userAt($seat) !== null) !== []);

        $table->fill([
            'status' => CardTable::ACTIVE,
            'state' => $engine->start($table->options),
            'step' => 0,
            'away' => [null, null, null, null],
            'rated' => count($seated) >= 2,
            'started_at' => now(),
        ]);
        $this->schedule($table, $engine, $this->nowMs(), false);
    }

    private function markBack(CardTable $table, int $seat): void
    {
        if ($table->isAway($seat)) {
            $away = $table->away;
            $away[$seat] = null;
            $table->away = $away;
        }
    }

    /** True when no seated player is at the table (or nobody is seated at all). */
    private function everyoneAway(CardTable $table): bool
    {
        foreach ($table->humanSeats() as $seat) {
            if (! $table->isAway($seat)) {
                return false;
            }
        }

        return true;
    }

    private function lastAway(CardTable $table): int
    {
        return (int) max([0, ...array_filter($table->away, fn ($at) => $at !== null)]);
    }

    /** Cancel a table that never started. Does not save. */
    private function close(CardTable $table, string $reason): void
    {
        $table->fill([
            'status' => CardTable::CANCELLED,
            'end_reason' => $reason,
            'due_at_ms' => null,
            'due_at' => null,
            'finished_at' => now(),
        ]);
    }

    /**
     * End an active table: `complete` is rated (when the table is), and
     * `abandoned` never is. Does not save.
     */
    private function finish(CardTable $table, CardGame $engine, string $reason): void
    {
        $result = $engine->result($table->state);
        $table->fill([
            'status' => CardTable::FINISHED,
            'end_reason' => $reason,
            'result' => $result,
            'due_at_ms' => null,
            'due_at' => null,
            'finished_at' => now(),
        ]);
        if ($reason !== 'complete') {
            $table->rated = false;

            return;
        }
        if ($table->rated) {
            $this->rate($table, $engine, $result);
        }
    }

    /**
     * Elo and records for a finished table, in its transaction. Each player is
     * compared with every player of another unit by final points (a win, a
     * tie or a loss), with K shared among those comparisons.
     *
     * @param  array{totals: list<int>, winner: int|null}  $result
     */
    private function rate(CardTable $table, CardGame $engine, array $result): void
    {
        $seats = $table->humanSeats();
        $unitOf = [];
        foreach ($engine->units($table->options) as $unit => $members) {
            foreach ($members as $seat) {
                $unitOf[$seat] = $unit;
            }
        }
        $users = array_map(fn (int $seat) => (int) $table->userAt($seat), $seats);

        $now = now();
        CardPlayer::query()->insertOrIgnore(array_map(fn (int $user) => [
            'user_id' => $user, 'game' => $table->game, 'rating' => CardPlayer::INITIAL_RATING,
            'created_at' => $now, 'updated_at' => $now,
        ], $users));
        // Locked in id order, so two tables finishing at once cannot deadlock.
        $players = CardPlayer::query()->where('game', $table->game)->whereIn('user_id', $users)
            ->orderBy('user_id')->lockForUpdate()->get()->keyBy('user_id');

        $totals = $result['totals'];
        $best = max($totals);
        $changes = [null, null, null, null];
        foreach ($seats as $seat) {
            $me = $players->get($table->userAt($seat));
            $mine = $totals[$unitOf[$seat]];
            $sum = 0.0;
            $opponents = 0;
            foreach ($seats as $other) {
                if ($unitOf[$other] === $unitOf[$seat]) {
                    continue;
                }
                $theirs = $totals[$unitOf[$other]];
                $score = $mine > $theirs ? 1.0 : ($mine === $theirs ? 0.5 : 0.0);
                $sum += self::eloChange($me->rating, $players->get($table->userAt($other))->rating, $score);
                $opponents++;
            }
            $changes[$seat] = $opponents === 0 ? 0 : (int) round($sum / $opponents);
        }

        foreach ($seats as $seat) {
            $player = $players->get($table->userAt($seat));
            $unit = $unitOf[$seat];
            $player->rating += $changes[$seat];
            $player->games++;
            match (true) {
                $result['winner'] === $unit => $player->wins++,
                $result['winner'] === null && $totals[$unit] === $best => $player->draws++,
                default => $player->losses++,
            };
            $player->save();
        }
        $table->rating_changes = $changes;
    }

    private function broadcast(CardTable $table): void
    {
        try {
            CardTableUpdated::dispatch($table->code, $table->version);
        } catch (Throwable $e) {
            // Realtime is a nicety: clients poll too.
            report($e);
        }
    }

    /**
     * @throws CardActionException<404> notFound
     */
    private function find(string $game, string $code): CardTable
    {
        return CardTable::query()->where('game', $game)->where('code', $code)->first() ?? throw CardActionException::notFound();
    }

    private function nowMs(): int
    {
        return now()->getTimestampMs();
    }

    private function second(int $ms): Carbon
    {
        return Carbon::createFromTimestamp((int) ceil($ms / 1000));
    }

    /**
     * @throws CardActionException<403> banned
     */
    private function ensureNotBanned(User $user): void
    {
        if ($user->is_banned) {
            throw CardActionException::banned();
        }
    }

    /**
     * @throws CardActionException<409> noHandle
     */
    private function lockHandle(User $user): void
    {
        ArbaaPlayer::query()->lockForUpdate()->find($user->id) ?? throw CardActionException::noHandle();
    }

    /**
     * A player sits at no more than MAX_ACTIVE waiting or active tables, across every game.
     *
     * @throws CardActionException<409> tooManyActive
     */
    private function ensureRoom(User $user): void
    {
        $open = CardTable::query()->whereIn('status', [CardTable::WAITING, CardTable::ACTIVE])->seating($user->id)->count();
        if ($open >= self::MAX_ACTIVE) {
            throw CardActionException::tooManyActive(self::MAX_ACTIVE);
        }
    }

    /**
     * @param  Builder<CardPlayer>  $query
     * @return Builder<CardPlayer>
     */
    private function inGoodStanding(Builder $query): Builder
    {
        return $query
            ->join('users', 'users.id', '=', 'card_players.user_id')
            ->join('arbaa_players', 'arbaa_players.user_id', '=', 'card_players.user_id')
            ->whereNull('users.deleted_at')
            ->where('users.is_banned', false);
    }

    /**
     * @return Builder<CardPlayer>
     */
    private function ranked(string $game): Builder
    {
        return $this->inGoodStanding(CardPlayer::query()->where('card_players.game', $game))->where('card_players.games', '>', 0);
    }

    private function newCode(): string
    {
        do {
            $code = '';
            for ($i = 0; $i < 8; $i++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
        } while (CardTable::query()->where('code', $code)->exists());

        return $code;
    }
}
