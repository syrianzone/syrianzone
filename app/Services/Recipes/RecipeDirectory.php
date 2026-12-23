<?php

namespace App\Services\Recipes;

use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeTag;
use App\Models\User;
use App\Support\ArabicSearch;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * Public read-only query surface for approved recipes, ingredients, tags,
 * variations, and contributor profiles.
 */
final class RecipeDirectory
{
    /**
     * Browse approved recipes with optional search, taxonomy, author, and sort filters.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Recipe>
     */
    public function browse(array $filters = [], int $perPage = 12): LengthAwarePaginator
    {
        $perPage = max(1, min(48, $perPage));

        $query = Recipe::approved()
            ->with(['city', 'tags', 'user', 'anonymousAuthor']);

        if (isset($filters['q']) && is_string($filters['q']) && trim($filters['q']) !== '') {
            $raw = trim($filters['q']);
            $folded = ArabicSearch::fold($raw);
            $term = $folded !== '' ? $folded : $raw;
            $like = '%'.addcslashes($term, '%_\\').'%';

            // Pre-resolve matching taxonomy/ingredient IDs once instead of running
            // correlated EXISTS subqueries with LIKE scans per recipe row.
            $matchingCityIds = RecipeCity::query()
                ->where('name_fold', 'like', $like)
                ->pluck('id')
                ->all();
            $matchingTagIds = RecipeTag::query()
                ->where('name_fold', 'like', $like)
                ->pluck('id')
                ->all();
            $matchingIngredientIds = RecipeIngredient::query()
                ->where('normalized_name', 'like', $like)
                ->pluck('id')
                ->all();

            $query->where(function (Builder $q) use ($like, $matchingCityIds, $matchingTagIds, $matchingIngredientIds): void {
                $q->where('name_fold', 'like', $like)
                    ->orWhere('description_fold', 'like', $like);

                if ($matchingCityIds !== []) {
                    $q->orWhereIn('recipe_city_id', $matchingCityIds);
                }

                if ($matchingIngredientIds !== []) {
                    $q->orWhereExists(function ($sub) use ($matchingIngredientIds): void {
                        $sub->selectRaw('1')
                            ->from('recipe_ingredient_items')
                            ->whereColumn('recipe_ingredient_items.recipe_id', 'recipes.id')
                            ->whereIn('recipe_ingredient_items.ingredient_id', $matchingIngredientIds);
                    });
                }

                if ($matchingTagIds !== []) {
                    $q->orWhereExists(function ($sub) use ($matchingTagIds): void {
                        $sub->selectRaw('1')
                            ->from('recipe_tag_assignments')
                            ->whereColumn('recipe_tag_assignments.recipe_id', 'recipes.id')
                            ->whereIn('recipe_tag_assignments.recipe_tag_id', $matchingTagIds);
                    });
                }
            });
        }

        if (isset($filters['city']) && is_string($filters['city']) && trim($filters['city']) !== '') {
            $citySlug = trim($filters['city']);
            $query->whereHas('city', fn (Builder $cq) => $cq->where('slug', $citySlug));
        }

        if (isset($filters['tag']) && is_string($filters['tag']) && trim($filters['tag']) !== '') {
            $tagSlug = trim($filters['tag']);
            $query->whereHas('tags', fn (Builder $tq) => $tq->where('slug', $tagSlug));
        }

        if (isset($filters['tags']) && is_array($filters['tags']) && $filters['tags'] !== []) {
            $this->applyTagListFilter($query, $filters['tags']);
        }

        if (isset($filters['difficulty']) && is_string($filters['difficulty']) && trim($filters['difficulty']) !== '') {
            $query->where('difficulty', trim($filters['difficulty']));
        }

        if (isset($filters['ingredient']) && is_string($filters['ingredient']) && trim($filters['ingredient']) !== '') {
            $this->applyIngredientListFilter($query, [$filters['ingredient']]);
        }

        if (isset($filters['ingredients']) && is_array($filters['ingredients']) && $filters['ingredients'] !== []) {
            $this->applyIngredientListFilter($query, $filters['ingredients']);
        }

        if (isset($filters['author_id']) && is_numeric($filters['author_id'])) {
            $query->where('user_id', (int) $filters['author_id'])
                ->where('is_anonymous', false);
        }

        $sort = isset($filters['sort']) && is_string($filters['sort']) ? $filters['sort'] : 'latest';
        match ($sort) {
            'oldest' => $query->orderBy('created_at')->orderBy('id'),
            'name' => $query->orderBy('name')->orderBy('id'),
            default => $query->orderByDesc('created_at')->orderByDesc('id'),
        };

        return $query->paginate($perPage);
    }

