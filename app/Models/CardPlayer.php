<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An account's online rating and record in one card game (`game`: tarneeb or
 * trix). The public handle lives in ArbaaPlayer, the account's one games handle.
 *
 * @property int $id
 * @property int $user_id
 * @property string $game
 * @property int $rating
 * @property int $wins
 * @property int $losses
 * @property int $draws
 * @property int $games
 */
class CardPlayer extends Model
{
    public const INITIAL_RATING = 1200;

    protected $fillable = ['user_id', 'game', 'rating', 'wins', 'losses', 'draws', 'games'];

    protected $attributes = [
        'rating' => self::INITIAL_RATING,
        'wins' => 0,
        'losses' => 0,
        'draws' => 0,
        'games' => 0,
    ];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'rating' => 'integer',
            'wins' => 'integer',
            'losses' => 'integer',
            'draws' => 'integer',
            'games' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
