<?php

namespace App\Services\Chess;

use App\Events\ChessGameUpdated;
use App\Exceptions\Arbaa\ArbaaActionException;
use App\Exceptions\Chess\ChessActionException;
use App\Models\ArbaaPlayer;
use App\Models\ChessGame;
use App\Models\ChessPlayer;
use App\Models\User;
use App\Services\Arbaa\ArbaaGames;
use App\Support\Chess\ChessPosition;
use App\Support\Chess\ChessRules;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Online «شطرنج»: games, moves, clocks, draw offers and ratings. The server is
 * the only referee (App\Support\Chess\ChessRules).
 *
 * The public handle is the account's games handle, shared with «الأربعة
 * تربح» (arbaa_players): one name per account across the online games. Chess
 * keeps its own rating and record (chess_players).
 *
 * Every write runs in one transaction holding the game row (`lockForUpdate`),
 * so two requests for the same game run one after the other. A move carries
 * the number of moves its client saw (`ply`); a mismatch is refused, so a
 * double submit or a race can never apply twice.
 *
 * Clocks are settled lazily: whenever a game is read or written, a side whose
 * time ran out loses (or draws, when the opponent could never mate), and a
 * waiting game that reached its deadline expires under the same lock. The
 * `chess:sweep` command settles the games nobody looks at through the same
 * code. After each change the game is broadcast on `chess.game.{code}`.
 */
class ChessGames
{
    /** A waiting game nobody joined within this many seconds expires. */
    public const WAITING_SECONDS = 60;

    public const MAX_WAITING = 3;

    public const MAX_ACTIVE = 20;

    /** Elo K-factor. */
    public const K = 32;

    public const LEADERBOARD_PER_PAGE = 50;

    private const CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

    public function __construct(
        private readonly ChessPresenter $presenter,
        private readonly ArbaaGames $handles,
    ) {}

    // --- Players -----------------------------------------------------------

    /**
     * The account's handle and chess record, or null before it picks a handle.
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}|null
     */
    public function me(User $user): ?array
    {
        $handle = $this->handles->playerOf($user)?->handle;
        if ($handle === null) {
            return null;
        }
        $player = ChessPlayer::query()->find($user->id);

        return $this->presenter->player($handle, $player, $player === null ? null : $this->rankOf($player));
    }

    /**
     * Pick or change the account's games handle (shared with «الأربعة تربح»).
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}
     *
     * @throws ArbaaActionException<403> banned
     * @throws ArbaaActionException<409> handleTaken
     */
    public function setHandle(User $user, string $handle): array
    {
        $this->handles->setHandle($user, $handle);

        return $this->me($user) ?? throw ChessActionException::noHandle();
    }

    /**
     * Rank among rated players (1 is the best; equal ratings share a rank),
     * or null before the player's first rated game.
     */
    public function rankOf(ChessPlayer $player): ?int
    {
        if ($player->games === 0) {
            return null;
        }

        return $this->ranked()->where('chess_players.rating', '>', $player->rating)->count() + 1;
    }

