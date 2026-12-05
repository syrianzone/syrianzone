<?php

namespace App\Models;

use App\Support\ArabicSearch;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class RecipeIngredient extends Model
{
    use HasFactory;

    protected $table = 'recipe_ingredients_catalog';

    protected $fillable = [
        'name',
        'normalized_name',
        'legacy_id',
    ];

    protected static function booted(): void
    {
        static::saving(function (RecipeIngredient $ingredient): void {
            if ($ingredient->isDirty('name') || empty($ingredient->normalized_name)) {
                $ingredient->normalized_name = self::normalize($ingredient->name);
            }
        });
    }

    public static function normalize(string $name): string
    {
        $cleaned = (string) preg_replace('/^\d+[\s,]*/u', '', $name);
        $cleaned = (string) preg_replace('/\([^)]*\)/u', '', $cleaned);
        $folded = ArabicSearch::fold($cleaned);

        return $folded !== '' ? $folded : mb_strtolower(trim($name));
    }

    /**
     * @return BelongsToMany<Recipe, $this>
     */
    public function recipes(): BelongsToMany
    {
        return $this->belongsToMany(Recipe::class, 'recipe_ingredient_items', 'ingredient_id', 'recipe_id')
            ->using(RecipeIngredientItem::class)
            ->withPivot(['amount', 'unit', 'ingredient_descriptor', 'group', 'sort_order']);
    }
}
