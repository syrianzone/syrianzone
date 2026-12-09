<?php

namespace App\Models;

use App\Models\Concerns\FoldsSearchColumns;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RecipeAnonymousAuthor extends Model
{
    use FoldsSearchColumns, HasFactory;

    protected $table = 'recipe_anonymous_authors';

    protected $fillable = [
        'name',
        'bio',
        'legacy_id',
    ];

    /**
     * @return HasMany<Recipe, $this>
     */
    public function recipes(): HasMany
    {
        return $this->hasMany(Recipe::class, 'anonymous_author_id');
    }
}
