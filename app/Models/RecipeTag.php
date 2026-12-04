<?php

namespace App\Models;

use App\Models\Concerns\FoldsSearchColumns;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Str;

class RecipeTag extends Model
{
    use FoldsSearchColumns, HasFactory;

    protected $table = 'recipe_tags';

    protected $fillable = [
        'name',
        'slug',
        'legacy_id',
    ];

    protected static function booted(): void
    {
        static::creating(function (RecipeTag $tag): void {
            if (empty($tag->slug)) {
                $tag->slug = Str::slug($tag->name) ?: Str::lower(Str::random(8));
            }
        });
    }

    /**
     * @return BelongsToMany<Recipe, $this>
     */
    public function recipes(): BelongsToMany
    {
        return $this->belongsToMany(Recipe::class, 'recipe_tag_assignments', 'recipe_tag_id', 'recipe_id')
            ->withTimestamps();
    }
}
