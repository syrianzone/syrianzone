<?php

namespace App\Models\Atlas;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A governorate (`gov:aleppo`) or an official district (`dist:aleppo/al-bab`;
 * Damascus, which has no districts, is the one unit `dist:damascus`). Ids are
 * stable and never reused. Loaded by `atlas:import admin-divisions` from
 * storage/app/seed_data/atlas/districts.json.
 */
class AtlasUnit extends Model
{
    public const LEVEL_GOVERNORATE = 'governorate';

    public const LEVEL_DISTRICT = 'district';

    protected $table = 'atlas_units';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = [
        'id',
        'level',
        'governorate_id',
        'name_ar',
        'name_en',
        'status',
        'ocha_pcode',
        'carved_from',
        'sort_order',
        'area_km2',
        'admin',
        'admin_as_of',
    ];

    protected $casts = [
        'carved_from' => 'array',
        'admin' => 'array',
        'sort_order' => 'integer',
        'area_km2' => 'float',
        'admin_as_of' => 'date',
    ];

    public static function governorateId(string $governorate): string
    {
        return "gov:{$governorate}";
    }

    public static function districtId(string $district): string
    {
        return "dist:{$district}";
    }

    /** @return HasMany<AtlasAdmin3, $this> */
    public function admin3(): HasMany
    {
        return $this->hasMany(AtlasAdmin3::class, 'district_id');
    }

    /** @return HasMany<AtlasValue, $this> */
    public function values(): HasMany
    {
        return $this->hasMany(AtlasValue::class, 'unit_id');
    }
}