    public function findPublishedBySlug(string $slug): ?Recipe
    {
        return Recipe::approved()
            ->where('slug', $slug)
            ->with(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients'])
            ->first();
    }

    /**
     * Find approved recipes sharing the same folded name or sharing ingredients.
     *
     * @return array{same_name: Collection<int, Recipe>, similar_ingredients: Collection<int, Recipe>}
     */
    public function variations(Recipe $recipe, int $limit = 6): array
    {
        $limit = max(1, $limit);
        $nameFold = $recipe->name_fold ?: ArabicSearch::fold($recipe->name);

        $sameName = $nameFold !== ''
            ? Recipe::approved()
                ->where('id', '!=', $recipe->id)
                ->where('name_fold', $nameFold)
                ->with(['city', 'tags', 'user', 'anonymousAuthor'])
                ->orderByDesc('created_at')
                ->orderByDesc('id')
                ->limit($limit)
                ->get()
            : new Collection;

        $ingredientIds = $recipe->relationLoaded('ingredients')
            ? $recipe->ingredients->pluck('id')->all()
            : $recipe->ingredients()->pluck('recipe_ingredients_catalog.id')->all();

        $similarIngredients = $ingredientIds !== []
            ? Recipe::approved()
                ->where('id', '!=', $recipe->id)
                ->whereHas('ingredients', fn (Builder $iq) => $iq->whereIn('recipe_ingredients_catalog.id', $ingredientIds))
                ->withCount(['ingredients as shared_ingredients_count' => fn (Builder $iq) => $iq->whereIn('recipe_ingredients_catalog.id', $ingredientIds)])
                ->with(['city', 'tags', 'user', 'anonymousAuthor'])
                ->orderByDesc('shared_ingredients_count')
                ->orderByDesc('created_at')
                ->orderByDesc('id')
                ->limit($limit)
                ->get()
            : new Collection;

        return [
            'same_name' => $sameName,
            'similar_ingredients' => $similarIngredients,
        ];
    }

    /**
     * Folded prefix/substring search over master ingredients.
     *
     * @return Collection<int, RecipeIngredient>
     */
    public function searchIngredients(string $query, int $limit = 15): Collection
    {
        $limit = max(1, $limit);
        $trimmed = trim($query);

        if ($trimmed === '') {
            return RecipeIngredient::query()
                ->orderBy('name')
                ->limit($limit)
                ->get();
        }

        $normalized = RecipeIngredient::normalize($trimmed);
        $folded = ArabicSearch::fold($trimmed);
        $term = $normalized !== '' ? $normalized : ($folded !== '' ? $folded : $trimmed);

        $escaped = addcslashes($term, '%_\\');
        $escapedRaw = addcslashes($trimmed, '%_\\');
        $prefix = $escaped.'%';
        $contains = '%'.$escaped.'%';
        $rawContains = '%'.$escapedRaw.'%';

        return RecipeIngredient::query()
            ->where(function (Builder $q) use ($contains, $rawContains): void {
                $q->where('normalized_name', 'like', $contains)
                    ->orWhere('name', 'like', $rawContains);
            })
            ->orderByRaw('CASE WHEN normalized_name LIKE ? THEN 0 ELSE 1 END', [$prefix])
            ->orderBy('name')
            ->limit($limit)
            ->get();
    }

    /**
     * All tags ordered by name with approved recipe counts.
     *
     * @return Collection<int, RecipeTag>
     */
    public function tags(): Collection
    {
        return RecipeTag::query()
            ->withCount(['recipes' => fn (Builder $q) => $q->where('status', Recipe::STATUS_APPROVED)])
            ->orderBy('name')
            ->get();
    }

    /**
     * Public profile and paginated approved non-anonymous recipes for a contributor.
     *
     * @return array{user: array{id: int, name: string, avatar_url: string|null}, recipes: LengthAwarePaginator<int, Recipe>, approved_count: int}|null
     */
    public function authorProfile(int $userId, int $perPage = 12): ?array
    {
        $user = User::whereKey($userId)
            ->whereNull('deleted_at')
            ->whereNull('purged_at')
            ->first();

        if (! $user) {
            return null;
        }

        $perPage = max(1, min(48, $perPage));

        $paginator = Recipe::approved()
            ->where('user_id', $user->id)
            ->where('is_anonymous', false)
            ->with(['city', 'tags', 'user'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        return [
            'user' => [
                'id' => (int) $user->id,
                'name' => $user->name,
                'avatar_url' => $user->avatar_url,
            ],
            'recipes' => $paginator,
            'approved_count' => $paginator->total(),
        ];
    }

    /**
     * Public aggregate stats for the recipes hub and about page.
     *
     * @return array{recipes_count: int, cities_count: int, tags_count: int, contributors_count: int}
     */
    public function stats(): array
    {
        $recipesCount = Recipe::approved()->count();
        $citiesCount = RecipeCity::query()
            ->whereHas('recipes', fn (Builder $q) => $q->where('status', Recipe::STATUS_APPROVED))
            ->count();
        $tagsCount = RecipeTag::query()
            ->whereHas('recipes', fn (Builder $q) => $q->where('status', Recipe::STATUS_APPROVED))
            ->count();
        $contributorsCount = (int) Recipe::approved()
            ->where('is_anonymous', false)
            ->whereNotNull('user_id')
            ->distinct('user_id')
            ->count('user_id');

        return [
            'recipes_count' => $recipesCount,
            'cities_count' => $citiesCount,
            'tags_count' => $tagsCount,
            'contributors_count' => $contributorsCount,
        ];
    }

    /**
     * @param  Builder<Recipe>  $query
     * @param  array<int, mixed>  $values
     */
    private function applyTagListFilter(Builder $query, array $values): void
    {
        $ids = [];
        $slugs = [];

        foreach ($values as $value) {
            if (is_int($value) || (is_string($value) && ctype_digit(trim($value)))) {
                $ids[] = (int) $value;
            } elseif (is_string($value) && trim($value) !== '') {
                $slugs[] = trim($value);
            }
        }

        if ($ids === [] && $slugs === []) {
            return;
        }

        $query->whereHas('tags', function (Builder $tq) use ($ids, $slugs): void {
            $tq->where(function (Builder $inner) use ($ids, $slugs): void {
                if ($ids !== []) {
                    $inner->whereIn('recipe_tags.id', $ids);
                }
                if ($slugs !== []) {
                    $method = $ids !== [] ? 'orWhereIn' : 'whereIn';
                    $inner->{$method}('recipe_tags.slug', $slugs);
                }
            });
        });
    }

    /**
     * @param  Builder<Recipe>  $query
     * @param  array<int, mixed>  $values
     */
    private function applyIngredientListFilter(Builder $query, array $values): void
    {
        $ids = [];
        $normalizedNames = [];
        $rawNames = [];

        foreach ($values as $value) {
            if (is_int($value) || (is_string($value) && ctype_digit(trim($value)))) {
                $ids[] = (int) $value;
            } elseif (is_string($value) && trim($value) !== '') {
                $trimmed = trim($value);
                $rawNames[] = $trimmed;
                $normalized = RecipeIngredient::normalize($trimmed);
                if ($normalized !== '') {
                    $normalizedNames[] = $normalized;
                }
            }
        }

        if ($ids === [] && $normalizedNames === [] && $rawNames === []) {
            return;
        }

        $query->whereHas('ingredients', function (Builder $iq) use ($ids, $normalizedNames, $rawNames): void {
            $iq->where(function (Builder $inner) use ($ids, $normalizedNames, $rawNames): void {
                $hasClause = false;
                if ($ids !== []) {
                    $inner->whereIn('recipe_ingredients_catalog.id', $ids);
                    $hasClause = true;
                }
                if ($normalizedNames !== []) {
                    $method = $hasClause ? 'orWhereIn' : 'whereIn';
                    $inner->{$method}('recipe_ingredients_catalog.normalized_name', $normalizedNames);
                    $hasClause = true;
                }
                if ($rawNames !== []) {
                    $method = $hasClause ? 'orWhereIn' : 'whereIn';
                    $inner->{$method}('recipe_ingredients_catalog.name', $rawNames);
                }
            });
        });
    }
}
