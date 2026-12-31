<?php

namespace App\Services\Chess;

use App\Models\ArbaaPlayer;
use App\Models\ChessGame;
use App\Models\ChessPlayer;
use App\Support\Chess\ChessRules;
use Illuminate\Support\Carbon;

/**
 * The public JSON shapes of online «شطرنج»: ChessGame and ChessPlayer (see
 * docs/reference/api.md §14). The same arrays go to the API, the Inertia
 * pages and the realtime channel, so they can never disagree.
 *
 * Players appear by their games handle only: never the account name, email
 * or avatar.
 */
class ChessPresenter
{
    /**
     * @return array{code: string, status: 'waiting'|'active'|'finished'|'cancelled', pace: 'blitz'|'rapid'|'daily', initial_seconds: int, increment_seconds: int, moves: list<string>, fen: string, turn: 'w'|'b', players: array{white: array{handle: string, rating: int}|null, black: array{handle: string, rating: int}|null}, creator: 'w'|'b', winner: 'w'|'b'|null, end_reason: string|null, draw_offer: 'w'|'b'|null, clock: array{white_ms: int, black_ms: int, running: 'w'|'b'|null}, turn_deadline_at: string|null, rated: bool, rating_change: array{white: int, black: int}|null, created_at: string, updated_at: string, server_now: string, version: int}
     */
    public function game(ChessGame $game): array
    {
        return $this->games([$game])[0];
    }

    /**
     * Several games, with every player's handle and rating loaded in two queries.
     *
     * @param  iterable<ChessGame>  $games
     * @return list<array{code: string, status: 'waiting'|'active'|'finished'|'cancelled', pace: 'blitz'|'rapid'|'daily', initial_seconds: int, increment_seconds: int, moves: list<string>, fen: string, turn: 'w'|'b', players: array{white: array{handle: string, rating: int}|null, black: array{handle: string, rating: int}|null}, creator: 'w'|'b', winner: 'w'|'b'|null, end_reason: string|null, draw_offer: 'w'|'b'|null, clock: array{white_ms: int, black_ms: int, running: 'w'|'b'|null}, turn_deadline_at: string|null, rated: bool, rating_change: array{white: int, black: int}|null, created_at: string, updated_at: string, server_now: string, version: int}>
     */
    public function games(iterable $games): array
    {
        $games = collect($games)->values();
        $ids = $games->flatMap(fn (ChessGame $g) => [$g->white_id, $g->black_id])->filter()->unique()->values();
        $handles = $ids->isEmpty()
            ? collect()
            : ArbaaPlayer::query()->whereIn('user_id', $ids)->pluck('handle', 'user_id');
        $ratings = $ids->isEmpty()
            ? collect()
            : ChessPlayer::query()->whereIn('user_id', $ids)->pluck('rating', 'user_id');
        $now = $this->stamp(now()->getTimestampMs());

        $ref = function (?int $userId) use ($handles, $ratings): ?array {
            $handle = $userId === null ? null : $handles->get($userId);

            return $handle === null ? null : ['handle' => (string) $handle, 'rating' => (int) ($ratings->get($userId) ?? ChessPlayer::INITIAL_RATING)];
        };

        return $games->map(fn (ChessGame $game) => [
            'code' => $game->code,
            'status' => $game->status,
            'pace' => $game->pace,
            'initial_seconds' => $game->initial_seconds,
            'increment_seconds' => $game->increment_seconds,
            'moves' => ChessRules::split($game->moves),
            'fen' => $game->fen,
            'turn' => $game->turn(),
            'players' => ['white' => $ref($game->white_id), 'black' => $ref($game->black_id)],
            'creator' => $game->creatorSide(),
            'winner' => $game->winner,
            'end_reason' => $game->end_reason,
            'draw_offer' => $game->draw_offer,
            'clock' => [
                'white_ms' => $game->white_ms,
                'black_ms' => $game->black_ms,
                'running' => $game->runningSide(),
            ],
            'turn_deadline_at' => $this->stamp($game->deadlineMs()),
            'rated' => $game->rated,
            'rating_change' => $game->rated && $game->rating_change_white !== null
                ? ['white' => $game->rating_change_white, 'black' => (int) $game->rating_change_black]
                : null,
            'created_at' => (string) $this->time($game->created_at),
            'updated_at' => (string) $this->time($game->updated_at),
            'server_now' => (string) $now,
            'version' => $game->version,
        ])->all();
    }

    /**
     * A profile or leaderboard row. `rank` is null until the player has a
     * rated game; a player who never played chess has the starting record.
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}
     */
    public function player(string $handle, ?ChessPlayer $player, ?int $rank): array
    {
        return [
            'handle' => $handle,
            'rating' => $player === null ? ChessPlayer::INITIAL_RATING : $player->rating,
            'wins' => $player === null ? 0 : $player->wins,
            'losses' => $player === null ? 0 : $player->losses,
            'draws' => $player === null ? 0 : $player->draws,
            'games' => $player === null ? 0 : $player->games,
            'rank' => $rank,
        ];
    }

    /** Epoch ms as ISO 8601 UTC with milliseconds (the clocks need them). */
    private function stamp(?int $ms): ?string
    {
        return $ms === null ? null : Carbon::createFromTimestampMs($ms, 'UTC')->format('Y-m-d\TH:i:s.v\Z');
    }

    private function time(?Carbon $time): ?string
    {
        return $time?->toIso8601String();
    }
}
