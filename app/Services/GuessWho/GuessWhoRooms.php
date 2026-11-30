<?php

namespace App\Services\GuessWho;

use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use Closure;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Guess Who rooms: the playable categories, opening a room with its board,
 * claiming a player slot, and running a move against the locked room. The
 * game's rules (turns, secrets, guesses) stay with the HTTP adapter.
 */
class GuessWhoRooms
{
    /** Fewest active characters a board needs. */
    public const MIN_CHARACTERS = 12;

    /** Characters dealt onto a board. */
    public const BOARD_SIZE = 24;

    /**
     * The active categories with enough active characters to play.
     *
     * @return Collection<int, GuessWhoCategory>
     */
    public function playableCategories(): Collection
    {
        return GuessWhoCategory::where('is_active', true)
            ->withCount(['characters' => function ($query) {
                $query->where('is_active', true);
            }])
            ->get()
            ->filter(fn ($category) => $category->characters_count >= self::MIN_CHARACTERS)
            ->values();
    }

    public function activeCharacterCount(): int
    {
        return GuessWhoCharacter::where('is_active', true)->count();
    }

    /**
     * Opens a lobby for a player with a board dealt at random: from one
     * category, or across every active one when `$categoryId` is null. Null
     * when there are not enough active characters for a board.
     */
    public function open(?int $categoryId, string $playerSession): ?GuessWhoGame
    {
        $characterIds = GuessWhoCharacter::where('is_active', true)
            ->when($categoryId !== null, fn ($q) => $q->where('category_id', $categoryId))
            ->inRandomOrder()
            ->take(self::BOARD_SIZE)
            ->pluck('id')
            ->toArray();

        if (count($characterIds) < self::MIN_CHARACTERS) {
            return null;
        }

        return GuessWhoGame::create([
            'room_code' => Str::uuid()->toString(),
            'category_id' => $categoryId,
            'character_ids' => $characterIds,
            'player_1_session' => $playerSession,
            'status' => 'lobby',
        ]);
    }

    public function find(string $roomCode): ?GuessWhoGame
    {
        return GuessWhoGame::where('room_code', $roomCode)->first();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findOrFail(string $roomCode): GuessWhoGame
    {
        return GuessWhoGame::where('room_code', $roomCode)->firstOrFail();
    }

    /**
     * The active characters on a room's board.
     *
     * @return Collection<int, GuessWhoCharacter>
     */
    public function boardOf(GuessWhoGame $game): Collection
    {
        return GuessWhoCharacter::whereIn('id', $game->character_ids ?? [])
            ->where('is_active', true)
            ->get();
    }

    /**
     * Claims a player slot for a session, inside a row lock: two concurrent
     * joiners would otherwise both see an empty slot and overwrite each other.
     * Returns the session's role, or null when both slots belong to others.
     * The second player moves the room to `selecting`.
     */
    public function join(GuessWhoGame $game, string $playerSession): ?string
    {
        return DB::transaction(function () use ($game, $playerSession) {
            $game = GuessWhoGame::where('room_code', $game->room_code)->lockForUpdate()->first();

            if (empty($game->player_1_session)) {
                $game->player_1_session = $playerSession;
                $game->save();

                return 'player_1';
            }

            if ($game->player_1_session === $playerSession) {
                return 'player_1';
            }

            if (empty($game->player_2_session)) {
                $game->player_2_session = $playerSession;
                $game->status = 'selecting';
                $game->save();

                return 'player_2';
            }

            if ($game->player_2_session === $playerSession) {
                return 'player_2';
            }

            return null;
        });
    }

    /**
     * Runs a move against the room's locked row, so two moves sent at once
     * cannot both pass the turn check and both apply. The callback receives
     * the room, or null when it does not exist.
     *
     * @template T
     *
     * @param  Closure(?GuessWhoGame): T  $move
     * @return T
     */
    public function withLockedRoom(string $roomCode, Closure $move): mixed
    {
        return DB::transaction(fn () => $move(GuessWhoGame::where('room_code', $roomCode)->lockForUpdate()->first()));
    }
}
