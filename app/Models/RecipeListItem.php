<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\Pivot;

class RecipeListItem extends Pivot
{
    protected $table = 'recipe_list_items';

    public $incrementing = true;

    protected $fillable = [
        'recipe_list_id',
        'recipe_id',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
        ];
    }
}
