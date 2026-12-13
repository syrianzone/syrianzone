<?php

namespace App\Services\Arbaa;

use App\Events\ArbaaGameUpdated;
use App\Exceptions\Arbaa\ArbaaActionException;
use App\Models\ArbaaGame;
use App\Models\ArbaaPlayer;
use App\Models\User;
use App\Support\Arbaa\ArbaaRules;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Online «الأربعة تربح»: handles, games, moves, clocks and ratings. The server
 * is the only referee (App\Support\Arbaa\ArbaaRules).
 *
 * Every write runs in one transaction holding the game row (`lockForUpdate`),
 * so two requests for the same game run one after the other. A move carries
 * the number of moves its client saw (`ply`); a mismatch is refused, so a
 * double submit or a race can never apply twice.
 *
 * Clocks are settled lazily: whenever a game is read or written, a side that
 * ran out of time loses and a waiting game nobody joined in a day expires,
 * under the same lock. The `arbaa:sweep` command settles the games nobody
 * looks at through the same code.
 *
 * After each change the game is broadcast on `arbaa.game.{code}`. A broadcast
 * that fails is reported and otherwise ignored: clients also poll.
 */
class ArbaaGames
{
    /** A waiting game nobody joined within this many seconds expires. */
    public const WAITING_SECONDS = 86400;

    public const MAX_WAITING = 3;

    public const MAX_ACTIVE = 20;

    /** Elo K-factor. */
    public const K = 32;

    public const LEADERBOARD_PER_PAGE = 50;

    private const CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

    public function __construct(private readonly ArbaaPresenter $presenter) {}

    // --- Players -----------------------------------------------------------

    public function playerOf(User $user): ?ArbaaPlayer
    {
        return ArbaaPlayer::query()->find($user->id);
    }

    /**
     * Pick or change the account's public handle.
     *
     * @throws ArbaaActionException<403> banned
     * @throws ArbaaActionException<409> handleTaken
     */
    public function setHandle(User $user, string $handle): ArbaaPlayer
    {
        $this->ensureNotBanned($user);
        $key = ArbaaPlayer::keyFor($handle);

        try {
            return DB::transaction(function () use ($user, $handle, $key): ArbaaPlayer {
                $taken = ArbaaPlayer::query()->where('handle_key', $key)->where('user_id', '!=', $user->id)->exists();
                if ($taken) {
                    throw ArbaaActionException::handleTaken();
                }

                $player = ArbaaPlayer::query()->lockForUpdate()->find($user->id) ?? new ArbaaPlayer(['user_id' => $user->id]);
                $player->fill(['handle' => $handle, 'handle_key' => $key])->save();

                return $player;
            });
        } catch (UniqueConstraintViolationException) {
            // Two accounts claimed the same handle at once; the index kept one.
            throw ArbaaActionException::handleTaken();
        }
    }

    /**
     * Rank among rated players (1 is the best; equal ratings share a rank),
     * or null before the player's first rated game.
     */
    public function rankOf(ArbaaPlayer $player): ?int
    {
        if ($player->games === 0) {
            return null;
        }

        return $this->ranked()->where('arbaa_players.rating', '>', $player->rating)->count() + 1;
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
            ->select('arbaa_players.*')
            ->orderByDesc('arbaa_players.rating')
            ->orderByDesc('arbaa_players.wins')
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
            $players[] = $this->presenter->player($player, $rank);
        }

