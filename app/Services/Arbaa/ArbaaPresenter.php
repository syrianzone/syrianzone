<?php

namespace App\Services\Arbaa;

use App\Models\ArbaaGame;
use App\Models\ArbaaPlayer;
use Illuminate\Support\Carbon;

/**
 * The public JSON shapes of online «الأربعة تربح»: ArbaaGame and ArbaaPlayer
 * (see docs/reference/api.md §13). The same arrays go to the API, the
 * Inertia pages and the realtime channel, so they can never disagree.
 *
 * Players appear by handle only: never the account name, email or avatar.
 */
class ArbaaPresenter
{
    /**
     * @return array{code: string, status: 'waiting'|'active'|'finished'|'cancelled', pace: 'live'|'daily', turn_seconds: int, moves: string, turn: 1|2, players: array{one: array{handle: string, rating: int}|null, two: array{handle: string, rating: int}|null}, winner: 1|2|null, end_reason: 'line'|'draw'|'resign'|'timeout'|'aborted'|'expired'|'cancelled'|null, winning_line: list<int>, rated: bool, rating_change: array{one: int, two: int}|null, turn_deadline_at: string|null, created_at: string, updated_at: string, version: int}
     */
    public function game(ArbaaGame $game): array
    {
        return $this->games([$game])[0];
    }

    /**
     * Several games, with every player's handle loaded in one query.
     *
     * @param  iterable<ArbaaGame>  $games
     * @return list<array{code: string, status: 'waiting'|'active'|'finished'|'cancelled', pace: 'live'|'daily', turn_seconds: int, moves: string, turn: 1|2, players: array{one: array{handle: string, rating: int}|null, two: array{handle: string, rating: int}|null}, winner: 1|2|null, end_reason: 'line'|'draw'|'resign'|'timeout'|'aborted'|'expired'|'cancelled'|null, winning_line: list<int>, rated: bool, rating_change: array{one: int, two: int}|null, turn_deadline_at: string|null, created_at: string, updated_at: string, version: int}>
     */
    public function games(iterable $games): array
    {
        $games = collect($games)->values();
        $ids = $games->flatMap(fn (ArbaaGame $g) => [$g->player_one_id, $g->player_two_id])->filter()->unique()->values();
        $players = $ids->isEmpty()
            ? collect()
            : ArbaaPlayer::query()->whereIn('user_id', $ids)->get(['user_id', 'handle', 'rating'])->keyBy('user_id');

        $ref = function (?int $userId) use ($players): ?array {
            $player = $userId === null ? null : $players->get($userId);

            return $player === null ? null : ['handle' => $player->handle, 'rating' => $player->rating];
        };

        return $games->map(fn (ArbaaGame $game) => [
            'code' => $game->code,
            'status' => $game->status,
            'pace' => $game->pace,
            'turn_seconds' => $game->turn_seconds,
            'moves' => $game->moves,
            'turn' => $game->turn === 2 ? 2 : 1,
            'players' => ['one' => $ref($game->player_one_id), 'two' => $ref($game->player_two_id)],
            'winner' => $game->winner,
            'end_reason' => $game->end_reason,
            'winning_line' => array_values(array_map('intval', $game->winning_line ?? [])),
            'rated' => $game->rated,
            'rating_change' => $game->rated && $game->rating_change_one !== null
                ? ['one' => $game->rating_change_one, 'two' => (int) $game->rating_change_two]
                : null,
            'turn_deadline_at' => $this->time($game->turn_deadline_at),
            'created_at' => (string) $this->time($game->created_at),
            'updated_at' => (string) $this->time($game->updated_at),
            'version' => $game->version,
        ])->all();
    }

    /**
     * A profile or leaderboard row. `rank` is null until the player has a
     * rated game.
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}
     */
    public function player(ArbaaPlayer $player, ?int $rank): array
    {
        return [
            'handle' => $player->handle,
            'rating' => $player->rating,
            'wins' => $player->wins,
            'losses' => $player->losses,
            'draws' => $player->draws,
            'games' => $player->games,
            'rank' => $rank,
        ];
    }

    private function time(?Carbon $time): ?string
    {
        return $time?->toIso8601String();
    }
}
