<?php

namespace App\Models;

use App\Models\Concerns\FoldsSearchColumns;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class RecipeCity extends Model
{
    use FoldsSearchColumns, HasFactory;

    protected $table = 'recipe_cities';

    protected $fillable = [
        'name',
        'slug',
        'governorate_id',
        'description',
        'image_path',
        'legacy_id',
    ];

    protected static function booted(): void
    {
        static::creating(function (RecipeCity $city): void {
            if (empty($city->slug)) {
                $city->slug = Str::slug($city->name) ?: Str::lower(Str::random(8));
            }
        });
    }

    /**
     * @return HasMany<Recipe, $this>
     */
    public function recipes(): HasMany
    {
        return $this->hasMany(Recipe::class, 'recipe_city_id');
    }

    /**
     * @return HasMany<Recipe, $this>
     */
    public function approvedRecipes(): HasMany
    {
        return $this->hasMany(Recipe::class, 'recipe_city_id')->where('status', Recipe::STATUS_APPROVED);
    }

    public function getImageUrlAttribute(): ?string
    {
        return Recipe::resolveImageUrl($this->image_path);
    }
}
