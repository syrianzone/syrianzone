<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Staff recipe moderation, taxonomy management (cities, tags, anonymous
 * authors), bulk actions, and runtime settings.
 */
final class RecipeAdminService
{
    public function __construct(
        private readonly RecipePolicy $policy,
        private readonly RecipeImageService $images,
        private readonly RecipeSettingsService $settings,
    ) {}

    /**
     * Filtered admin listing of recipes with counts and relationships.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Recipe>
     *
     * @throws ActionNotAllowed<403>
     */
    public function listRecipes(Actor $actor, array $filters = []): LengthAwarePaginator
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE);

        $query = Recipe::query()
            ->with(['city', 'tags', 'user', 'anonymousAuthor'])
            ->withCount(['revisions', 'reports']);

        $status = $filters['status'] ?? null;
        if ($status === 'needs_reapproval') {
            $query->needsReapproval();
        } elseif (is_string($status) && $status !== '' && $status !== 'all') {
            $query->where('status', $status);
        }

        if (isset($filters['city_id']) && is_numeric($filters['city_id'])) {
            $query->where('recipe_city_id', (int) $filters['city_id']);
        }

        if (isset($filters['tag_id']) && is_numeric($filters['tag_id'])) {
            $tagId = (int) $filters['tag_id'];
            $query->whereHas('tags', fn ($sub) => $sub->where('recipe_tags.id', $tagId));
        }

        $q = isset($filters['q']) ? trim((string) $filters['q']) : '';
        if ($q !== '') {
            $folded = ArabicSearch::fold($q);
            $foldedLike = '%'.addcslashes($folded, '%_\\').'%';
            $rawLike = '%'.addcslashes($q, '%_\\').'%';

            $query->where(function ($sub) use ($folded, $foldedLike, $rawLike): void {
                if ($folded !== '') {
                    $sub->where('name_fold', 'like', $foldedLike)
                        ->orWhere('description_fold', 'like', $foldedLike);
                }
                $sub->orWhere('slug', 'like', $rawLike);
            });
        }

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 20)));
        $page = max(1, (int) ($filters['page'] ?? 1));

        return $query
            ->latest()
            ->orderByDesc('id')
            ->paginate($perPage, ['*'], 'page', $page);
    }

    /**
     * Fetch a single recipe with all admin-relevant relations.
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function getRecipe(Actor $actor, int $recipeId): Recipe
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE);

        $recipe = Recipe::query()
            ->with(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients'])
            ->withCount(['revisions', 'reports'])
            ->find($recipeId);

        if ($recipe === null) {
            throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
        }

        return $recipe;
    }

    /**
     * Summary counts for the `/admin/recipes` moderation shell.
     *
     * @return array{
     *     pending: int,
     *     needs_reapproval: int,
     *     approved: int,
     *     rejected: int,
     *     draft: int,
     *     unpublished: int,
     *     pending_reports: int,
     *     pending_lists: int
     * }
     *
     * @throws ActionNotAllowed<403>
     */
    public function overviewCounts(Actor $actor): array
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE);

        return [
            'pending' => Recipe::query()->where('status', Recipe::STATUS_PENDING)->count(),
            'needs_reapproval' => Recipe::query()->needsReapproval()->count(),
            'approved' => Recipe::query()->where('status', Recipe::STATUS_APPROVED)->count(),
            'rejected' => Recipe::query()->where('status', Recipe::STATUS_REJECTED)->count(),
            'draft' => Recipe::query()->where('status', Recipe::STATUS_DRAFT)->count(),
            'unpublished' => Recipe::query()->where('status', Recipe::STATUS_UNPUBLISHED)->count(),
            'pending_reports' => RecipeReport::query()->where('status', RecipeReport::STATUS_PENDING)->count(),
            'pending_lists' => RecipeList::query()->where('status', RecipeList::STATUS_REVIEW)->count(),
        ];
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404|409>
     */
    public function approveById(Actor $actor, int $recipeId, ?string $expectedUpdatedAt = null): Recipe
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

        return $this->approve($actor, $this->findRecipeOrFail($recipeId), $expectedUpdatedAt);
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404|422>
     */
    public function rejectById(Actor $actor, int $recipeId, string $reason): Recipe
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

        return $this->reject($actor, $this->findRecipeOrFail($recipeId), $reason);
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function unpublishById(Actor $actor, int $recipeId): Recipe
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

        return $this->unpublish($actor, $this->findRecipeOrFail($recipeId));
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function deleteById(Actor $actor, int $recipeId): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $this->delete($actor, $this->findRecipeOrFail($recipeId));
    }

    /**
     * @throws RecipeActionException<404>
     */
    private function findRecipeOrFail(int $recipeId): Recipe
    {
        $recipe = Recipe::query()->find($recipeId);
        if ($recipe === null) {
            throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
        }

        return $recipe;
    }

    /**
     * Approve and publish a recipe. When `$expectedUpdatedAt` is supplied, the
     * approval is rejected with 409 Conflict if a newer edit landed since the
     * moderator opened the recipe.
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404|409>
     */
    public function approve(Actor $actor, Recipe $recipe, ?string $expectedUpdatedAt = null): Recipe
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

        $updated = DB::transaction(function () use ($actor, $recipe, $expectedUpdatedAt): Recipe {
            $locked = Recipe::query()->whereKey($recipe->id)->lockForUpdate()->first();
            if ($locked === null) {
                throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
            }

            if ($expectedUpdatedAt !== null) {
                $this->assertExpectedVersion($locked, $expectedUpdatedAt);
            }

            $locked->update([
                'status' => Recipe::STATUS_APPROVED,
                'needs_reapproval' => false,
                'rejection_reason' => null,
                'approved_by' => $actor->id(),
                'approved_at' => now(),
            ]);

            return $locked;
        });

        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();

        return $updated->fresh(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']) ?? $updated;
    }

    /**
     * Reject a recipe with a reason visible to the contributor.
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<422>
     */
    public function reject(Actor $actor, Recipe $recipe, string $reason): Recipe
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

        $trimmed = trim($reason);
        if ($trimmed === '') {
            throw RecipeActionException::invalidInput('يرجى كتابة سبب الرفض.');
        }

        $recipe->update([
            'status' => Recipe::STATUS_REJECTED,
            'needs_reapproval' => false,
            'rejection_reason' => $trimmed,
        ]);

        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();

        return $recipe->fresh(['city', 'tags', 'user', 'anonymousAuthor', 'ingredients']) ?? $recipe;
    }

    /**
     * Unpublish an approved recipe without deleting it.
     *
     * @throws ActionNotAllowed<403>
     */
    public function unpublish(Actor $actor, Recipe $recipe): Recipe
    {
        $this->policy->authorize($actor, RecipePolicy::APPROVE);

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
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $imagePath = $recipe->image_path;
        $thumbPath = $recipe->image_thumb_path;

        $recipe->delete();

        $this->images->delete($imagePath, $thumbPath);
        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();
    }

    /**
     * Apply a moderation or deletion action across multiple recipe IDs.
     *
     * @param  array<int, int|string>  $ids
     * @param  list<array{id: int|string, updated_at: string}>  $expectedVersions
     * @return array{affected: int, action: string}
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<409|422>
     */
    public function bulkAction(
        Actor $actor,
        array $ids,
        string $action,
        ?string $reason = null,
        array $expectedVersions = [],
    ): array {
        if ($action === 'delete') {
            $this->policy->authorize($actor, RecipePolicy::DELETE);
        } elseif (in_array($action, ['approve', 'reject', 'unpublish'], true)) {
            $this->policy->authorize($actor, RecipePolicy::APPROVE);
        } else {
            throw RecipeActionException::invalidInput('الإجراء الجماعي غير صالح.');
        }

        $cleanIds = array_values(array_unique(array_map('intval', array_filter($ids, 'is_numeric'))));
        $trimmedReason = trim((string) $reason);
        if ($action === 'reject' && $trimmedReason === '') {
            throw RecipeActionException::invalidInput('يرجى كتابة سبب الرفض.');
        }

        $versionMap = [];
        foreach ($expectedVersions as $entry) {
            if (isset($entry['id'], $entry['updated_at']) && is_numeric($entry['id']) && is_string($entry['updated_at'])) {
                $versionMap[(int) $entry['id']] = $entry['updated_at'];
            }
        }

        $imagesToDelete = [];

        $affected = DB::transaction(function () use ($actor, $cleanIds, $action, $trimmedReason, $versionMap, &$imagesToDelete): int {
            $recipes = Recipe::query()->whereIn('id', $cleanIds)->lockForUpdate()->get();

            if ($action === 'approve' && $versionMap !== []) {
                foreach ($recipes as $recipe) {
                    $expected = $versionMap[(int) $recipe->id] ?? null;
                    if ($expected !== null) {
                        $this->assertExpectedVersion($recipe, $expected);
                    }
                }
            }

            $count = 0;

            foreach ($recipes as $recipe) {
                match ($action) {
                    'approve' => $recipe->update([
                        'status' => Recipe::STATUS_APPROVED,
                        'needs_reapproval' => false,
                        'rejection_reason' => null,
                        'approved_by' => $actor->id(),
                        'approved_at' => now(),
                    ]),
                    'reject' => $recipe->update([
                        'status' => Recipe::STATUS_REJECTED,
                        'needs_reapproval' => false,
                        'rejection_reason' => $trimmedReason !== '' ? $trimmedReason : null,
                    ]),
                    'unpublish' => $recipe->update([
                        'status' => Recipe::STATUS_UNPUBLISHED,
                        'needs_reapproval' => false,
                    ]),
                    'delete' => (function () use ($recipe, &$imagesToDelete): void {
                        $imagesToDelete[] = [$recipe->image_path, $recipe->image_thumb_path];
                        $recipe->delete();
                    })(),
                };
                $count++;
            }

            return $count;
        });

        foreach ($imagesToDelete as [$imagePath, $thumbPath]) {
            $this->images->delete($imagePath, $thumbPath);
        }

        RecipeMarkdownService::forgetCache();
        RecipeOfTheDay::forgetForDay();

        return [
            'affected' => $affected,
            'action' => $action,
        ];
    }

    /**
     * @throws RecipeActionException<409>
     */
    private function assertExpectedVersion(Recipe $recipe, string $expectedUpdatedAt): void
    {
        try {
            $expected = CarbonImmutable::parse($expectedUpdatedAt)->utc()->getTimestamp();
        } catch (\Throwable) {
            throw RecipeActionException::conflict('طابع التحديث المرسل للموافقة غير صالح. يرجى إعادة تحميل الصفحة.');
        }

        $actual = $recipe->updated_at?->toImmutable()->utc()->getTimestamp();

        if ($actual === null || $actual !== $expected) {
            throw RecipeActionException::conflict(
                sprintf(
                    'تم تعديل الوصفة «%s» بعد فتحها للمراجعة. يرجى تحديث القائمة ومراجعة التعديل الأحدث قبل الموافقة.',
                    $recipe->name,
                ),
            );
        }
    }

    /**
     * @return Collection<int, RecipeCity>
     *
     * @throws ActionNotAllowed<403>
     */
    public function listCities(Actor $actor): Collection
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::EDIT);

        return RecipeCity::query()
            ->withCount('recipes')
            ->orderBy('name')
            ->get();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<409>
     */
    public function createCity(Actor $actor, array $data): RecipeCity
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        $name = trim((string) $data['name']);
        $slug = $this->resolveSlug($data['slug'] ?? null, $name);

        if (RecipeCity::query()->where('name', $name)->orWhere('slug', $slug)->exists()) {
            throw RecipeActionException::conflict('توجد مدينة بنفس الاسم أو المعرّف مسبقاً.');
        }

        try {
            $city = RecipeCity::create([
                'name' => $name,
                'slug' => $slug,
                'governorate_id' => $this->nullableTrim($data['governorate_id'] ?? null),
                'description' => $this->nullableTrim($data['description'] ?? null),
            ]);
        } catch (UniqueConstraintViolationException) {
            throw RecipeActionException::conflict('توجد مدينة بنفس الاسم أو المعرّف مسبقاً.');
        }

        return $city->loadCount('recipes');
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<409>
     */
    public function updateCity(Actor $actor, RecipeCity $city, array $data): RecipeCity
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        $name = array_key_exists('name', $data) ? trim((string) $data['name']) : $city->name;
        $slug = array_key_exists('slug', $data) && trim((string) $data['slug']) !== ''
            ? strtolower(trim((string) $data['slug']))
            : $city->slug;

        $conflict = RecipeCity::query()
            ->where('id', '!=', $city->id)
            ->where(fn ($q) => $q->where('name', $name)->orWhere('slug', $slug))
            ->exists();

        if ($conflict) {
            throw RecipeActionException::conflict('توجد مدينة بنفس الاسم أو المعرّف مسبقاً.');
        }

        $updates = [
            'name' => $name,
            'slug' => $slug,
        ];

        if (array_key_exists('governorate_id', $data)) {
            $updates['governorate_id'] = $this->nullableTrim($data['governorate_id']);
        }
        if (array_key_exists('description', $data)) {
            $updates['description'] = $this->nullableTrim($data['description']);
        }

        try {
            $city->update($updates);
        } catch (UniqueConstraintViolationException) {
            throw RecipeActionException::conflict('توجد مدينة بنفس الاسم أو المعرّف مسبقاً.');
        }

        return ($city->fresh() ?? $city)->loadCount('recipes');
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function deleteCity(Actor $actor, RecipeCity $city): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $city->delete();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404|409>
     */
    public function saveCityById(Actor $actor, ?int $cityId, array $data): RecipeCity
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        if ($cityId === null) {
            return $this->createCity($actor, $data);
        }

        $city = RecipeCity::query()->find($cityId);
        if ($city === null) {
            throw RecipeActionException::notFound('المدينة المطلوبة غير موجودة.');
        }

        return $this->updateCity($actor, $city, $data);
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function deleteCityById(Actor $actor, int $cityId): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $city = RecipeCity::query()->find($cityId);
        if ($city === null) {
            throw RecipeActionException::notFound('المدينة المطلوبة غير موجودة.');
        }

        $this->deleteCity($actor, $city);
    }

    /**
     * @return Collection<int, RecipeTag>
     *
     * @throws ActionNotAllowed<403>
     */
    public function listTags(Actor $actor): Collection
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::EDIT);

        return RecipeTag::query()
            ->withCount('recipes')
            ->orderBy('name')
            ->get();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<409>
     */
    public function createTag(Actor $actor, array $data): RecipeTag
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        $name = trim((string) $data['name']);
        $slug = $this->resolveSlug($data['slug'] ?? null, $name);

        if (RecipeTag::query()->where('name', $name)->orWhere('slug', $slug)->exists()) {
            throw RecipeActionException::conflict('يوجد وسم بنفس الاسم أو المعرّف مسبقاً.');
        }

        try {
            $tag = RecipeTag::create([
                'name' => $name,
                'slug' => $slug,
            ]);
        } catch (UniqueConstraintViolationException) {
            throw RecipeActionException::conflict('يوجد وسم بنفس الاسم أو المعرّف مسبقاً.');
        }

        return $tag->loadCount('recipes');
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<409>
     */
    public function updateTag(Actor $actor, RecipeTag $tag, array $data): RecipeTag
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        $name = array_key_exists('name', $data) ? trim((string) $data['name']) : $tag->name;
        $slug = array_key_exists('slug', $data) && trim((string) $data['slug']) !== ''
            ? strtolower(trim((string) $data['slug']))
            : $tag->slug;

        $conflict = RecipeTag::query()
            ->where('id', '!=', $tag->id)
            ->where(fn ($q) => $q->where('name', $name)->orWhere('slug', $slug))
            ->exists();

        if ($conflict) {
            throw RecipeActionException::conflict('يوجد وسم بنفس الاسم أو المعرّف مسبقاً.');
        }

        try {
            $tag->update([
                'name' => $name,
                'slug' => $slug,
            ]);
        } catch (UniqueConstraintViolationException) {
            throw RecipeActionException::conflict('يوجد وسم بنفس الاسم أو المعرّف مسبقاً.');
        }

        return ($tag->fresh() ?? $tag)->loadCount('recipes');
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function deleteTag(Actor $actor, RecipeTag $tag): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $tag->delete();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404|409>
     */
    public function saveTagById(Actor $actor, ?int $tagId, array $data): RecipeTag
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        if ($tagId === null) {
            return $this->createTag($actor, $data);
        }

        $tag = RecipeTag::query()->find($tagId);
        if ($tag === null) {
            throw RecipeActionException::notFound('الوسم المطلوب غير موجود.');
        }

        return $this->updateTag($actor, $tag, $data);
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function deleteTagById(Actor $actor, int $tagId): void
    {
        $this->policy->authorize($actor, RecipePolicy::DELETE);

        $tag = RecipeTag::query()->find($tagId);
        if ($tag === null) {
            throw RecipeActionException::notFound('الوسم المطلوب غير موجود.');
        }

        $this->deleteTag($actor, $tag);
    }

    /**
     * @return Collection<int, RecipeAnonymousAuthor>
     *
     * @throws ActionNotAllowed<403>
     */
    public function listAnonymousAuthors(Actor $actor): Collection
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::EDIT);

        return RecipeAnonymousAuthor::query()
            ->withCount('recipes')
            ->orderBy('name')
            ->get();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     */
    public function createAnonymousAuthor(Actor $actor, array $data): RecipeAnonymousAuthor
    {
        $this->policy->authorize($actor, RecipePolicy::EDIT);

        $author = RecipeAnonymousAuthor::create([
            'name' => trim((string) $data['name']),
            'bio' => $this->nullableTrim($data['bio'] ?? null),
        ]);

        return $author->loadCount('recipes');
    }

    /**
     * @return array{default_city_id: int|null, gemini_model: string, randomizer_tag_ids: list<int>}
     *
     * @throws ActionNotAllowed<403>
     */
    public function getSettings(Actor $actor): array
    {
        $this->policy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::EDIT);

        return $this->settings->get();
    }

    /**
     * @param  array{default_city_id?: int|null, gemini_model?: string|null, randomizer_tag_ids?: list<int>}  $data
     * @return array{default_city_id: int|null, gemini_model: string, randomizer_tag_ids: list<int>}
     *
     * @throws ActionNotAllowed<403>
     */
    public function updateSettings(Actor $actor, array $data): array
    {
        if (! $actor->can(RecipePolicy::EDIT) && ! $actor->can(RecipePolicy::AI)) {
            $this->policy->authorize($actor, RecipePolicy::EDIT);
        }

        return $this->settings->update($data, $actor->id());
    }

    private function resolveSlug(mixed $rawSlug, string $fallbackName): string
    {
        $slug = is_string($rawSlug) ? strtolower(trim($rawSlug)) : '';
        if ($slug !== '') {
            return $slug;
        }

        $generated = Str::slug($fallbackName);

        return $generated !== '' ? $generated : Str::lower(Str::random(8));
    }

    private function nullableTrim(mixed $value): ?string
    {
        if (! is_scalar($value)) {
            return null;
        }

        $trimmed = trim((string) $value);

        return $trimmed === '' ? null : $trimmed;
    }
}
