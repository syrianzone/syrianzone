<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * An account's online «الأربعة تربح» identity: its public handle, Elo rating
 * and record. The handle is all the leaderboard shows; never the account name,
 * email or avatar.
 *
 * @property int $user_id
 * @property string $handle
 * @property string $handle_key
 * @property int $rating
 * @property int $wins
 * @property int $losses
 * @property int $draws
 * @property int $games
 */
class ArbaaPlayer extends Model
{
    use HasFactory;

    public const INITIAL_RATING = 1200;

    protected $primaryKey = 'user_id';

    public $incrementing = false;

    protected $fillable = ['user_id', 'handle', 'handle_key', 'rating', 'wins', 'losses', 'draws', 'games'];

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

    /** The case-insensitive key a handle is unique by. */
    public static function keyFor(string $handle): string
    {
        return mb_strtolower($handle, 'UTF-8');
    }
}