        return ['players' => $players, 'total' => $total];
    }

    /**
     * A public profile by handle (any case): the player, its rank and its
     * last 20 finished games.
     *
     * @return array{player: array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}, recent: list<array{code: string, status: 'waiting'|'active'|'finished'|'cancelled', pace: 'live'|'daily', turn_seconds: int, moves: string, turn: 1|2, players: array{one: array{handle: string, rating: int}|null, two: array{handle: string, rating: int}|null}, winner: 1|2|null, end_reason: 'line'|'draw'|'resign'|'timeout'|'aborted'|'expired'|'cancelled'|null, winning_line: list<int>, rated: bool, rating_change: array{one: int, two: int}|null, turn_deadline_at: string|null, created_at: string, updated_at: string, version: int}>}
     *
     * @throws ArbaaActionException<404> playerNotFound
     */
    public function profile(string $handle): array
    {
        $player = $this->inGoodStanding(ArbaaPlayer::query())
            ->select('arbaa_players.*')
            ->where('arbaa_players.handle_key', ArbaaPlayer::keyFor($handle))
            ->first() ?? throw ArbaaActionException::playerNotFound();

        $recent = ArbaaGame::query()
            ->where('status', ArbaaGame::FINISHED)
            ->where(fn (Builder $q) => $q->where('player_one_id', $player->user_id)->orWhere('player_two_id', $player->user_id))
            ->orderByDesc('finished_at')
            ->orderByDesc('id')
            ->limit(20)
            ->get();

        return [
            'player' => $this->presenter->player($player, $this->rankOf($player)),
            'recent' => $this->presenter->games($recent),
        ];
    }

    // --- Reads -------------------------------------------------------------

    /**
     * One game, with its clock settled first.
     *
     * @throws ArbaaActionException<404> notFound
     */
    public function show(string $code): ArbaaGame
    {
        $game = ArbaaGame::query()->where('code', $code)->first() ?? throw ArbaaActionException::notFound();

        return $game->isOverdue() ? $this->locked($code, fn () => false) : $game;
    }

    /**
     * Open games anyone can join, newest first.
     *
     * @return Collection<int, ArbaaGame>
     */
    public function lobby(): Collection
    {
        $this->settleOverdue(ArbaaGame::query()->where('status', ArbaaGame::WAITING), 30);

        return ArbaaGame::query()
            ->where('status', ArbaaGame::WAITING)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(30)
            ->get();
    }

    /**
     * The account's waiting and active games, newest first.
     *
     * @return Collection<int, ArbaaGame>
     */
    public function openGamesOf(User $user): Collection
    {
        $mine = fn () => ArbaaGame::query()
            ->whereIn('status', [ArbaaGame::WAITING, ArbaaGame::ACTIVE])
            ->where(fn (Builder $q) => $q->where('player_one_id', $user->id)->orWhere('player_two_id', $user->id));

        $this->settleOverdue($mine(), self::MAX_ACTIVE + self::MAX_WAITING);

        return $mine()->orderByDesc('created_at')->orderByDesc('id')->limit(20)->get();
    }

    // --- Writes ------------------------------------------------------------

    /**
     * Open a game for anyone to join. The creator is player one and moves first.
     *
     * @throws ArbaaActionException<403> banned
     * @throws ArbaaActionException<409> noHandle, tooManyWaiting, tooManyActive
     */
    public function create(User $user, string $pace): ArbaaGame
    {
        $this->ensureNotBanned($user);

        return DB::transaction(function () use ($user, $pace): ArbaaGame {
            // Holding the player row serialises one account's creates, so two
            // at once cannot both pass the limits.
            $this->lockPlayer($user);

            $waiting = ArbaaGame::query()->where('status', ArbaaGame::WAITING)->where('player_one_id', $user->id)
                ->where('turn_deadline_at', '>', now())->count();
            if ($waiting >= self::MAX_WAITING) {
                throw ArbaaActionException::tooManyWaiting(self::MAX_WAITING);
            }
            $this->ensureActiveRoom($user);

            return ArbaaGame::query()->create([
                'code' => $this->newCode(),
                'player_one_id' => $user->id,
                'status' => ArbaaGame::WAITING,
                'pace' => $pace,
                'turn_seconds' => ArbaaGame::PACES[$pace],
                'turn' => 1,
                'turn_deadline_at' => now()->addSeconds(self::WAITING_SECONDS),
            ]);
        });
    }

    /**
     * Take the second seat of a waiting game; the game starts.
     *
     * @throws ArbaaActionException<403> banned
     * @throws ArbaaActionException<404> notFound
     * @throws ArbaaActionException<409> noHandle, ownGame, notWaiting, tooManyActive
     */
    public function join(User $user, string $code): ArbaaGame
    {
        $this->ensureNotBanned($user);
        if ($this->playerOf($user) === null) {
            throw ArbaaActionException::noHandle();
        }

        return $this->locked($code, function (ArbaaGame $game) use ($user): bool {
            if ($game->player_one_id === $user->id) {
                throw ArbaaActionException::ownGame();
            }
            if ($game->status !== ArbaaGame::WAITING) {
                throw ArbaaActionException::notWaiting();
            }
            $this->lockPlayer($user);
            $this->ensureActiveRoom($user);

            $game->fill([
                'player_two_id' => $user->id,
                'status' => ArbaaGame::ACTIVE,
                'turn' => 1,
                'turn_deadline_at' => now()->addSeconds($game->turn_seconds),
            ]);

            return true;
        });
    }

    /**
     * Drop a disc. `ply` is the number of moves the client saw.
     *
     * @throws ArbaaActionException<403> banned, notParticipant
     * @throws ArbaaActionException<404> notFound
     * @throws ArbaaActionException<409> notActive, stale, notYourTurn, columnFull
     */
    public function move(User $user, string $code, int $column, int $ply): ArbaaGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ArbaaGame $game) use ($user, $column, $ply): bool {
            $side = $game->sideOf($user) ?? throw ArbaaActionException::notParticipant();
            if ($game->status !== ArbaaGame::ACTIVE) {
                throw ArbaaActionException::notActive();
            }
            if ($ply !== strlen($game->moves)) {
                throw ArbaaActionException::stale(strlen($game->moves));
            }
            if ($side !== $game->turn) {
                throw ArbaaActionException::notYourTurn();
            }

            $state = ArbaaRules::replay($game->moves);
            $next = $state === null ? null : ArbaaRules::play($state, $column);
            if ($next === null) {
                throw ArbaaActionException::columnFull();
            }

            $game->moves = $next['moves'];
            $game->turn = $next['turn'];

            if ($next['winner'] !== null) {
                $this->finish($game, $next['winner'], 'line', $next['line']);
            } elseif ($next['draw']) {
                $this->finish($game, null, 'draw');
            } else {
                $game->turn_deadline_at = now()->addSeconds($game->turn_seconds);
            }

            return true;
        });
    }

    /**
     * Give up an active game; the opponent wins.
     *
     * @throws ArbaaActionException<403> banned, notParticipant
     * @throws ArbaaActionException<404> notFound
     * @throws ArbaaActionException<409> notActive
     */
    public function resign(User $user, string $code): ArbaaGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ArbaaGame $game) use ($user): bool {
            $side = $game->sideOf($user) ?? throw ArbaaActionException::notParticipant();
            if ($game->status !== ArbaaGame::ACTIVE) {
                throw ArbaaActionException::notActive();
            }
            $this->finish($game, ArbaaRules::other($side), 'resign');

            return true;
        });
    }

    /**
     * Withdraw a game nobody has joined yet. Its creator only.
     *
     * @throws ArbaaActionException<403> banned, notCreator
     * @throws ArbaaActionException<404> notFound
     * @throws ArbaaActionException<409> notWaiting
     */
    public function cancel(User $user, string $code): ArbaaGame
    {
        $this->ensureNotBanned($user);

        return $this->locked($code, function (ArbaaGame $game) use ($user): bool {
            if ($game->player_one_id !== $user->id) {
                throw ArbaaActionException::notCreator();
            }
            if ($game->status !== ArbaaGame::WAITING) {
                throw ArbaaActionException::notWaiting();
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

        ArbaaGame::query()
            ->whereIn('status', [ArbaaGame::WAITING, ArbaaGame::ACTIVE])
            ->where('turn_deadline_at', '<=', now())
            ->select(['id', 'code'])
            ->chunkById(200, function ($games) use (&$settled) {
                foreach ($games as $game) {
                    $settled += $this->settle($game->code) ? 1 : 0;
                }
            });

        return $settled;
    }

    // --- Internals ---------------------------------------------------------

    /**
     * Run `$change` on the locked game, after settling its clock. `$change`
     * answers whether it changed the game, and refuses by throwing before it
     * changes anything. The clock settlement is kept even when it refuses:
     * the refusal is thrown after the commit.
     *
     * @param  Closure(ArbaaGame): bool  $change
     *
     * @throws ArbaaActionException<404> notFound
     */
    private function locked(string $code, Closure $change): ArbaaGame
    {
        $refusal = null;
        $changed = false;

        $game = DB::transaction(function () use ($code, $change, &$refusal, &$changed): ArbaaGame {
            $game = ArbaaGame::query()->where('code', $code)->lockForUpdate()->first()
                ?? throw ArbaaActionException::notFound();

            $changed = $this->settleClock($game);

            try {
                if ($change($game)) {
                    $changed = true;
                }
            } catch (ArbaaActionException $e) {
                $refusal = $e;
            }

            if ($changed) {
                $game->version++;
                $game->save();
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

    /** Settle one game's clock; true when that changed it. */
    private function settle(string $code): bool
    {
        $before = (int) ArbaaGame::query()->where('code', $code)->value('version');
        $after = $this->locked($code, fn () => false)->version;

        return $before !== $after;
    }

    /**
     * Settle overdue games among `$query` (at most `$limit`).
     *
     * @param  Builder<ArbaaGame>  $query
     */
    private function settleOverdue(Builder $query, int $limit): void
    {
        $codes = $query->where('turn_deadline_at', '<=', now())->limit($limit)->pluck('code');
        foreach ($codes as $code) {
            $this->settle($code);
        }
    }

    /**
     * End a game whose clock ran out: the side to move loses an active game,
     * a waiting game expires. Does not save. True when it changed the game.
     */
    private function settleClock(ArbaaGame $game): bool
    {
        if (! $game->isOverdue()) {
            return false;
        }

        if ($game->status === ArbaaGame::WAITING) {
            $this->close($game, 'expired');
        } else {
            $this->finish($game, ArbaaRules::other($game->turn), 'timeout');
        }

        return true;
    }

    /** Cancel a waiting game. Does not save. */
    private function close(ArbaaGame $game, string $reason): void
    {
        $game->fill([
            'status' => ArbaaGame::CANCELLED,
            'end_reason' => $reason,
            'turn_deadline_at' => null,
            'finished_at' => now(),
        ]);
    }

    /**
     * Finish an active game. A resign or a timeout before both sides moved is
     * `aborted`: no winner, unrated, not in anyone's record. Otherwise the
     * result is rated and both records and ratings change here, in the
     * game's transaction. Does not save the game.
     *
     * @param  list<int>  $line
     */
    private function finish(ArbaaGame $game, ?int $winner, string $reason, array $line = []): void
    {
        $game->fill([
            'status' => ArbaaGame::FINISHED,
            'turn_deadline_at' => null,
            'finished_at' => now(),
            'winning_line' => $line,
        ]);

        if (strlen($game->moves) < 2 && in_array($reason, ['resign', 'timeout'], true)) {
            $game->fill(['winner' => null, 'end_reason' => 'aborted', 'rated' => false]);

            return;
        }

        $game->fill(['winner' => $winner, 'end_reason' => $reason]);
        $this->rate($game);
    }

    /** Apply Elo and the records of a finished game. Does not save the game. */
    private function rate(ArbaaGame $game): void
    {
        if ($game->player_one_id === null || $game->player_two_id === null) {
            return;
        }

        // Locked in id order, so two games finishing at once cannot deadlock.
        $players = ArbaaPlayer::query()
            ->whereIn('user_id', [$game->player_one_id, $game->player_two_id])
            ->orderBy('user_id')
            ->lockForUpdate()
            ->get()
            ->keyBy('user_id');
        $one = $players->get($game->player_one_id);
        $two = $players->get($game->player_two_id);
        if ($one === null || $two === null) {
            return;
        }

        $score = match ($game->winner) {
            1 => 1.0,
            2 => 0.0,
            default => 0.5,
        };
        $change = self::eloChange($one->rating, $two->rating, $score);

        $one->rating += $change;
        $two->rating -= $change;
        foreach ([1 => $one, 2 => $two] as $side => $player) {
            $player->games++;
            match ($game->winner) {
                null => $player->draws++,
                $side => $player->wins++,
                default => $player->losses++,
            };
            $player->save();
        }

        $game->fill(['rated' => true, 'rating_change_one' => $change, 'rating_change_two' => -$change]);
    }

    /**
     * Player one's rating change: round(K * (S - E)), E = 1 / (1 + 10^((Rb - Ra) / 400)).
     * Player two's is exactly the negative.
     */
    public static function eloChange(int $ratingOne, int $ratingTwo, float $scoreOne): int
    {
        $expected = 1 / (1 + 10 ** (($ratingTwo - $ratingOne) / 400));

        return (int) round(self::K * ($scoreOne - $expected));
    }

    private function broadcast(ArbaaGame $game): void
    {
        try {
            ArbaaGameUpdated::dispatch($game->code, $this->presenter->game($game));
        } catch (Throwable $e) {
            // Realtime is a nicety: clients poll too, so a socket server that
            // is down must never fail the move that was just committed.
            report($e);
        }
    }

    /**
     * @throws ArbaaActionException<403> banned
     */
    private function ensureNotBanned(User $user): void
    {
        if ($user->is_banned) {
            throw ArbaaActionException::banned();
        }
    }

    /**
     * Lock the account's player row (serialising its writes).
     *
     * @throws ArbaaActionException<409> noHandle
     */
    private function lockPlayer(User $user): ArbaaPlayer
    {
        return ArbaaPlayer::query()->lockForUpdate()->find($user->id) ?? throw ArbaaActionException::noHandle();
    }

    /**
     * @throws ArbaaActionException<409> tooManyActive
     */
    private function ensureActiveRoom(User $user): void
    {
        $active = ArbaaGame::query()
            ->where('status', ArbaaGame::ACTIVE)
            ->where(fn (Builder $q) => $q->where('player_one_id', $user->id)->orWhere('player_two_id', $user->id))
            ->count();

        if ($active >= self::MAX_ACTIVE) {
            throw ArbaaActionException::tooManyActive(self::MAX_ACTIVE);
        }
    }

    /**
     * Players of accounts that are neither banned nor deleted.
     *
     * @param  Builder<ArbaaPlayer>  $query
     * @return Builder<ArbaaPlayer>
     */
    private function inGoodStanding(Builder $query): Builder
    {
        return $query
            ->join('users', 'users.id', '=', 'arbaa_players.user_id')
            ->whereNull('users.deleted_at')
            ->where('users.is_banned', false);
    }

    /**
     * Players on the leaderboard: in good standing, with a rated game.
     *
     * @return Builder<ArbaaPlayer>
     */
    private function ranked(): Builder
    {
        return $this->inGoodStanding(ArbaaPlayer::query())->where('arbaa_players.games', '>', 0);
    }

    private function newCode(): string
    {
        do {
            $code = '';
            for ($i = 0; $i < 8; $i++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
        } while (ArbaaGame::query()->where('code', $code)->exists());

        return $code;
    }
}
