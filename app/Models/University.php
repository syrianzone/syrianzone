<?php

namespace App\Models;

use App\Support\ArabicSearch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class University extends Model
{
    public const SECTORS = ['public', 'private', 'higher_institute', 'virtual'];

    public const FEE_TIERS = ['free', 'low', 'medium', 'high'];

    protected $fillable = [
        'slug',
        'official_entity_id',
        'sector',
        'name_ar',
        'name_en',
        'short_name',
        'aliases',
        'founded_year',
        'website_url',
        'briefing_ar',
        'briefing_en',
        'highlights',
        'fee_tier',
        'fees_summary_ar',
        'fees_annual_range_syp',
        'fees_annual_range_usd',
        'fees_notes_ar',
        'fees_academic_year',
        'fees_source_url',
        'languages',
        'admission_note_ar',
        'data_status',
        'order_column',
        'is_active',
        'name_fold',
    ];

    protected $casts = [
        'aliases' => 'array',
        'highlights' => 'array',
        'languages' => 'array',
        'founded_year' => 'integer',
        'order_column' => 'integer',
        'is_active' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::saving(function (self $university): void {
            $parts = [
                $university->name_ar,
                $university->name_en,
                $university->short_name ?? '',
                ...((array) ($university->aliases ?? [])),
            ];
            $university->name_fold = mb_substr(ArabicSearch::fold(implode(' ', $parts)), 0, 255);
        });
    }

    /**
     * @return HasMany<UniversityCampus, $this>
     */
    public function campuses(): HasMany
    {
        return $this->hasMany(UniversityCampus::class)->orderBy('order_column')->orderBy('id');
    }

    /**
     * @return BelongsTo<OfficialEntity, $this>
     */
    public function officialEntity(): BelongsTo
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id', 'id');
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('order_column')->orderBy('id');
    }
}
