<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\RecipeListItem;
use App\Models\User;
use App\Support\Auth\Actor;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Transport-free domain operations for personal and public recipe lists.
 */
final class RecipeListService
{
    public function __construct(
        private readonly RecipeListPolicy $listPolicy,
        private readonly RecipePolicy $recipePolicy,
    ) {}

    public function ensureDefaultFavorites(User $user): RecipeList
    {
        $existing = RecipeList::query()
            ->where('user_id', $user->id)
            ->where('is_default', true)
            ->first();

        if ($existing !== null) {
            return $existing;
        }

        return RecipeList::create([
            'user_id' => $user->id,
            'name' => 'المفضلة',
            'slug' => 'favorites',
            'is_default' => true,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);
    }

    /**
     * @return Collection<int, RecipeList>
     *
     * @throws ActionNotAllowed<403>
     */
    public function userLists(Actor $actor): Collection
    {
        $this->recipePolicy->authorizeContributor($actor);

        if ($actor->user === null) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }

        $this->ensureDefaultFavorites($actor->user);

        return RecipeList::query()
            ->where('user_id', $actor->user->id)
            ->withCount([
                'recipes' => fn (Builder $query) => $this->recipePolicy->constrainViewableRecipes($query, $actor),
            ])
            ->with([
                'recipes' => function ($query) use ($actor): void {
                    $this->recipePolicy->constrainViewableRecipes($query, $actor);
                    $query->select('recipes.id');
                },
            ])
            ->orderByDesc('is_default')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * @param  array{q?: string|null}  $filters
     * @return LengthAwarePaginator<int, RecipeList>
     */
    public function publicLists(array $filters = [], int $perPage = 12): LengthAwarePaginator
    {
        $query = RecipeList::query()
            ->publicVisible()
            ->with('user')
            ->withCount(['recipes' => fn (Builder $sub) => $sub->where('status', Recipe::STATUS_APPROVED)])
            ->orderByDesc('updated_at')
            ->orderByDesc('id');

        $q = trim((string) ($filters['q'] ?? ''));
        if ($q !== '') {
            $like = '%'.addcslashes($q, '%_\\').'%';
            $query->where(function (Builder $sub) use ($like): void {
                $sub->where('name', 'like', $like)
                    ->orWhere('description', 'like', $like);
            });
        }

        return $query->paginate(max(1, min(48, $perPage)));
    }

    /**
     * @throws RecipeActionException
     */
    public function findVisible(int $id, ?Actor $actor = null): RecipeList
    {
        $list = RecipeList::query()->find($id);

        if ($list === null || ! $this->listPolicy->canView($actor, $list)) {
            throw RecipeActionException::notFound('قائمة الوصفات غير موجودة.');
        }

        $list->load([
            'user',
            'recipes' => function ($query) use ($actor): void {
                $this->recipePolicy->constrainViewableRecipes($query, $actor);
                $query->with(['city', 'tags', 'user', 'anonymousAuthor']);
            },
        ]);

        $list->setAttribute('recipes_count', $list->recipes->count());

        return $list;
    }

    /**
     * @param  array{name: string, description?: string|null}  $data
     *
     * @throws ActionNotAllowed<403>
     */
    public function create(Actor $actor, array $data): RecipeList
    {
        $this->recipePolicy->authorizeContributor($actor);

        if ($actor->user === null) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }

        $name = trim((string) $data['name']);
        $baseSlug = Str::slug($name);
        $slug = ($baseSlug !== '' ? $baseSlug : 'list').'-'.Str::random(6);

        $list = RecipeList::create([
            'user_id' => $actor->user->id,
            'name' => $name,
            'slug' => $slug,
            'description' => $this->nullableTrim($data['description'] ?? null),
            'is_default' => false,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);

        return ($list->fresh(['user']) ?? $list)->loadCount('recipes');
    }

    /**
     * @param  array{name?: string, description?: string|null}  $data
     *
     * @throws ActionNotAllowed<403>
     */
    public function update(Actor $actor, RecipeList $list, array $data): RecipeList
    {
        $this->listPolicy->authorizeOwnerOr($actor, $list, RecipePolicy::EDIT);

        $updates = [];
        if (array_key_exists('name', $data)) {
            $updates['name'] = trim((string) $data['name']);
        }
        if (array_key_exists('description', $data)) {
            $updates['description'] = $this->nullableTrim($data['description']);
        }

        if ($updates !== []) {
            $list->update($updates);
        }

        return ($list->fresh(['user']) ?? $list)->loadCount('recipes');
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function delete(Actor $actor, RecipeList $list): void
    {
        $this->listPolicy->authorizeOwnerOr($actor, $list, RecipePolicy::DELETE);

        if ($list->is_default) {
            throw RecipeActionException::invalidState('لا يمكن حذف قائمة المفضلة الافتراضية.');
        }

        $list->delete();
    }

    /**
     * @return array{attached: bool, list: RecipeList}
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function toggleRecipe(Actor $actor, RecipeList $list, int $recipeId): array
    {
        $this->listPolicy->authorizeOwner($actor, $list);

        $recipe = Recipe::query()->find($recipeId);
        if ($recipe === null) {
            throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
        }

        $exists = $list->recipes()->where('recipes.id', $recipe->id)->exists();

        if (! $exists && ! $this->recipePolicy->canView($actor, $recipe)) {
            throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
        }

        if ($exists) {
            $list->recipes()->detach($recipe->id);
            $attached = false;
        } else {
            $nextOrder = ((int) RecipeListItem::query()
                ->where('recipe_list_id', $list->id)
                ->max('sort_order')) + 1;
            $list->recipes()->attach($recipe->id, ['sort_order' => $nextOrder]);
            $attached = true;
        }

        $list->touch();

        $fresh = ($list->fresh() ?? $list)->loadCount('recipes');

        return [
            'attached' => $attached,
            'list' => $fresh,
        ];
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function requestPublish(Actor $actor, RecipeList $list): RecipeList
    {
        $this->listPolicy->authorizeOwner($actor, $list);

        if ($list->is_default) {
            throw RecipeActionException::invalidState('لا يمكن نشر قائمة المفضلة الافتراضية.');
        }

        $list->update([
            'status' => RecipeList::STATUS_REVIEW,
            'is_public' => false,
        ]);

        return ($list->fresh(['user']) ?? $list)->loadCount('recipes');
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function unpublish(Actor $actor, RecipeList $list): RecipeList
    {
        $this->listPolicy->authorizeOwnerOr($actor, $list, RecipePolicy::APPROVE);

        $list->update([
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);

        return ($list->fresh(['user']) ?? $list)->loadCount('recipes');
    }

    /**
     * @param  array{status?: string|null, q?: string|null, per_page?: int|string|null}  $filters
     * @return LengthAwarePaginator<int, RecipeList>
     *
     * @throws ActionNotAllowed<403>
     */
    public function adminList(Actor $actor, array $filters = []): LengthAwarePaginator
    {
        $this->recipePolicy->authorizeAny($actor, RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE);

        $query = RecipeList::query()
            ->with('user')
            ->withCount('recipes')
            ->orderByDesc('updated_at')
            ->orderByDesc('id');

        $status = (string) ($filters['status'] ?? '');
        if ($status !== '' && $status !== 'all') {
            $query->where('status', $status);
        }

        $q = trim((string) ($filters['q'] ?? ''));
        if ($q !== '') {
            $like = '%'.addcslashes($q, '%_\\').'%';
            $query->where(function (Builder $sub) use ($like): void {
                $sub->where('name', 'like', $like)
                    ->orWhere('description', 'like', $like);
            });
        }

        $perPage = max(1, min(50, isset($filters['per_page']) ? (int) $filters['per_page'] : 20));
        $page = max(1, isset($filters['page']) ? (int) $filters['page'] : 1);

        return $query->paginate($perPage, ['*'], 'page', $page);
    }

    /**
     * Fetch a single list for staff review or moderation.
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<404>
     */
    public function findForAdmin(Actor $actor, int $listId): RecipeList
    {
        if (! $actor->can(RecipePolicy::REVIEW) && ! $actor->can(RecipePolicy::APPROVE)) {
            $this->recipePolicy->authorize($actor, RecipePolicy::REVIEW);
        }

        $list = RecipeList::query()->with('user')->withCount('recipes')->find($listId);
        if ($list === null) {
            throw RecipeActionException::notFound('قائمة الوصفات غير موجودة.');
        }

        return $list;
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function adminApprove(Actor $actor, RecipeList $list): RecipeList
    {
        $this->recipePolicy->authorize($actor, RecipePolicy::APPROVE);

        if ($list->is_default) {
            throw RecipeActionException::invalidState('لا يمكن نشر قائمة المفضلة الافتراضية.');
        }

        $list->update([
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);

        return ($list->fresh(['user']) ?? $list)->loadCount('recipes');
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function adminReject(Actor $actor, RecipeList $list): RecipeList
    {
        $this->recipePolicy->authorize($actor, RecipePolicy::APPROVE);

        $list->update([
            'is_public' => false,
            'status' => RecipeList::STATUS_REJECTED,
        ]);

        return ($list->fresh(['user']) ?? $list)->loadCount('recipes');
    }

    /**
     * @param  list<int|string>  $ids
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function adminBulk(Actor $actor, array $ids, string $action): int
    {
        match ($action) {
            'approve', 'reject' => $this->recipePolicy->authorize($actor, RecipePolicy::APPROVE),
            'delete' => $this->recipePolicy->authorize($actor, RecipePolicy::DELETE),
            default => throw RecipeActionException::invalidInput('الإجراء المطلوب غير صالح.'),
        };

        $cleanIds = array_values(array_unique(array_map('intval', $ids)));
        if ($cleanIds === []) {
            return 0;
        }

        return DB::transaction(function () use ($cleanIds, $action): int {
            $lists = RecipeList::query()->whereIn('id', $cleanIds)->get();
            $affected = 0;

            foreach ($lists as $list) {
                if ($action === 'approve') {
                    if ($list->is_default) {
                        continue;
                    }
                    $list->update([
                        'is_public' => true,
                        'status' => RecipeList::STATUS_APPROVED,
                    ]);
                    $affected++;
                } elseif ($action === 'reject') {
                    $list->update([
                        'is_public' => false,
                        'status' => RecipeList::STATUS_REJECTED,
                    ]);
                    $affected++;
                } else {
                    if ($list->is_default) {
                        continue;
                    }
                    $list->delete();
                    $affected++;
                }
            }

            return $affected;
        });
    }

    private function nullableTrim(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
