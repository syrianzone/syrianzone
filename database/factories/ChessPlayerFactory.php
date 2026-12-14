<?php

namespace Database\Factories;

use App\Models\ChessPlayer;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ChessPlayer>
 */
class ChessPlayerFactory extends Factory
{
    protected $model = ChessPlayer::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'rating' => ChessPlayer::INITIAL_RATING,
            'wins' => 0,
            'losses' => 0,
            'draws' => 0,
            'games' => 0,
        ];
    }
}
