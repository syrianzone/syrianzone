<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A host country in the Syrians-abroad directory (/abroad/{slug}).
 * Reads go through App\Services\Abroad\AbroadDirectory.
 */
class AbroadCountry extends Model
{
    protected $fillable = [
        'slug',
        'iso2',
        'name_ar',
        'name_en',
        'sort_order',
        'is_active',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'is_active' => 'boolean',
    ];

    public function resources(): HasMany
    {
        return $this->hasMany(AbroadResource::class);
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('sort_order')->orderBy('id');
    }
}
