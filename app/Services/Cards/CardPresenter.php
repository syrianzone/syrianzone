<?php

namespace App\Services\Cards;

use App\Models\ArbaaPlayer;
use App\Models\CardPlayer;
use App\Models\CardTable;
use App\Support\ApiDocs\FreeFormJson;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * The public JSON shapes of the online tables (card and race games): CardTableSummary (lists),
 * CardTable (one table, for one viewer) and CardPlayer (see
 * docs/reference/api.md). The API and the Inertia pages use the same arrays.
 *
 * Hidden information: a table's state holds all four hands. Only table()
 * reads them, and only for the seat its viewer sits in; every other seat is a
 * count. Summaries carry no state at all, and the realtime channel carries
 * only the version (App\Events\CardTableUpdated).
 *
 * Players appear by their games handle only: never the account name, email
 * or avatar.
 */
class CardPresenter
{
    private const NO_ACTIONS = ['cards' => [], 'doubles' => [], 'bids' => [], 'contracts' => [], 'pass' => false, 'trump' => false, 'roll' => false, 'moves' => []];

    /**
     * One table as `$viewerId` may see it: its own hand and legal actions when
     * it sits there, nobody else's cards. `state` is the game's public view, its
     * shape per game: App\Support\Cards\TarneebGame::view(), TrixGame::view(), or
     * the whole public state of App\Support\Race\Ludo and Barsis. `legal`
     * carries every key for every game, the unused ones empty. While the game
     * asks several seats at once, `turn` is null and `deadline_at` is the same
     * for everyone; only `legal` tells a seat that it is asked.
     *
     * @return array{code: string, game: string, status: string, teams: bool, creator_seat: int|null, seats: list<array{seat: int, player: array{handle: string, rating: int}|null, bot: bool, away: bool}>, rated: bool, result: array{totals: list<int>, winner: int|null}|null, rating_changes: list<int|null>|null, end_reason: string|null, expires_at: string|null, created_at: string, updated_at: string, version: int, step: int, my_seat: int|null, hand: list<string>|null, legal: array{cards: list<string>, doubles: list<string>, bids: list<int>, contracts: list<string>, pass: bool, trump: bool, roll: bool, moves: list<array{piece: int, index: int, from: int, to: int, value?: int}>}|null, state: FreeFormJson|null, turn: int|null, deadline_at: string|null, next_at: string|null, server_now: string}
     */
    public function table(CardTable $table, ?int $viewerId): array
    {
        $summary = $this->summaries([$table])[0];
        $mySeat = $table->seatOf($viewerId);
        $state = $table->state;
        $hasState = $state !== null && $table->status !== CardTable::WAITING && $table->status !== CardTable::CANCELLED;
        $engine = CardTables::engine($table->game);
        $playing = $hasState && $table->status === CardTable::ACTIVE;
        $turn = $playing ? $engine->turn($state) : null;
        $timed = $turn === null ? $playing && $engine->asked($state) !== null : ! $table->isBot($turn) && ! $table->isAway($turn);

        return [
            ...$summary,
            'step' => $table->step,
            'my_seat' => $mySeat,
            'hand' => $hasState && $mySeat !== null ? $engine->hand($state, $mySeat) : null,
            'legal' => $hasState && $mySeat !== null ? [...self::NO_ACTIONS, ...$engine->legal($state, $mySeat)] : null,
            'state' => $hasState ? $engine->view($state) : null,
            'turn' => $turn,
            'deadline_at' => $timed ? $this->stamp($table->due_at_ms) : null,
            'next_at' => $table->status === CardTable::ACTIVE ? $this->stamp($table->due_at_ms) : null,
            'server_now' => (string) $this->stamp(now()->getTimestampMs()),
        ];
    }

    /**
     * Tables for a list: seats and results, no cards. Handles and ratings load
     * in two queries.
     *
     * @param  iterable<CardTable>  $tables
     * @return list<array{code: string, game: string, status: string, teams: bool, creator_seat: int|null, seats: list<array{seat: int, player: array{handle: string, rating: int}|null, bot: bool, away: bool}>, rated: bool, result: array{totals: list<int>, winner: int|null}|null, rating_changes: list<int|null>|null, end_reason: string|null, expires_at: string|null, created_at: string, updated_at: string, version: int}>
     */
    public function summaries(iterable $tables): array
    {
        $tables = collect($tables)->values();
        $ids = $tables->flatMap(fn (CardTable $t) => array_map($t->userAt(...), $t->seats()))->filter()->unique()->values();
        $handles = $ids->isEmpty() ? collect() : ArbaaPlayer::query()->whereIn('user_id', $ids)->pluck('handle', 'user_id');
        /** @var Collection<string, Collection<int, int>> $ratings */
        $ratings = $ids->isEmpty()
            ? collect()
            : CardPlayer::query()->whereIn('user_id', $ids)->get(['user_id', 'game', 'rating'])
                ->groupBy('game')->map(fn (Collection $rows) => $rows->pluck('rating', 'user_id'));

        return $tables->map(function (CardTable $table) use ($handles, $ratings) {
            $engine = CardTables::engine($table->game);
            $seats = [];
            foreach ($table->seats() as $seat) {
                $userId = $table->userAt($seat);
                $handle = $userId === null ? null : $handles->get($userId);
                $seats[] = [
                    'seat' => $seat,
                    'player' => $handle === null ? null : [
                        'handle' => (string) $handle,
                        'rating' => (int) ($ratings->get($table->game)?->get($userId) ?? CardPlayer::INITIAL_RATING),
                    ],
                    'bot' => $table->isBot($seat),
                    'away' => $table->isAway($seat),
                ];
            }

            return [
                'code' => $table->code,
                'game' => $table->game,
                'status' => $table->status,
                'teams' => count($engine->units($table->options)) < count($seats),
                'creator_seat' => $table->seatOf($table->creator_id),
                'seats' => $seats,
                'rated' => $table->rated,
                'result' => $table->result,
                'rating_changes' => $table->rating_changes,
                'end_reason' => $table->end_reason,
                'expires_at' => $table->status === CardTable::WAITING ? $this->stamp($table->due_at_ms) : null,
                'created_at' => (string) $table->created_at->toIso8601String(),
                'updated_at' => (string) $table->updated_at->toIso8601String(),
                'version' => $table->version,
            ];
        })->all();
    }

    /**
     * A profile or leaderboard row; `rank` is null until a rated game.
     *
     * @return array{handle: string, rating: int, wins: int, losses: int, draws: int, games: int, rank: int|null}
     */
    public function player(string $handle, ?CardPlayer $player, ?int $rank): array
    {
        return [
            'handle' => $handle,
            'rating' => $player === null ? CardPlayer::INITIAL_RATING : $player->rating,
            'wins' => $player === null ? 0 : $player->wins,
            'losses' => $player === null ? 0 : $player->losses,
            'draws' => $player === null ? 0 : $player->draws,
            'games' => $player === null ? 0 : $player->games,
            'rank' => $rank,
        ];
    }

    /** Epoch ms as ISO 8601 UTC with milliseconds. */
    private function stamp(?int $ms): ?string
    {
        return $ms === null ? null : Carbon::createFromTimestampMs($ms, 'UTC')->format('Y-m-d\TH:i:s.v\Z');
    }
}
