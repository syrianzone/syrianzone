<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One resource in the Syrians-abroad directory: who runs it, what it is, the
 * languages it is in, and when and how its page was last checked. It never
 * carries a rule, a fee or a deadline; those stay on the resource's own page.
 * A resource without a country applies to Syrians in every country.
 */
class AbroadResource extends Model
{
    protected $fillable = [
        'slug',
        'abroad_country_id',
        'kind',
        'name_ar',
        'name_original',
        'name_original_lang',
        'publisher',
        'url',
        'languages',
        'topics',
        'description_ar',
        'channels',
        'internal_path',
        'sensitive',
        'source_url',
        'verified_at',
        'verified_via',
        'link_status',
        'link_http_status',
        'link_checked_at',
        'sort_order',
        'is_active',
    ];

    protected $casts = [
        'languages' => 'array',
        'topics' => 'array',
        'channels' => 'array',
        'sensitive' => 'boolean',
        'verified_at' => 'date',
        'link_http_status' => 'integer',
        'link_checked_at' => 'datetime',
        'sort_order' => 'integer',
        'is_active' => 'boolean',
    ];

    public function country(): BelongsTo
    {
        return $this->belongsTo(AbroadCountry::class, 'abroad_country_id');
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
