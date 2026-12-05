<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MealPlanEntry extends Model
{
    use HasFactory;

    public const MEAL_MAIN = 'main';

    public const MEAL_IFTAR = 'iftar';

    public const MEAL_SUHOOR = 'suhoor';

    public const MEAL_DESSERT = 'dessert';

    public const MEAL_BREAKFAST = 'breakfast';

    public const MEAL_LUNCH = 'lunch';

    public const MEAL_DINNER = 'dinner';

    /** @var list<string> */
    public const MEAL_TYPES = [
        self::MEAL_MAIN,
        self::MEAL_IFTAR,
        self::MEAL_SUHOOR,
        self::MEAL_DESSERT,
        self::MEAL_BREAKFAST,
        self::MEAL_LUNCH,
        self::MEAL_DINNER,
    ];

    protected $table = 'meal_plan_entries';

    protected $fillable = [
        'meal_plan_id',
        'date',
        'recipe_id',
        'custom_title',
        'notes',
        'meal_type',
        'is_done',
        'sort_order',
        'legacy_id',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'is_done' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<MealPlan, $this>
     */
    public function mealPlan(): BelongsTo
    {
        return $this->belongsTo(MealPlan::class);
    }

    /**
     * @return BelongsTo<Recipe, $this>
     */
    public function recipe(): BelongsTo
    {
        return $this->belongsTo(Recipe::class);
    }

    public function displayTitle(): string
    {
        if (is_string($this->custom_title) && trim($this->custom_title) !== '') {
            return trim($this->custom_title);
        }

        if ($this->recipe !== null) {
            return $this->recipe->name;
        }

        return 'بدون عنوان';
    }
}
