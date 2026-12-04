<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeRevision;
use App\Models\RecipeTag;
use App\Support\Auth\Actor;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

/**
 * Community & contributor recipe lifecycle: creation, owner/staff edits with
 * revision snapshots, unpublishing, deletion, and revision history.
 */
final class RecipeService
{
    public const LLMS_CACHE_KEY = 'recipes_llms_full_txt_v1';

    public function __construct(
        private readonly RecipePolicy $policy,
        private readonly IngredientSyncService $ingredients,
        private readonly RecipeImageService $images,
        private readonly RecipeSettingsService $settings,
    ) {}

    /**
     * Look up a recipe by slug if the actor is permitted to view it (approved
     * recipes for everyone; drafts/pending/rejected/unpublished for the owner
     * or a staff reviewer).
     */
    public function findBySlugForActor(string $slug, ?Actor $actor = null): ?Recipe
    {
        $recipe = Recipe::query()
            ->where('slug', trim($slug))
            ->with(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients'])
            ->first();

        if ($recipe === null || ! $this->policy->canView($actor, $recipe)) {
            return null;
        }

        return $recipe;
    }

    /**
     * Shared options payload for the recipe create/edit forms.
     *
     * @return array{
     *     cities: Collection<int, RecipeCity>,
     *     tags: Collection<int, RecipeTag>,
     *     anonymous_authors: Collection<int, RecipeAnonymousAuthor>,
     *     difficulties: list<string>,
     *     default_city_id: int|null
     * }
     */
    public function formOptions(?Actor $actor = null): array
    {
        $canManageAnon = $actor !== null && ($actor->can(RecipePolicy::EDIT) || $actor->can(RecipePolicy::APPROVE));

        return [
            'cities' => RecipeCity::query()->orderBy('name')->get(),
            'tags' => RecipeTag::query()->orderBy('name')->get(),
            'anonymous_authors' => $canManageAnon
                ? RecipeAnonymousAuthor::query()->orderBy('name')->get()
                : new Collection,
            'difficulties' => Recipe::DIFFICULTIES,
            'default_city_id' => $this->settings->get()['default_city_id'],
        ];
    }

    /**
     * Paginated list of recipes owned by the authenticated actor, newest first.
     *
     * @return LengthAwarePaginator<int, Recipe>
     *
     * @throws ActionNotAllowed<403>
     */
    public function userRecipes(Actor $actor, int $perPage = 20): LengthAwarePaginator
    {
        $this->policy->authorizeContributor($actor);

        $perPage = max(1, min(100, $perPage));

        return Recipe::query()
            ->where('user_id', $actor->id())
            ->with(['city', 'tags', 'user', 'anonymousAuthor'])
            ->latest()
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    /**
     * Create a new recipe (as pending, draft, or auto-approved for approvers).
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<422>
     */
    public function create(Actor $actor, array $data, ?UploadedFile $image = null): Recipe
    {
        $canEdit = $actor->can(RecipePolicy::EDIT);
        if (! $canEdit) {
            $this->policy->authorizeContributor($actor);
        }

        $steps = RecipeNormalizer::steps($data['steps'] ?? []);
        if ($steps === []) {
            throw RecipeActionException::invalidInput('يرجى إضافة خطوة واحدة على الأقل للوصفة.');
        }

        $timeNeeded = RecipeNormalizer::timeNeeded($data['time_needed'] ?? null);
        $canApprove = $actor->can(RecipePolicy::APPROVE);
        $requestedStatus = $data['status'] ?? null;

        if ($requestedStatus === Recipe::STATUS_DRAFT) {
            $status = Recipe::STATUS_DRAFT;
            $approvedBy = null;
            $approvedAt = null;
        } elseif ($canApprove) {
            $status = Recipe::STATUS_APPROVED;
            $approvedBy = $actor->id();
            $approvedAt = now();
        } else {
            $status = Recipe::STATUS_PENDING;
            $approvedBy = null;
            $approvedAt = null;
        }

        $anonymousAuthorId = $canEdit && isset($data['anonymous_author_id'])
            ? (int) $data['anonymous_author_id']
            : null;

        $isAnonymous = array_key_exists('is_anonymous', $data)
            ? (bool) $data['is_anonymous']
            : ($anonymousAuthorId !== null);

        $imagePaths = $image !== null ? $this->images->storeUpload($image) : null;

        try {
            $recipe = DB::transaction(function () use (
                $actor,
                $data,
                $steps,
                $timeNeeded,
                $status,
                $approvedBy,
                $approvedAt,
                $anonymousAuthorId,
                $isAnonymous,
                $imagePaths,
            ): Recipe {
                $recipe = Recipe::create([
                    'name' => trim((string) $data['name']),
                    'description' => $this->nullableTrim($data['description'] ?? null),
                    'servings' => $this->normalizeServings($data['servings'] ?? null),
                    'difficulty' => (string) $data['difficulty'],
                    'recipe_city_id' => isset($data['recipe_city_id']) ? (int) $data['recipe_city_id'] : null,
                    'user_id' => $actor->id(),
                    'anonymous_author_id' => $anonymousAuthorId,
                    'is_anonymous' => $isAnonymous,
                    'time_needed' => $timeNeeded !== [] ? $timeNeeded : null,
                    'steps' => $steps,
                    'image_path' => $imagePaths['image_path'] ?? null,
                    'image_thumb_path' => $imagePaths['image_thumb_path'] ?? null,
                    'status' => $status,
                    'approved_by' => $approvedBy,
                    'approved_at' => $approvedAt,
                    'needs_reapproval' => false,
                ]);

                if (isset($data['ingredients']) && is_array($data['ingredients'])) {
                    $this->ingredients->sync($recipe, $data['ingredients']);
                }

                if (isset($data['tag_ids']) && is_array($data['tag_ids'])) {
                    $recipe->tags()->sync($this->cleanIds($data['tag_ids']));
                }

                return $recipe;
            });
        } catch (\Throwable $e) {
            if ($imagePaths !== null) {
                $this->images->delete($imagePaths['image_path'], $imagePaths['image_thumb_path']);
            }
            throw $e;
        }

        if ($status === Recipe::STATUS_APPROVED) {
            RecipeMarkdownService::forgetCache();
            RecipeOfTheDay::forgetForDay();
        }

        return $recipe->fresh(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']) ?? $recipe;
    }

    /**
     * Update a recipe, recording a revision snapshot of its prior state.
     * Non-approvers editing an already-approved recipe trigger `needs_reapproval`.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<422>
     */
    public function update(Actor $actor, Recipe $recipe, array $data, ?UploadedFile $image = null): Recipe
    {
        $this->policy->authorizeOwnerOr($actor, $recipe, RecipePolicy::EDIT);

        $canEdit = $actor->can(RecipePolicy::EDIT);
        $canApprove = $actor->can(RecipePolicy::APPROVE);

        if (array_key_exists('steps', $data)) {
            $normalizedSteps = RecipeNormalizer::steps($data['steps']);
            if ($normalizedSteps === []) {
                throw RecipeActionException::invalidInput('يرجى إضافة خطوة واحدة على الأقل للوصفة.');
            }
        } else {
            $normalizedSteps = null;
        }

        $newImagePaths = $image !== null ? $this->images->storeUpload($image) : null;
        $oldImagePath = $recipe->image_path;
        $oldThumbPath = $recipe->image_thumb_path;
        $removeImage = ! empty($data['remove_image']) && $newImagePaths === null;

        try {
            DB::transaction(function () use (
                $actor,
                $recipe,
                $data,
                $canEdit,
                $canApprove,
                $normalizedSteps,
                $newImagePaths,
                $removeImage,
            ): void {
                $recipe->loadMissing(['tags', 'ingredients']);

                RecipeRevision::create([
                    'recipe_id' => $recipe->id,
                    'user_id' => $actor->id(),
                    'change_summary' => $this->nullableTrim($data['change_summary'] ?? null),
                    'content' => $this->revisionSnapshot($recipe),
                ]);

                $updates = [];

                if (array_key_exists('name', $data)) {
                    $updates['name'] = trim((string) $data['name']);
                }
                if (array_key_exists('description', $data)) {
                    $updates['description'] = $this->nullableTrim($data['description']);
                }
                if (array_key_exists('servings', $data)) {
                    $updates['servings'] = $this->normalizeServings($data['servings']);
                }
                if (array_key_exists('difficulty', $data)) {
                    $updates['difficulty'] = (string) $data['difficulty'];
                }
                if (array_key_exists('recipe_city_id', $data)) {
                    $updates['recipe_city_id'] = $data['recipe_city_id'] !== null ? (int) $data['recipe_city_id'] : null;
                }
                if (array_key_exists('is_anonymous', $data)) {
                    $updates['is_anonymous'] = (bool) $data['is_anonymous'];
                }
                if ($canEdit && array_key_exists('anonymous_author_id', $data)) {
                    $updates['anonymous_author_id'] = $data['anonymous_author_id'] !== null
                        ? (int) $data['anonymous_author_id']
                        : null;
                }
                if (array_key_exists('time_needed', $data)) {
                    $normalizedTime = RecipeNormalizer::timeNeeded($data['time_needed']);
                    $updates['time_needed'] = $normalizedTime !== [] ? $normalizedTime : null;
                }
                if ($normalizedSteps !== null) {
                    $updates['steps'] = $normalizedSteps;
                }

                if ($newImagePaths !== null) {
                    $updates['image_path'] = $newImagePaths['image_path'];
                    $updates['image_thumb_path'] = $newImagePaths['image_thumb_path'];
                } elseif ($removeImage) {
                    $updates['image_path'] = null;
                    $updates['image_thumb_path'] = null;
                }

                if ($recipe->status === Recipe::STATUS_APPROVED) {
                    if (! $canApprove) {
                        $updates['needs_reapproval'] = true;
                    } else {
                        $updates['needs_reapproval'] = false;
                    }
                } elseif (isset($data['status']) && in_array($data['status'], [Recipe::STATUS_DRAFT, Recipe::STATUS_PENDING], true)) {
                    if ($data['status'] === Recipe::STATUS_PENDING && $canApprove) {
                        $updates['status'] = Recipe::STATUS_APPROVED;
                        $updates['approved_by'] = $actor->id();
                        $updates['approved_at'] = now();
                        $updates['rejection_reason'] = null;
                        $updates['needs_reapproval'] = false;
                    } else {
                        $updates['status'] = $data['status'];
                        if ($data['status'] === Recipe::STATUS_PENDING) {
                            $updates['rejection_reason'] = null;
                        }
                    }
                }

                if ($updates !== []) {
                    $recipe->update($updates);
                }

                if (array_key_exists('ingredients', $data)) {
                    $this->ingredients->sync($recipe, is_array($data['ingredients']) ? $data['ingredients'] : []);
                }

                if (array_key_exists('tag_ids', $data)) {
                    $recipe->tags()->sync(is_array($data['tag_ids']) ? $this->cleanIds($data['tag_ids']) : []);
                }
            });
        } catch (\Throwable $e) {
            if ($newImagePaths !== null) {
                $this->images->delete($newImagePaths['image_path'], $newImagePaths['image_thumb_path']);
            }
            throw $e;
        }

        if ($newImagePaths !== null || $removeImage) {
            $this->images->delete($oldImagePath, $oldThumbPath);
        }

        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();

        return $recipe->fresh(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']) ?? $recipe;
    }

    /**
     * Take a recipe offline (status = unpublished).
     *
     * @throws ActionNotAllowed<403>
     */
    public function unpublish(Actor $actor, Recipe $recipe): Recipe
    {
        $this->policy->authorizeOwnerOr($actor, $recipe, RecipePolicy::APPROVE);

        $recipe->update([
            'status' => Recipe::STATUS_UNPUBLISHED,
            'needs_reapproval' => false,
        ]);

        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();

        return $recipe->fresh(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']) ?? $recipe;
    }

    /**
     * Permanently delete a recipe and its stored images.
     *
     * @throws ActionNotAllowed<403>
     */
    public function delete(Actor $actor, Recipe $recipe): void
    {
        $this->policy->authorizeOwnerOr($actor, $recipe, RecipePolicy::DELETE);

        $imagePath = $recipe->image_path;
        $thumbPath = $recipe->image_thumb_path;

        $recipe->delete();

        $this->images->delete($imagePath, $thumbPath);
        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();
    }

    /**
     * List revision snapshots for a recipe, newest first.
     *
     * @return Collection<int, RecipeRevision>
     *
     * @throws ActionNotAllowed<403>
     */
    public function revisions(Actor $actor, Recipe $recipe): Collection
    {
        $this->policy->authorizeOwnerOr($actor, $recipe, RecipePolicy::REVIEW);

        return $recipe->revisions()->with('user')->orderByDesc('id')->get();
    }

    /**
     * Delete all stored revisions for a recipe, returning the deleted row count.
     *
     * @throws ActionNotAllowed<403>
     */
    public function clearRevisions(Actor $actor, Recipe $recipe): int
    {
        $this->policy->authorizeOwnerOr($actor, $recipe, RecipePolicy::EDIT);

        return (int) $recipe->revisions()->delete();
    }

    /**
     * @return array<string, mixed>
     */
    private function revisionSnapshot(Recipe $recipe): array
    {
        return [
            'name' => $recipe->name,
            'description' => $recipe->description,
            'servings' => $recipe->servings,
            'difficulty' => $recipe->difficulty,
            'recipe_city_id' => $recipe->recipe_city_id,
            'is_anonymous' => (bool) $recipe->is_anonymous,
            'steps' => RecipeNormalizer::steps($recipe->steps),
            'time_needed' => RecipeNormalizer::timeNeeded($recipe->time_needed),
            'tag_ids' => $recipe->tags->pluck('id')->map(fn ($id): int => (int) $id)->values()->all(),
            'ingredients' => $recipe->ingredients->map(fn ($ingredient): array => [
                'id' => (int) $ingredient->id,
                'name' => $ingredient->name,
                'amount' => $ingredient->pivot->amount,
                'unit' => $ingredient->pivot->unit,
                'descriptor' => $ingredient->pivot->ingredient_descriptor,
                'group' => $ingredient->pivot->group,
                'sort_order' => (int) $ingredient->pivot->sort_order,
            ])->values()->all(),
        ];
    }

    private function nullableTrim(mixed $value): ?string
    {
        if (! is_scalar($value)) {
            return null;
        }

        $trimmed = trim((string) $value);

        return $trimmed === '' ? null : $trimmed;
    }

    private function normalizeServings(mixed $value): ?string
    {
        $trimmed = $this->nullableTrim($value);

        return $trimmed !== null ? RecipeNormalizer::westernDigits($trimmed) : null;
    }

    /**
     * @param  array<int, mixed>  $ids
     * @return list<int>
     */
    private function cleanIds(array $ids): array
    {
        return array_values(array_unique(array_map('intval', array_filter($ids, 'is_numeric'))));
    }
}
