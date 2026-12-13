<?php

namespace Database\Factories;

use App\Models\ArbaaPlayer;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ArbaaPlayer>
 */
class ArbaaPlayerFactory extends Factory
{
    protected $model = ArbaaPlayer::class;

    public function definition(): array
    {
        $handle = 'player_'.$this->faker->unique()->numerify('#######');

        return [
            'user_id' => User::factory(),
            'handle' => $handle,
            'handle_key' => ArbaaPlayer::keyFor($handle),
            'rating' => ArbaaPlayer::INITIAL_RATING,
            'wins' => 0,
            'losses' => 0,
            'draws' => 0,
            'games' => 0,
        ];
    }

    public function handle(string $handle): static
    {
        return $this->state(['handle' => $handle, 'handle_key' => ArbaaPlayer::keyFor($handle)]);
    }
}
