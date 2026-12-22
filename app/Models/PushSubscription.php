<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * A browser that receives notifications. The endpoint is a secret address:
 * whoever holds it can change or end the subscription.
 *
 * @property string $endpoint
 * @property string $public_key
 * @property string $auth_token
 * @property list<string> $topics
 * @property string|null $governorate
 */
class PushSubscription extends Model
{
    protected $fillable = ['endpoint_hash', 'endpoint', 'public_key', 'auth_token', 'topics', 'governorate'];

    protected $hidden = ['endpoint', 'endpoint_hash', 'public_key', 'auth_token'];

    protected $casts = ['topics' => 'array'];

    public static function hashOf(string $endpoint): string
    {
        return hash('sha256', $endpoint);
    }

    /** @param  Builder<self>  $query */
    public function scopeFollowing(Builder $query, string $topic, ?string $governorate = null): Builder
    {
        return $query
            ->whereJsonContains('topics', $topic)
            ->when($governorate !== null, fn (Builder $query) => $query->where('governorate', $governorate));
    }
}
