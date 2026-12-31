<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/** A person added to the martyrs memorial (/martyrs) from an accepted visitor suggestion. */
class Martyr extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'role',
        'governorate',
        'died_on',
        'bio',
        'source_url',
        'is_active',
        'suggestion_id',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    /** @param  Builder<Martyr>  $query */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }
}
