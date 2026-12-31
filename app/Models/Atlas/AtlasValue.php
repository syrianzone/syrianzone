<?php

namespace App\Models\Atlas;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One figure: a dataset's value of one indicator for one unit. A missing row
 * means no data (never 0). `estimated_from` names the parent unit when the
 * value is the parent's, not the unit's own.
 */
class AtlasValue extends Model
{
    protected $table = 'atlas_values';

    public $timestamps = false;

    protected $fillable = ['dataset_id', 'indicator_key', 'unit_id', 'value', 'estimated_from'];

    protected $casts = [
        'value' => 'float',
    ];

    /** @return BelongsTo<AtlasDataset, $this> */
    public function dataset(): BelongsTo
    {
        return $this->belongsTo(AtlasDataset::class, 'dataset_id');
    }

    /** @return BelongsTo<AtlasUnit, $this> */
    public function unit(): BelongsTo
    {
        return $this->belongsTo(AtlasUnit::class, 'unit_id');
    }
}
