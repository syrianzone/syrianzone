<?php

namespace App\Services\Recipes;

use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeRevision;
use App\Models\RecipeTag;
use App\Services\Account\AccountDeletion;

/**
 * Single canonical serialization for every entity in the recipes module.
 * Shared across public JSON API, admin JSON API, Inertia props, Dashboard hub,
 * and MCP tools so no transport can drift.
 */
final class RecipePresenter
{
    /**
     * @return array{id: int, name: string, slug: string, governorate_id: string|null, description: string|null, image_url: string|null, recipes_count: int}
     */
    public function city(RecipeCity $city): array
    {
        return [
            'id' => (int) $city->id,
            'name' => $city->name,
            'slug' => $city->slug,
            'governorate_id' => $city->governorate_id,
            'description' => $city->description,
            'image_url' => $city->image_url,
            'recipes_count' => (int) ($city->recipes_count ?? $city->approved_recipes_count ?? 0),
        ];
    }

    /**
     * @return array{id: int, name: string, slug: string, recipes_count: int}
     */
    public function tag(RecipeTag $tag): array
    {
        return [
            'id' => (int) $tag->id,
            'name' => $tag->name,
            'slug' => $tag->slug,
            'recipes_count' => (int) ($tag->recipes_count ?? 0),
        ];
    }

    /**
     * @return array{id: int, name: string, bio: string|null, recipes_count: int}
     */
    public function anonymousAuthor(RecipeAnonymousAuthor $author): array
    {
        return [
            'id' => (int) $author->id,
            'name' => $author->name,
            'bio' => $author->bio,
            'recipes_count' => (int) ($author->recipes_count ?? 0),
        ];
    }

    /**
     * @return array{id: int, name: string, normalized_name: string}
     */
    public function ingredientOption(RecipeIngredient $ingredient): array
    {
        return [
            'id' => (int) $ingredient->id,
            'name' => $ingredient->name,
            'normalized_name' => $ingredient->normalized_name,
        ];
    }

    /**
     * @return array{
     *     id: int,
     *     name: string,
     *     description: string|null,
     *     slug: string,
     *     url: string,
     *     image_url: string|null,
     *     image_thumb_url: string|null,
     *     time_needed: list<array{label: string, value: string}>,
     *     servings: string|null,
     *     difficulty: string,
     *     status: string,
     *     needs_reapproval: bool,
     *     rejection_reason: string|null,
     *     is_anonymous: bool,
     *     author_name: string,
     *     author_id: int|null,
     *     author_avatar_url: string|null,
     *     city: array{id: int, name: string, slug: string, governorate_id: string|null}|null,
     *     tags: list<array{id: int, name: string, slug: string}>,
     *     created_at: string|null,
     *     updated_at: string|null,
     *     approved_at: string|null
     * }
     */
    public function summary(Recipe $recipe): array
    {
        $city = $recipe->relationLoaded('city') ? $recipe->city : null;
        $tags = $recipe->relationLoaded('tags')
            ? $recipe->tags->map(fn (RecipeTag $tag): array => [
                'id' => (int) $tag->id,
                'name' => $tag->name,
                'slug' => $tag->slug,
            ])->values()->all()
            : [];

        $authorUser = (! $recipe->is_anonymous && $recipe->relationLoaded('user')) ? $recipe->user : null;

        return [
            'id' => (int) $recipe->id,
            'name' => $recipe->name,
            'description' => $recipe->description,
            'slug' => $recipe->slug,
            'url' => $recipe->publicPath(),
            'image_url' => $recipe->image_url,
            'image_thumb_url' => $recipe->image_thumb_url,
            'time_needed' => RecipeNormalizer::timeNeeded($recipe->time_needed),
            'servings' => $recipe->servings !== null ? RecipeNormalizer::westernDigits($recipe->servings) : null,
            'difficulty' => $recipe->difficulty,
            'status' => $recipe->status,
            'needs_reapproval' => (bool) $recipe->needs_reapproval,
            'rejection_reason' => $recipe->rejection_reason,
            'is_anonymous' => (bool) $recipe->is_anonymous,
            'author_name' => $recipe->authorName(),
            'author_id' => $authorUser && $authorUser->purged_at === null ? (int) $authorUser->id : null,
            'author_avatar_url' => $authorUser && $authorUser->purged_at === null ? $authorUser->avatar_url : null,
            'city' => $city ? [
                'id' => (int) $city->id,
                'name' => $city->name,
                'slug' => $city->slug,
                'governorate_id' => $city->governorate_id,
            ] : null,
            'tags' => $tags,
            'created_at' => $recipe->created_at?->toIso8601String(),
            'updated_at' => $recipe->updated_at?->toIso8601String(),
            'approved_at' => $recipe->approved_at?->toIso8601String(),
        ];
    }