    /**
     * A page of the leaderboard: rated players of accounts in good standing,
     * best rating first.
     *
     * @return array{players: list<array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}>, total: int}
     */
    public function leaderboard(int $page = 1, int $perPage = self::LEADERBOARD_PER_PAGE): array
    {
        $page = max(1, $page);
        $total = $this->ranked()->count();
        $rows = $this->ranked()
            ->select(['chess_players.*', 'arbaa_players.handle as handle'])
            ->orderByDesc('chess_players.rating')
            ->orderByDesc('chess_players.wins')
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
                // Competition ranking: after a tie the next rank skips ahead.
                $rank = ($page - 1) * $perPage + $i + 1;
            }
            $previous = $player->rating;
            $players[] = $this->presenter->player((string) $player->getAttribute('handle'), $player, $rank);
        }

        return ['players' => $players, 'total' => $total];
    }

    /**
     * A public profile by handle (any case): the player, its rank and its
     * last 20 finished games. Only accounts that have played chess have one.
     *
     * @return array{player: array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}, recent: list<array{code: string, status: 'waiting'|'active'|'finished'|'cancelled', pace: 'blitz'|'rapid'|'daily', initial_seconds: int, increment_seconds: int, moves: list<string>, fen: string, turn: 'w'|'b', players: array{white: array{handle: string, rating: int}|null, black: array{handle: string, rating: int}|null}, creator: 'w'|'b', winner: 'w'|'b'|null, end_reason: string|null, draw_offer: 'w'|'b'|null, clock: array{white_ms: int, black_ms: int, running: 'w'|'b'|null}, turn_deadline_at: string|null, rated: bool, rating_change: array{white: int, black: int}|null, created_at: string, updated_at: string, server_now: string, version: int}>}
     *
     * @throws ChessActionException<404> playerNotFound
     */
    public function profile(string $handle): array
    {
        $player = $this->inGoodStanding(ChessPlayer::query())
            ->select(['chess_players.*', 'arbaa_players.handle as handle'])
            ->where('arbaa_players.handle_key', ArbaaPlayer::keyFor($handle))
            ->first() ?? throw ChessActionException::playerNotFound();

        $recent = ChessGame::query()
            ->where('status', ChessGame::FINISHED)
            ->where(fn (Builder $q) => $q->where('white_id', $player->user_id)->orWhere('black_id', $player->user_id))
            ->orderByDesc('finished_at')
            ->orderByDesc('id')
            ->limit(20)
            ->get();

        return [
            'player' => $this->presenter->player((string) $player->getAttribute('handle'), $player, $this->rankOf($player)),
            'recent' => $this->presenter->games($recent),
        ];
    }

    // --- Reads -------------------------------------------------------------

    /**
     * One game, with its clock settled first.
     *
     * @throws ChessActionException<404> notFound
     */
    public function show(string $code): ChessGame
    {
        $game = ChessGame::query()->where('code', $code)->first() ?? throw ChessActionException::notFound();

        return $game->isOverdue() ? $this->locked($code, fn () => false) : $game;
    }

    /**
     * Open games anyone can join, newest first.
     *
     * @return Collection<int, ChessGame>
     */
    public function lobby(): Collection
    {
        $this->settleOverdue(ChessGame::query()->where('status', ChessGame::WAITING), 30);

        return $this->availableGames()
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(30)
            ->get();
    }

    /**
     * The account's waiting and active games, newest first.
     *
     * @return Collection<int, ChessGame>
     */
    public function openGamesOf(User $user): Collection
    {
        $mine = fn () => ChessGame::query()
            ->whereIn('status', [ChessGame::WAITING, ChessGame::ACTIVE])
            ->where(fn (Builder $q) => $q->where('white_id', $user->id)->orWhere('black_id', $user->id));

        $this->settleOverdue($mine(), self::MAX_ACTIVE + self::MAX_WAITING);

        return $mine()
            ->where(fn (Builder $q) => $q->where('status', ChessGame::ACTIVE)
                ->orWhereIn('id', $this->availableGames()->select('id')))
            ->orderByDesc('created_at')->orderByDesc('id')->limit(20)->get();
    }

    // --- Writes ------------------------------------------------------------

    /**
     * Match the oldest open game at the requested pace, or wait up to one
     * minute. Repeating a search does not create another seat or reset its clock.
     *
     * @throws ChessActionException<403> banned
     * @throws ChessActionException<409> noHandle, tooManyWaiting, tooManyActive
     */
    public function create(User $user, string $pace, string $colour = 'random'): ChessGame
    {
        $this->ensureNotBanned($user);

        $game = DB::transaction(function () use ($user, $pace, $colour): ChessGame {
            // Lock the queue before reading any games. A game row lock alone
            // cannot serialise two searches when there is no waiting row yet.
            DB::table('chess_matchmaking_queues')->where('pace', $pace)->lockForUpdate()->firstOrFail();

            // Lock by primary key only. Locking a scan of the status index
            // also locks gaps used when games at the other pace change status.
            $id = $this->availableGames()->where('pace', $pace)->oldest('id')->value('id');
            $slot = $id === null ? null : ChessGame::query()->lockForUpdate()->find($id);
            $this->lockPlayer($user);
            $this->ensureActiveRoom($user);

            // If another search just filled our seat, a retry (for example
            // after losing the POST response) must not open a second game.
            $matched = ChessGame::query()
                ->where('status', ChessGame::ACTIVE)
                ->where('pace', $pace)
                ->where('ply', 0)
                ->where('turn_deadline_at', '>', now())
                ->where(fn (Builder $q) => $q->where('white_id', $user->id)->orWhere('black_id', $user->id))
                ->first();
            if ($matched && ! $matched->isOverdue()) {
                return $matched;
            }

            // A direct join, cancellation or expiry may have won the race
            // before the game row was locked.
            if ($slot?->status === ChessGame::WAITING && ! $slot->isOverdue()) {
                if ($slot->creator_id !== $user->id) {
                    $this->start($slot, $user);
                    $this->saveChange($slot);
                }

                return $slot;
            }

            $waiting = $this->availableGames()->where('creator_id', $user->id)->count();
            if ($waiting >= self::MAX_WAITING) {
                throw ChessActionException::tooManyWaiting(self::MAX_WAITING);
            }

            $control = ChessGame::PACES[$pace];
            $white = match ($colour) {
                'white' => true,
                'black' => false,
                default => random_int(0, 1) === 0,
            };

            return ChessGame::query()->create([
                'code' => $this->newCode(),
                'creator_id' => $user->id,
                'white_id' => $white ? $user->id : null,
                'black_id' => $white ? null : $user->id,
                'status' => ChessGame::WAITING,
                'pace' => $pace,
                'initial_seconds' => $control['initial'],
                'increment_seconds' => $control['increment'],
                'white_ms' => $control['initial'] * 1000,
                'black_ms' => $control['initial'] * 1000,
                'turn_deadline_at' => now()->addSeconds(self::WAITING_SECONDS),
            ]);
        }, 3);

        if ($game->wasChanged('status')) {
            $this->broadcast($game);
        }

        return $game;
    }

    /**
     * Only live searches. Old share links with day-long deadlines stay
     * available directly without putting an absent player into the queue.
     *
     * @return Builder<ChessGame>
     */
    private function availableGames(): Builder
    {
        return ChessGame::query()
            ->where('status', ChessGame::WAITING)
            ->whereIn('pace', array_keys(ChessGame::PACES))
            ->where('created_at', '>', now()->subSeconds(self::WAITING_SECONDS))
            ->where('turn_deadline_at', '>', now())
            ->where('turn_deadline_at', '<=', now()->addSeconds(self::WAITING_SECONDS))
            ->whereIn('creator_id', User::query()->select('id')->where('is_banned', false));
    }

    /** The caller holds the game row and has checked both seats. */
    private function start(ChessGame $game, User $user): void
    {
        $game->fill([
            $game->white_id === null ? 'white_id' : 'black_id' => $user->id,
            'status' => ChessGame::ACTIVE,
            'turn_started_ms' => $this->nowMs(),
        ]);
    }

    /**
     * Take the empty seat of a waiting game; the game starts and white's
     * first-move clock runs.
     *
     * @throws ChessActionException<403> banned
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> noHandle, ownGame, notWaiting, tooManyActive
     */
    public function join(User $user, string $code): ChessGame
    {
        $this->ensureNotBanned($user);
        if ($this->handles->playerOf($user) === null) {
            throw ChessActionException::noHandle();
        }

        return $this->locked($code, function (ChessGame $game) use ($user): bool {
            if ($game->creator_id === $user->id || $game->sideOf($user) !== null) {
                throw ChessActionException::ownGame();
            }
            if ($game->status !== ChessGame::WAITING || $game->isDaily()) {
                throw ChessActionException::notWaiting();
            }
            $this->lockPlayer($user);
            $this->ensureActiveRoom($user);

            $this->start($game, $user);

            return true;
        });
    }

    /**
     * Play a move in UCI. `ply` is the number of moves the client saw.
     *
     * @throws ChessActionException<403> banned, notParticipant
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> notActive, stale, notYourTurn
     * @throws ChessActionException<422> illegalMove
     */
    public function move(User $user, string $code, string $uci, int $ply): ChessGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ChessGame $game) use ($user, $uci, $ply): bool {
            $side = $game->sideOf($user) ?? throw ChessActionException::notParticipant();
            if ($game->status !== ChessGame::ACTIVE) {
                throw ChessActionException::notActive();
            }
            if ($ply !== $game->ply) {
                throw ChessActionException::stale($game->ply);
            }
            if ($side !== $game->turn()) {
                throw ChessActionException::notYourTurn();
            }

            $moves = ChessRules::split($game->moves);
            $next = ChessRules::advance($moves, $uci) ?? throw ChessActionException::illegalMove();

            // The mover's clock: a live bank loses the time thought and gains
            // the increment (from the second move of each side on); a daily
            // game gives the next move a fresh day.
            $now = $this->nowMs();
            $bank = $side === ChessPosition::WHITE ? 'white_ms' : 'black_ms';
            if ($game->isDaily()) {
                $game->{$bank} = $game->initial_seconds * 1000;
            } elseif ($game->ply >= 2) {
                $game->{$bank} = max(0, $game->{$bank} - ($now - (int) $game->turn_started_ms)) + $game->increment_seconds * 1000;
            }

            $moves[] = $uci;
            $game->fill([
                'moves' => implode(' ', $moves),
                'ply' => count($moves),
                'fen' => $next['position']->fen(),
                'turn_started_ms' => $now,
            ]);
            // A move answers the opponent's draw offer: declined.
            if ($game->draw_offer !== null && $game->draw_offer !== $side) {
                $game->draw_offer = null;
            }

            if ($next['outcome'] !== null) {
                $this->finish($game, $next['outcome']['winner'], $next['outcome']['reason']);
            } elseif ($game->ply >= ChessRules::MAX_PLIES) {
                $this->finish($game, null, 'move_limit');
            }

            return true;
        });
    }

    /**
     * Give up an active game; the opponent wins.
     *
     * @throws ChessActionException<403> banned, notParticipant
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> notActive
     */
    public function resign(User $user, string $code): ChessGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ChessGame $game) use ($user): bool {
            $side = $game->sideOf($user) ?? throw ChessActionException::notParticipant();
            if ($game->status !== ChessGame::ACTIVE) {
                throw ChessActionException::notActive();
            }
            $this->finish($game, self::other($side), 'resign');

            return true;
        });
    }

    /**
     * Offer a draw, accept the opponent's offer, or decline it. Offering when
     * the opponent already offered is accepting.
     *
     * @throws ChessActionException<403> banned, notParticipant
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> notActive, noDrawOffer
     */
    public function draw(User $user, string $code, string $action): ChessGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ChessGame $game) use ($user, $action): bool {
            $side = $game->sideOf($user) ?? throw ChessActionException::notParticipant();
            if ($game->status !== ChessGame::ACTIVE) {
                throw ChessActionException::notActive();
            }
            $offered = $game->draw_offer === self::other($side);

            if ($action === 'offer' && ! $offered) {
                if ($game->draw_offer === $side) {
                    return false;
                }
                $game->draw_offer = $side;

                return true;
            }
            if (! $offered) {
                throw ChessActionException::noDrawOffer();
            }
            if ($action === 'decline') {
                $game->draw_offer = null;

                return true;
            }
            $this->finish($game, null, 'agreement');

            return true;
        });
    }

    /**
     * Withdraw a game nobody has joined yet. Its creator only.
     *
     * @throws ChessActionException<403> banned, notCreator
     * @throws ChessActionException<404> notFound
     * @throws ChessActionException<409> notWaiting
     */
    public function cancel(User $user, string $code): ChessGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ChessGame $game) use ($user): bool {
            if ($game->creator_id !== $user->id) {
                throw ChessActionException::notCreator();
            }
            if ($game->status !== ChessGame::WAITING) {
                throw ChessActionException::notWaiting();
            }
            $this->close($game, 'cancelled');

            return true;
        });
    }

    /**
     * Settle every overdue game: active games whose mover ran out of time,
     * waiting games nobody joined. Answers how many it settled.
     */
    public function sweep(): int
    {
        $settled = 0;

        ChessGame::query()
            ->whereIn('status', [ChessGame::WAITING, ChessGame::ACTIVE])
            ->where('turn_deadline_at', '<=', now())
            ->select(['id', 'code'])
            ->chunkById(200, function ($games) use (&$settled) {
                foreach ($games as $game) {
                    $settled += $this->settle($game->code) ? 1 : 0;
                }
            });

        return $settled;
    }

    /**
     * Player one's rating change: round(K * (S - E)), E = 1 / (1 + 10^((Rb - Ra) / 400)).
     * The other player's is exactly the negative.
     */
    public static function eloChange(int $ratingWhite, int $ratingBlack, float $scoreWhite): int
    {
        return ArbaaGames::eloChange($ratingWhite, $ratingBlack, $scoreWhite);
    }

    // --- Internals ---------------------------------------------------------

    /**
     * Run `$change` on the locked game, after settling its clock. `$change`
     * answers whether it changed the game, and refuses by throwing before it
     * changes anything. The clock settlement is kept even when it refuses:
     * the refusal is thrown after the commit.
     *
     * @param  Closure(ChessGame): bool  $change
     *
     * @throws ChessActionException<404> notFound
     */
    private function locked(string $code, Closure $change): ChessGame
    {
        $refusal = null;
        $changed = false;

        $game = DB::transaction(function () use ($code, $change, &$refusal, &$changed): ChessGame {
            $game = ChessGame::query()->where('code', $code)->lockForUpdate()->first()
                ?? throw ChessActionException::notFound();

            $changed = $this->settleClock($game);

            try {
                if ($change($game)) {
                    $changed = true;
                }
            } catch (ChessActionException $e) {
                $refusal = $e;
            }

            if ($changed) {
                $this->saveChange($game);
            }

            return $game;
        });

        if ($changed) {
            $this->broadcast($game);
        }
        if ($refusal !== null) {
            throw $refusal;
        }

        return $game;
    }

    private function saveChange(ChessGame $game): void
    {
        if ($game->status === ChessGame::ACTIVE) {
            // To the second, rounded up: the sweep's query only.
            $deadline = $game->deadlineMs();
            $game->turn_deadline_at = $deadline === null ? null : Carbon::createFromTimestamp((int) ceil($deadline / 1000));
        }
        $game->version++;
        $game->save();
    }

    /** Settle one game's clock; true when that changed it. */
    private function settle(string $code): bool
    {
        $before = (int) ChessGame::query()->where('code', $code)->value('version');
        $after = $this->locked($code, fn () => false)->version;

        return $before !== $after;
    }

    /**
     * Settle overdue games among `$query` (at most `$limit`).
     *
     * @param  Builder<ChessGame>  $query
     */
    private function settleOverdue(Builder $query, int $limit): void
    {
        $codes = $query->where('turn_deadline_at', '<=', now())->limit($limit)->pluck('code');
        foreach ($codes as $code) {
            $this->settle($code);
        }
    }

    /**
     * End a game whose clock ran out. A waiting game expires. In an active
     * game the side to move loses on time, unless the opponent has nothing
     * left that could ever mate: then it is a draw. Before both sides moved,
     * the game is aborted. Does not save. True when it changed the game.
     */
    private function settleClock(ChessGame $game): bool
    {
        $now = $this->nowMs();
        if (! $game->isOverdue($now)) {
            return false;
        }

        if ($game->status === ChessGame::WAITING) {
            $this->close($game, 'expired');

            return true;
        }

        $loser = $game->turn();
        if ($game->runningSide() !== null) {
            $game->{$loser === ChessPosition::WHITE ? 'white_ms' : 'black_ms'} = 0;
            $game->turn_started_ms = $now;
        }
        $winner = self::other($loser);
        $position = ChessPosition::fromFen($game->fen);
        if ($position !== null && ! $position->hasMatingMaterial($winner)) {
            $this->finish($game, null, 'timeout_insufficient');
        } else {
            $this->finish($game, $winner, 'timeout');
        }

        return true;
    }

    /** Cancel a waiting game. Does not save. */
    private function close(ChessGame $game, string $reason): void
    {
        $game->fill([
            'status' => ChessGame::CANCELLED,
            'end_reason' => $reason,
            'turn_deadline_at' => null,
            'finished_at' => now(),
        ]);
    }

    /**
     * Finish an active game. The running clock stops where it is. A resign,
     * a timeout or an agreed draw before both sides moved is `aborted`: no
     * winner, unrated, not in anyone's record. Otherwise the result is rated
     * and both records and ratings change here, in the game's transaction.
     * Does not save the game.
     */
    private function finish(ChessGame $game, ?string $winner, string $reason): void
    {
        $running = $game->runningSide();
        if ($running !== null && $game->turn_started_ms !== null) {
            $bank = $running === ChessPosition::WHITE ? 'white_ms' : 'black_ms';
            $game->{$bank} = max(0, $game->{$bank} - ($this->nowMs() - $game->turn_started_ms));
        }

        $game->fill([
            'status' => ChessGame::FINISHED,
            'turn_deadline_at' => null,
            'turn_started_ms' => null,
            'draw_offer' => null,
            'finished_at' => now(),
        ]);

        if ($game->ply < 2 && in_array($reason, ['resign', 'timeout', 'timeout_insufficient', 'agreement'], true)) {
            $game->fill(['winner' => null, 'end_reason' => 'aborted', 'rated' => false]);

            return;
        }

        $game->fill(['winner' => $winner, 'end_reason' => $reason]);
        $this->rate($game);
    }

    /** Apply Elo and the records of a finished game. Does not save the game. */
    private function rate(ChessGame $game): void
    {
        if ($game->white_id === null || $game->black_id === null) {
            return;
        }

        // Locked in id order, so two games finishing at once cannot deadlock.
        $players = ChessPlayer::query()
            ->whereIn('user_id', [$game->white_id, $game->black_id])
            ->orderBy('user_id')
            ->lockForUpdate()
            ->get()
            ->keyBy('user_id');
        $white = $players->get($game->white_id);
        $black = $players->get($game->black_id);
        if ($white === null || $black === null) {
            return;
        }

        $score = match ($game->winner) {
            ChessPosition::WHITE => 1.0,
            ChessPosition::BLACK => 0.0,
            default => 0.5,
        };
        $change = self::eloChange($white->rating, $black->rating, $score);

        $white->rating += $change;
        $black->rating -= $change;
        foreach ([ChessPosition::WHITE => $white, ChessPosition::BLACK => $black] as $side => $player) {
            $player->games++;
            match ($game->winner) {
                null => $player->draws++,
                $side => $player->wins++,
                default => $player->losses++,
            };
            $player->save();
        }

        $game->fill(['rated' => true, 'rating_change_white' => $change, 'rating_change_black' => -$change]);
    }

    private function broadcast(ChessGame $game): void
    {
        try {
            ChessGameUpdated::dispatch($game->code, $this->presenter->game($game));
        } catch (Throwable $e) {
            // Realtime is a nicety: clients poll too, so a socket server that
            // is down must never fail the move that was just committed.
            report($e);
        }
    }

    private static function other(string $side): string
    {
        return $side === ChessPosition::WHITE ? ChessPosition::BLACK : ChessPosition::WHITE;
    }

    private function nowMs(): int
    {
        return now()->getTimestampMs();
    }

    /**
     * @throws ChessActionException<403> banned
     */
    private function ensureNotBanned(User $user): void
    {
        if ($user->is_banned) {
            throw ChessActionException::banned();
        }
    }

    /**
     * Lock the account's chess row, creating it on the first game (which
     * serialises the account's writes). The account needs a handle.
     *
     * @throws ChessActionException<409> noHandle
     */
    private function lockPlayer(User $user): ChessPlayer
    {
        if ($this->handles->playerOf($user) === null) {
            throw ChessActionException::noHandle();
        }
        $now = now();
        ChessPlayer::query()->insertOrIgnore([
            'user_id' => $user->id,
            'rating' => ChessPlayer::INITIAL_RATING,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return ChessPlayer::query()->lockForUpdate()->findOrFail($user->id);
    }

    /**
     * @throws ChessActionException<409> tooManyActive
     */
    private function ensureActiveRoom(User $user): void
    {
        $active = ChessGame::query()
            ->where('status', ChessGame::ACTIVE)
            ->where(fn (Builder $q) => $q->where('white_id', $user->id)->orWhere('black_id', $user->id))
            ->count();

        if ($active >= self::MAX_ACTIVE) {
            throw ChessActionException::tooManyActive(self::MAX_ACTIVE);
        }
    }

    /**
     * Chess players of accounts that are neither banned nor deleted, with
     * their handle joined in.
     *
     * @param  Builder<ChessPlayer>  $query
     * @return Builder<ChessPlayer>
     */
    private function inGoodStanding(Builder $query): Builder
    {
        return $query
            ->join('users', 'users.id', '=', 'chess_players.user_id')
            ->join('arbaa_players', 'arbaa_players.user_id', '=', 'chess_players.user_id')
            ->whereNull('users.deleted_at')
            ->where('users.is_banned', false);
    }

    /**
     * Players on the leaderboard: in good standing, with a rated game.
     *
     * @return Builder<ChessPlayer>
     */
    private function ranked(): Builder
    {
        return $this->inGoodStanding(ChessPlayer::query())->where('chess_players.games', '>', 0);
    }

    private function newCode(): string
    {
        do {
            $code = '';
            for ($i = 0; $i < 8; $i++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
        } while (ChessGame::query()->where('code', $code)->exists());

        return $code;
    }
}
