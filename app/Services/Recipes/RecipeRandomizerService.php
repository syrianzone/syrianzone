<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeIngredient;
use Illuminate\Database\Eloquent\Builder;

/**
 * Picks a random approved recipe matching optional city, tag, difficulty,
 * and ingredient filters, falling back to admin-configured default tags when
 * no filter is supplied.
 */
final class RecipeRandomizerService
{
    public function __construct(
        private readonly RecipeSettingsService $settings,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return array{pool_count: int, recipe: Recipe|null}
     */
    public function pick(array $filters = []): array
    {
        $baseQuery = Recipe::approved();

        $excludeRecipeIds = $this->normalizeIds($filters['exclude_recipe_ids'] ?? []);
        if ($excludeRecipeIds !== []) {
            $baseQuery->whereNotIn('id', $excludeRecipeIds);
        }

        $citySlug = isset($filters['city']) && is_string($filters['city']) ? trim($filters['city']) : '';
        $tagIds = $this->normalizeIds($filters['tag_ids'] ?? []);
        $difficulty = isset($filters['difficulty']) && is_string($filters['difficulty']) ? trim($filters['difficulty']) : '';
        $includeIngredients = $this->parseIngredientFilter($filters['include_ingredients'] ?? []);
        $excludeIngredients = $this->parseIngredientFilter($filters['exclude_ingredients'] ?? []);

        $hasExplicitFilter = $citySlug !== ''
            || $tagIds !== []
            || $difficulty !== ''
            || $includeIngredients !== null
            || $excludeIngredients !== null;

        $query = clone $baseQuery;

        if ($hasExplicitFilter) {
            if ($citySlug !== '') {
                $query->whereHas('city', fn (Builder $cq) => $cq->where('slug', $citySlug));
            }
            if ($tagIds !== []) {
                $query->whereHas('tags', fn (Builder $tq) => $tq->whereIn('recipe_tags.id', $tagIds));
            }
            if ($difficulty !== '') {
                $query->where('difficulty', $difficulty);
            }
            if ($includeIngredients !== null) {
                $query->whereHas('ingredients', fn (Builder $iq) => $this->applyIngredientConditions($iq, $includeIngredients));
            }
            if ($excludeIngredients !== null) {
                $query->whereDoesntHave('ingredients', fn (Builder $iq) => $this->applyIngredientConditions($iq, $excludeIngredients));
            }
        } else {
            $defaultTagIds = $this->settings->get()['randomizer_tag_ids'];
            if ($defaultTagIds !== []) {
                $taggedQuery = (clone $baseQuery)->whereHas('tags', fn (Builder $tq) => $tq->whereIn('recipe_tags.id', $defaultTagIds));
                if ((clone $taggedQuery)->exists()) {
                    $query = $taggedQuery;
                }
            }
        }

        $poolCount = (clone $query)->count();
        if ($poolCount === 0) {
            return [
                'pool_count' => 0,
                'recipe' => null,
            ];
        }

        $offset = random_int(0, $poolCount - 1);
        $recipe = (clone $query)
            ->with(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients'])
            ->orderBy('id')
            ->offset($offset)
            ->limit(1)
            ->first();

        return [
            'pool_count' => $poolCount,
            'recipe' => $recipe,
        ];
    }

    /**
     * @return list<int>
     */
    private function normalizeIds(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }

        return array_values(array_unique(array_map('intval', array_filter($raw, 'is_numeric'))));
    }

    /**
     * @return array{ids: list<int>, normalized: list<string>, raw: list<string>}|null
     */
    private function parseIngredientFilter(mixed $values): ?array
    {
        if (! is_array($values) || $values === []) {
            return null;
        }

        $ids = [];
        $normalized = [];
        $raw = [];

        foreach ($values as $value) {
            if (is_int($value) || (is_string($value) && ctype_digit(trim($value)))) {
                $ids[] = (int) $value;
            } elseif (is_string($value) && trim($value) !== '') {
                $trimmed = trim($value);
                $raw[] = $trimmed;
                $norm = RecipeIngredient::normalize($trimmed);
                if ($norm !== '') {
                    $normalized[] = $norm;
                }
            }
        }

        if ($ids === [] && $normalized === [] && $raw === []) {
            return null;
        }

        return [
            'ids' => array_values(array_unique($ids)),
            'normalized' => array_values(array_unique($normalized)),
            'raw' => array_values(array_unique($raw)),
        ];
    }

    /**
     * @param  Builder<RecipeIngredient>  $query
     * @param  array{ids: list<int>, normalized: list<string>, raw: list<string>}  $parsed
     */
    private function applyIngredientConditions(Builder $query, array $parsed): void
    {
        $query->where(function (Builder $inner) use ($parsed): void {
            $hasClause = false;
            if ($parsed['ids'] !== []) {
                $inner->whereIn('recipe_ingredients_catalog.id', $parsed['ids']);
                $hasClause = true;
            }
            if ($parsed['normalized'] !== []) {
                $method = $hasClause ? 'orWhereIn' : 'whereIn';
                $inner->{$method}('recipe_ingredients_catalog.normalized_name', $parsed['normalized']);
                $hasClause = true;
            }
            if ($parsed['raw'] !== []) {
                $method = $hasClause ? 'orWhereIn' : 'whereIn';
                $inner->{$method}('recipe_ingredients_catalog.name', $parsed['raw']);
            }
        });
    }
}