    /**
     * @param  iterable<int, Recipe>  $recipes
     * @return list<array{
     *     id: int,
     *     name: string,
     *     description: string|null,
     *     slug: string,
     *     url: string,
     *     image_url: string|null,
     *     image_thumb_url: string|null,
     *     time_needed: list<array{label: string, value: string}>,
     *     servings: string|null,
     *     difficulty: string,
     *     status: string,
     *     needs_reapproval: bool,
     *     rejection_reason: string|null,
     *     is_anonymous: bool,
     *     author_name: string,
     *     author_id: int|null,
     *     author_avatar_url: string|null,
     *     city: array{id: int, name: string, slug: string, governorate_id: string|null}|null,
     *     tags: list<array{id: int, name: string, slug: string}>,
     *     created_at: string|null,
     *     updated_at: string|null,
     *     approved_at: string|null
     * }>
     */
    public function summaries(iterable $recipes): array
    {
        $items = [];
        foreach ($recipes as $recipe) {
            $items[] = $this->summary($recipe);
        }

        return $items;
    }

    /**
     * @return array{
     *     id: int,
     *     name: string,
     *     description: string|null,
     *     slug: string,
     *     url: string,
     *     image_url: string|null,
     *     image_thumb_url: string|null,
     *     time_needed: list<array{label: string, value: string}>,
     *     servings: string|null,
     *     difficulty: string,
     *     status: string,
     *     needs_reapproval: bool,
     *     rejection_reason: string|null,
     *     is_anonymous: bool,
     *     anonymous_author_id: int|null,
     *     author_name: string,
     *     author_id: int|null,
     *     author_avatar_url: string|null,
     *     city: array{id: int, name: string, slug: string, governorate_id: string|null}|null,
     *     tags: list<array{id: int, name: string, slug: string}>,
     *     ingredient_groups: list<array{name: string|null, items: list<array{id: int, name: string, amount: string|null, unit: string|null, descriptor: string|null, sort_order: int}>}>,
     *     step_groups: list<array{name: string|null, items: list<string>}>,
     *     created_at: string|null,
     *     updated_at: string|null,
     *     approved_at: string|null
     * }
     */
    public function detail(Recipe $recipe): array
    {
        return array_merge($this->summary($recipe), [
            'anonymous_author_id' => $recipe->anonymous_author_id !== null ? (int) $recipe->anonymous_author_id : null,
            'ingredient_groups' => $this->groupIngredients($recipe),
            'step_groups' => RecipeNormalizer::steps($recipe->steps),
        ]);
    }

