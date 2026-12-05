<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\Pivot;

class RecipeIngredientItem extends Pivot
{
    protected $table = 'recipe_ingredient_items';

    public $incrementing = true;

    public $timestamps = false;

    protected $fillable = [
        'recipe_id',
        'ingredient_id',
        'amount',
        'unit',
        'ingredient_descriptor',
        'group',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
        ];
    }
}
