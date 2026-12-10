<?php

namespace App\Models\Atlas;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One release of one source (`dtm-baseline` round 20, `admin-divisions`
 * 2025-07-30, …). Imports add a row instead of overwriting, so history is
 * kept; exactly one row per source is current.
 */
class AtlasDataset extends Model
{
    protected $table = 'atlas_datasets';

    protected $fillable = [
        'source',
        'version',
        'is_current',
        'publisher_ar',
        'publisher_en',
        'title_ar',
        'landing_url',
        'download_url',
        'licence',
        'reference_period',
        'published_at',
        'retrieved_at',
        'sha256',
        'method_ar',
        'caveat_ar',
    ];

    protected $casts = [
        'is_current' => 'boolean',
        'published_at' => 'date',
        'retrieved_at' => 'date',
    ];

    /** @param  Builder<self>  $query */
    public function scopeCurrent(Builder $query): void
    {
        $query->where('is_current', true);
    }

    /** @return HasMany<AtlasValue, $this> */
    public function values(): HasMany
    {
        return $this->hasMany(AtlasValue::class, 'dataset_id');
    }
}
