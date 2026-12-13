<?php

namespace Database\Factories;

use App\Models\ArbaaGame;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<ArbaaGame>
 */
class ArbaaGameFactory extends Factory
{
    protected $model = ArbaaGame::class;

    public function definition(): array
    {
        return [
            'code' => Str::lower(Str::random(8)),
            'player_one_id' => User::factory(),
            'player_two_id' => null,
            'status' => ArbaaGame::WAITING,
            'pace' => 'live',
            'turn_seconds' => ArbaaGame::PACES['live'],
            'moves' => '',
            'turn' => 1,
            'version' => 1,
            'turn_deadline_at' => now()->addDay(),
        ];
    }
}