    /**
     * @return array{
     *     id: int,
     *     recipe_id: int,
     *     user_id: int|null,
     *     editor_name: string,
     *     change_summary: string|null,
     *     content: array{name: string|null, description: string|null, servings: string|null, difficulty: string|null, step_groups: list<array{name: string|null, items: list<string>}>, time_needed: list<array{label: string, value: string}>},
     *     created_at: string|null
     * }
     */
    public function revision(RecipeRevision $revision): array
    {
        $raw = is_array($revision->content) ? $revision->content : [];
        $editor = $revision->relationLoaded('user') ? $revision->user : null;

        return [
            'id' => (int) $revision->id,
            'recipe_id' => (int) $revision->recipe_id,
            'user_id' => $revision->user_id !== null ? (int) $revision->user_id : null,
            'editor_name' => $editor
                ? ($editor->purged_at !== null ? AccountDeletion::ERASED_NAME : $editor->name)
                : 'مجهول',
            'change_summary' => $revision->change_summary,
            'content' => [
                'name' => isset($raw['name']) && is_string($raw['name']) ? $raw['name'] : null,
                'description' => isset($raw['description']) && is_string($raw['description']) ? $raw['description'] : null,
                'servings' => isset($raw['servings']) && is_scalar($raw['servings']) ? (string) $raw['servings'] : null,
                'difficulty' => isset($raw['difficulty']) && is_string($raw['difficulty']) ? $raw['difficulty'] : null,
                'step_groups' => RecipeNormalizer::steps($raw['steps'] ?? ($raw['step_groups'] ?? [])),
                'time_needed' => RecipeNormalizer::timeNeeded($raw['time_needed'] ?? null),
            ],
            'created_at' => $revision->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{
     *     id: int,
     *     user_id: int,
     *     author_name: string,
     *     name: string,
     *     slug: string|null,
     *     description: string|null,
     *     cover_image_url: string|null,
     *     is_default: bool,
     *     is_public: bool,
     *     status: string,
     *     recipes_count: int,
     *     created_at: string|null,
     *     updated_at: string|null
     * }
     */
    public function recipeList(RecipeList $list): array
    {
        $user = $list->relationLoaded('user') ? $list->user : null;

        return [
            'id' => (int) $list->id,
            'user_id' => (int) $list->user_id,
            'author_name' => $user
                ? ($user->purged_at !== null ? AccountDeletion::ERASED_NAME : $user->name)
                : 'مجهول',
            'name' => $list->name,
            'slug' => $list->slug,
            'description' => $list->description,
            'cover_image_url' => $list->cover_image_url,
            'is_default' => (bool) $list->is_default,
            'is_public' => (bool) $list->is_public,
            'status' => $list->status,
            'recipes_count' => (int) ($list->recipes_count ?? ($list->relationLoaded('recipes') ? $list->recipes->count() : 0)),
            'created_at' => $list->created_at?->toIso8601String(),
            'updated_at' => $list->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{id: int, name: string, slug: string, description: string|null, start_date: string, end_date: string, days_count: int, type: string, is_active: bool}
     */
    public function mealPlanPreset(MealPlanPreset $preset): array
    {
        return [
            'id' => (int) $preset->id,
            'name' => $preset->name,
            'slug' => $preset->slug,
            'description' => $preset->description,
            'start_date' => $preset->start_date->toDateString(),
            'end_date' => $preset->end_date->toDateString(),
            'days_count' => $preset->daysCount(),
            'type' => $preset->type,
            'is_active' => (bool) $preset->is_active,
        ];
    }

    /**
     * @return array{
     *     id: int,
     *     meal_plan_id: int,
     *     date: string,
     *     recipe_id: int|null,
     *     custom_title: string|null,
     *     title: string,
     *     notes: string|null,
     *     meal_type: string,
     *     is_done: bool,
     *     sort_order: int,
     *     recipe: array{id: int, name: string, slug: string, url: string, image_thumb_url: string|null, difficulty: string}|null
     * }
     */
    public function mealPlanEntry(MealPlanEntry $entry): array
    {
        $recipe = $entry->relationLoaded('recipe') ? $entry->recipe : null;

        return [
            'id' => (int) $entry->id,
            'meal_plan_id' => (int) $entry->meal_plan_id,
            'date' => $entry->date->toDateString(),
            'recipe_id' => $entry->recipe_id !== null ? (int) $entry->recipe_id : null,
            'custom_title' => $entry->custom_title,
            'title' => $entry->displayTitle(),
            'notes' => $entry->notes,
            'meal_type' => $entry->meal_type,
            'is_done' => (bool) $entry->is_done,
            'sort_order' => (int) $entry->sort_order,
            'recipe' => $recipe ? [
                'id' => (int) $recipe->id,
                'name' => $recipe->name,
                'slug' => $recipe->slug,
                'url' => $recipe->publicPath(),
                'image_thumb_url' => $recipe->image_thumb_url,
                'difficulty' => $recipe->difficulty,
            ] : null,
        ];
    }

    /**
     * @param  iterable<int, MealPlanEntry>  $entries
     * @return list<array{
     *     id: int,
     *     meal_plan_id: int,
     *     date: string,
     *     recipe_id: int|null,
     *     custom_title: string|null,
     *     title: string,
     *     notes: string|null,
     *     meal_type: string,
     *     is_done: bool,
     *     sort_order: int,
     *     recipe: array{id: int, name: string, slug: string, url: string, image_thumb_url: string|null, difficulty: string}|null
     * }>
     */
    public function mealPlanEntries(iterable $entries): array
    {
        $items = [];
        foreach ($entries as $entry) {
            $items[] = $this->mealPlanEntry($entry);
        }

        return $items;
    }

    /**
     * @return array{
     *     id: int,
     *     user_id: int,
     *     author_name: string,
     *     name: string,
     *     slug: string,
     *     description: string|null,
     *     start_date: string,
     *     end_date: string,
     *     days_count: int,
     *     preset_id: int|null,
     *     is_public: bool,
     *     share_token: string|null,
     *     entries_count: int,
     *     done_count: int,
     *     created_at: string|null,
     *     updated_at: string|null
     * }
     */
    public function mealPlan(MealPlan $plan): array
    {
        $user = $plan->relationLoaded('user') ? $plan->user : null;

        return [
            'id' => (int) $plan->id,
            'user_id' => (int) $plan->user_id,
            'author_name' => $user
                ? ($user->purged_at !== null ? AccountDeletion::ERASED_NAME : $user->name)
                : 'مجهول',
            'name' => $plan->name,
            'slug' => $plan->slug,
            'description' => $plan->description,
            'start_date' => $plan->start_date->toDateString(),
            'end_date' => $plan->end_date->toDateString(),
            'days_count' => $plan->daysCount(),
            'preset_id' => $plan->preset_id !== null ? (int) $plan->preset_id : null,
            'is_public' => (bool) $plan->is_public,
            'share_token' => $plan->share_token,
            'entries_count' => (int) ($plan->entries_count ?? ($plan->relationLoaded('entries') ? $plan->entries->count() : 0)),
            'done_count' => (int) ($plan->done_entries_count ?? ($plan->relationLoaded('entries') ? $plan->entries->where('is_done', true)->count() : 0)),
            'created_at' => $plan->created_at?->toIso8601String(),
            'updated_at' => $plan->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return array{
     *     id: int,
     *     user_id: int,
     *     reporter_name: string,
     *     reportable_type: string,
     *     reportable_id: int,
     *     target_name: string|null,
     *     target_url: string|null,
     *     type: string,
     *     message: string,
     *     status: string,
     *     admin_note: string|null,
     *     admin_reply: string|null,
     *     created_at: string|null,
     *     updated_at: string|null
     * }
     */
    public function report(RecipeReport $report, bool $includeAdminNote = false): array
    {
        $user = $report->relationLoaded('user') ? $report->user : null;
        $targetName = null;
        $targetUrl = null;

        if ($report->reportable_type === RecipeReport::TARGET_RECIPE && $report->relationLoaded('recipe') && $report->recipe) {
            $targetName = $report->recipe->name;
            $targetUrl = $report->recipe->publicPath();
        } elseif ($report->reportable_type === RecipeReport::TARGET_LIST && $report->relationLoaded('recipeList') && $report->recipeList) {
            $targetName = $report->recipeList->name;
            $targetUrl = '/recipes/lists/'.$report->recipeList->id;
        }

        return [
            'id' => (int) $report->id,
            'user_id' => (int) $report->user_id,
            'reporter_name' => $user
                ? ($user->purged_at !== null ? AccountDeletion::ERASED_NAME : $user->name)
                : 'مجهول',
            'reportable_type' => $report->reportable_type,
            'reportable_id' => (int) $report->reportable_id,
            'target_name' => $targetName,
            'target_url' => $targetUrl,
            'type' => $report->type,
            'message' => $report->message,
            'status' => $report->status,
            'admin_note' => $includeAdminNote ? $report->admin_note : null,
            'admin_reply' => $report->admin_reply,
            'created_at' => $report->created_at?->toIso8601String(),
            'updated_at' => $report->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return list<array{name: string|null, items: list<array{id: int, name: string, amount: string|null, unit: string|null, descriptor: string|null, sort_order: int}>}>
     */
    private function groupIngredients(Recipe $recipe): array
    {
        if (! $recipe->relationLoaded('ingredients')) {
            return [];
        }

        $grouped = [];
        foreach ($recipe->ingredients as $ingredient) {
            $pivot = $ingredient->pivot;
            $groupName = isset($pivot->group) && is_string($pivot->group) && trim($pivot->group) !== ''
                ? trim($pivot->group)
                : '';

            if (! isset($grouped[$groupName])) {
                $grouped[$groupName] = [
                    'name' => $groupName !== '' ? $groupName : null,
                    'items' => [],
                ];
            }

            $amount = isset($pivot->amount) && is_scalar($pivot->amount) && trim((string) $pivot->amount) !== ''
                ? RecipeNormalizer::westernDigits(trim((string) $pivot->amount))
                : null;

            $grouped[$groupName]['items'][] = [
                'id' => (int) $ingredient->id,
                'name' => $ingredient->name,
                'amount' => $amount,
                'unit' => isset($pivot->unit) && is_string($pivot->unit) && trim($pivot->unit) !== '' ? trim($pivot->unit) : null,
                'descriptor' => isset($pivot->ingredient_descriptor) && is_string($pivot->ingredient_descriptor) && trim($pivot->ingredient_descriptor) !== ''
                    ? trim($pivot->ingredient_descriptor)
                    : null,
                'sort_order' => (int) ($pivot->sort_order ?? 0),
            ];
        }

        return array_values($grouped);
    }
}
