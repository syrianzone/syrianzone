<?php

namespace Database\Factories;

use App\Models\ChessGame;
use App\Models\User;
use App\Services\Chess\ChessGames;
use App\Support\Chess\ChessPosition;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<ChessGame>
 */
class ChessGameFactory extends Factory
{
    protected $model = ChessGame::class;

    public function definition(): array
    {
        return [
            'code' => Str::lower(Str::random(8)),
            'creator_id' => User::factory(),
            'white_id' => fn (array $attributes) => $attributes['creator_id'],
            'black_id' => null,
            'status' => ChessGame::WAITING,
            'pace' => 'blitz',
            'initial_seconds' => ChessGame::PACES['blitz']['initial'],
            'increment_seconds' => ChessGame::PACES['blitz']['increment'],
            'moves' => '',
            'ply' => 0,
            'fen' => ChessPosition::INITIAL_FEN,
            'white_ms' => ChessGame::PACES['blitz']['initial'] * 1000,
            'black_ms' => ChessGame::PACES['blitz']['initial'] * 1000,
            'version' => 1,
            'turn_deadline_at' => now()->addSeconds(ChessGames::WAITING_SECONDS),
        ];
    }
}
