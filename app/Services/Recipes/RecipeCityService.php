<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeCity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * Public read queries for Syrian recipe cities and their approved recipe counts.
 */
final class RecipeCityService
{
    /**
     * @return Collection<int, RecipeCity>
     */
    public function allWithCounts(bool $onlyWithRecipes = false): Collection
    {
        return RecipeCity::query()
            ->withCount(['recipes as approved_recipes_count' => fn (Builder $q) => $q->where('status', Recipe::STATUS_APPROVED)])
            // Filter via whereHas rather than HAVING so both MySQL and SQLite execute cleanly without GROUP BY.
            ->when(
                $onlyWithRecipes,
                fn (Builder $q) => $q->whereHas('recipes', fn (Builder $rq) => $rq->where('status', Recipe::STATUS_APPROVED)),
            )
            ->orderByDesc('approved_recipes_count')
            ->orderBy('name')
            ->get();
    }

    public function findBySlug(string $slug): ?RecipeCity
    {
        return RecipeCity::query()
            ->where('slug', $slug)
            ->withCount(['recipes as approved_recipes_count' => fn (Builder $q) => $q->where('status', Recipe::STATUS_APPROVED)])
            ->first();
    }
}
