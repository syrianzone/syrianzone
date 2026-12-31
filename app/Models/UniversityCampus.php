<?php

namespace App\Models;

use App\Support\ArabicSearch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UniversityCampus extends Model
{
    protected $fillable = [
        'university_id',
        'slug',
        'is_primary',
        'campus_label_ar',
        'campus_label_en',
        'name_ar',
        'name_en',
        'governorate_id',
        'city_ar',
        'city_en',
        'lat',
        'lng',
        'google_maps_query_ar',
        'address_ar',
        'phones',
        'email',
        'briefing_ar',
        'highlights',
        'majors',
        'facilities',
        'fees_notes_ar',
        'order_column',
        'is_active',
        'search_fold',
    ];

    protected $casts = [
        'is_primary' => 'boolean',
        'lat' => 'float',
        'lng' => 'float',
        'phones' => 'array',
        'highlights' => 'array',
        'majors' => 'array',
        'facilities' => 'array',
        'order_column' => 'integer',
        'is_active' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::saving(function (self $campus): void {
            $majorNames = [];
            foreach ((array) ($campus->majors ?? []) as $major) {
                if (is_array($major)) {
                    if (! empty($major['name_ar'])) {
                        $majorNames[] = (string) $major['name_ar'];
                    }
                    if (! empty($major['name_en'])) {
                        $majorNames[] = (string) $major['name_en'];
                    }
                }
            }

            $parts = [
                $campus->name_ar,
                $campus->name_en,
                $campus->campus_label_ar ?? '',
                $campus->campus_label_en ?? '',
                $campus->city_ar,
                $campus->city_en ?? '',
                $campus->governorate_id,
                $campus->briefing_ar ?? '',
                ...$majorNames,
            ];

            $campus->search_fold = ArabicSearch::fold(implode(' ', $parts));
        });
    }

    /**
     * @return BelongsTo<University, $this>
     */
    public function university(): BelongsTo
    {
        return $this->belongsTo(University::class);
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }
}
