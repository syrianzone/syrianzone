<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A directorate, agency, authority, commission, company, committee, or institute
 * subordinate to a Syrian ministry or sovereign body (`resources/data/government/ministries.json`).
 */
class MinistrySubordinateBody extends Model
{
    use HasFactory, HasUuids;

    /** @var list<string> */
    public const KINDS = [
        'directorate',
        'agency',
        'authority',
        'commission',
        'company',
        'committee',
        'institute',
        'other',
    ];

    protected $table = 'ministry_subordinate_bodies';

    protected $fillable = [
        'ministry_slug',
        'slug',
        'name_ar',
        'name_en',
        'kind',
        'description_ar',
        'official_entity_id',
        'head_official_id',
        'head_name_ar',
        'head_title_ar',
        'source_url',
        'first_seen_at',
        'last_seen_at',
        'sort_order',
        'is_active',
    ];

    protected $casts = [
        'first_seen_at' => 'date:Y-m-d',
        'last_seen_at' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'is_active' => 'boolean',
    ];

    public function officialEntity(): BelongsTo
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id', 'id');
    }

    public function headOfficial(): BelongsTo
    {
        return $this->belongsTo(GovtOfficial::class, 'head_official_id', 'id');
    }

    /** @param  Builder<self>  $query */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }
}
