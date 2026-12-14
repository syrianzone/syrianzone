<?php

namespace App\Services\Chess;

use App\Models\ChessGame;
use App\Services\Arbaa\ArbaaRequestRules;
use App\Support\Chess\ChessPosition;
use App\Support\Chess\ChessRules;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the online «شطرنج» endpoints. Whether a move is legal
 * is App\Support\Chess\ChessPosition's to say; these only check its shape.
 */
final class ChessRequestRules
{
    /**
     * The games handle (shared with «الأربعة تربح»).
     *
     * @return array<string, mixed>
     */
    public static function handle(): array
    {
        return ArbaaRequestRules::handle();
    }

    /**
     * @return array<string, string>
     */
    public static function handleMessages(): array
    {
        return ArbaaRequestRules::handleMessages();
    }

    /**
     * A new game: its pace and the creator's colour (random by default).
     *
     * @return array<string, mixed>
     */
    public static function create(): array
    {
        return [
            'pace' => ['required', 'string', Rule::in(array_keys(ChessGame::PACES))],
            'colour' => ['sometimes', 'string', Rule::in(['white', 'black', 'random'])],
        ];
    }

    /**
     * A move in UCI (e2e4, e7e8q) and the number of moves the client saw.
     *
     * @return array<string, mixed>
     */
    public static function move(): array
    {
        return [
            'move' => ['required', 'string', 'regex:'.ChessPosition::UCI_PATTERN],
            'ply' => ['required', 'integer', 'min:0', 'max:'.(ChessRules::MAX_PLIES - 1)],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function draw(): array
    {
        return [
            'action' => ['required', 'string', Rule::in(['offer', 'accept', 'decline'])],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function leaderboard(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ];
    }
}
