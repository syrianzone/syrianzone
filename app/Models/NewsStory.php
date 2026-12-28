<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * One story of the news map: what changed, where, and the official posts that
 * told it. `details` holds what only some stories have (App\Services\NewsMap\NewsStories).
 */
class NewsStory extends Model
{
    protected $fillable = ['link', 'told_at', 'title', 'short', 'reach', 'thing', 'state', 'details', 'hidden_at'];

    protected $casts = [
        'told_at' => 'immutable_datetime',
        'details' => 'array',
        'hidden_at' => 'datetime',
    ];

    /** @param Builder<NewsStory> $query */
    public function scopeShown(Builder $query): void
    {
        $query->whereNull('hidden_at');
    }
}
