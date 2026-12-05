<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class MealPlan extends Model
{
    use HasFactory;

    protected $table = 'meal_plans';

    protected $fillable = [
        'user_id',
        'name',
        'slug',
        'description',
        'start_date',
        'end_date',
        'preset_id',
        'is_public',
        'share_token',
        'legacy_id',
    ];

    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'is_public' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (MealPlan $plan): void {
            if (empty($plan->slug)) {
                $base = Str::slug($plan->name);
                $plan->slug = ($base !== '' ? $base : 'plan').'-'.Str::random(6);
            }
            if (empty($plan->share_token)) {
                $plan->share_token = Str::random(32);
            }
        });
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    /**
     * @return BelongsTo<MealPlanPreset, $this>
     */
    public function preset(): BelongsTo
    {
        return $this->belongsTo(MealPlanPreset::class, 'preset_id');
    }

    /**
     * @return HasMany<MealPlanEntry, $this>
     */
    public function entries(): HasMany
    {
        return $this->hasMany(MealPlanEntry::class)->orderBy('date')->orderBy('sort_order');
    }

    public function daysCount(): int
    {
        if (! $this->start_date || ! $this->end_date) {
            return 0;
        }

        return (int) $this->start_date->diffInDays($this->end_date) + 1;
    }
}
