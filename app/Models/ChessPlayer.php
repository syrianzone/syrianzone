<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An account's online «شطرنج» rating and record. The public handle lives in
 * ArbaaPlayer (the account's one games handle); the leaderboard shows that
 * handle, never the account name, email or avatar.
 *
 * @property int $user_id
 * @property int $rating
 * @property int $wins
 * @property int $losses
 * @property int $draws
 * @property int $games
 */
class ChessPlayer extends Model
{
    use HasFactory;

    public const INITIAL_RATING = 1200;

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['user_id', 'rating', 'wins', 'losses', 'draws', 'games'];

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
