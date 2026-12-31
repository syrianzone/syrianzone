<?php

namespace App\Models\Atlas;

use Illuminate\Database\Eloquent\Model;

/**
 * What a measure is (`population_total`, `idps`, …): its label, unit, kind,
 * colour scale and class breaks. The breaks are written by every import and
 * are the single source for the legend and the map fills.
 */
class AtlasIndicator extends Model
{
    protected $table = 'atlas_indicators';

    protected $primaryKey = 'key';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = ['key', 'group', 'source', 'label_ar', 'unit_ar', 'kind', 'scale', 'breaks', 'decimals', 'sort_order'];

    protected $casts = [
        'breaks' => 'array',
        'decimals' => 'integer',
        'sort_order' => 'integer',
    ];
}
