<?php

namespace App\Models\Atlas;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The crosswalk: an OCHA COD-AB sub-district (legacy pcode, `SY020200`) and
 * the official district it belongs to. A `split` sub-district is cut between
 * `district_id` and the districts in `split_with`.
 */
class AtlasAdmin3 extends Model
{
    protected $table = 'atlas_admin3';

    protected $primaryKey = 'pcode';

    protected $keyType = 'string';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = ['pcode', 'district_id', 'split', 'split_with'];

    protected $casts = [
        'split' => 'boolean',
        'split_with' => 'array',
    ];

    /** @return BelongsTo<AtlasUnit, $this> */
    public function district(): BelongsTo
    {
        return $this->belongsTo(AtlasUnit::class, 'district_id');
    }
}
