<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class MealPlanPreset extends Model
{
    use HasFactory;

    public const TYPE_RAMADAN = 'ramadan';

    public const TYPE_CUSTOM = 'custom';

    /** @var list<string> */
    public const TYPES = [
        self::TYPE_RAMADAN,
        self::TYPE_CUSTOM,
    ];

    protected $table = 'meal_plan_presets';

    protected $fillable = [
        'name',
        'slug',
        'description',
        'start_date',
        'end_date',
        'type',
        'is_active',
        'legacy_id',
    ];

    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'is_active' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (MealPlanPreset $preset): void {
            if (empty($preset->slug)) {
                $base = Str::slug($preset->name);
                $preset->slug = ($base !== '' ? $base : 'preset').'-'.Str::random(6);
            }
        });
    }

    /**
     * @return HasMany<MealPlan, $this>
     */
    public function mealPlans(): HasMany
    {
        return $this->hasMany(MealPlan::class, 'preset_id');
    }

    /**
     * @param  Builder<MealPlanPreset>  $query
     * @return Builder<MealPlanPreset>
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function daysCount(): int
    {
        if (! $this->start_date || ! $this->end_date) {
            return 0;
        }

        return (int) $this->start_date->diffInDays($this->end_date) + 1;
    }
}
