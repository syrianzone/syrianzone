<?php

namespace App\Http\Controllers\Recipes;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\Recipe;
use App\Models\RecipeList;
use App\Services\Recipes\RecipeListRules;
use App\Services\Recipes\RecipeListService;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public and contributor JSON API controller for personal and public recipe
 * lists (/api/v1/recipe-lists/* and /api/v1/me/recipe-lists).
 */
class RecipeListApiController extends Controller
{
    public function __construct(
        private readonly RecipeListService $lists,
        private readonly RecipePresenter $presenter,
    ) {}

    public function publicIndex(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeListRules::publicIndex(), RecipeRules::messages());
        $perPage = (int) ($validated['per_page'] ?? 12);

        $page = $this->lists->publicLists($validated, $perPage)
            ->through(fn (RecipeList $list): array => $this->presenter->recipeList($list));

        return Envelope::paginated($page);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $actor = $request->user() ? Actor::fromRequest($request) : null;
        $list = $this->lists->findVisible($id, $actor);

        $recipes = $list->recipes
            ->map(fn (Recipe $recipe): array => $this->presenter->summary($recipe))
            ->values()
            ->all();

        return Envelope::make($this->presenter->recipeList($list), included: [
            'recipes' => $recipes,
        ]);
    }

    public function mine(Request $request): JsonResponse
    {
        $lists = $this->lists->userLists(Actor::fromRequest($request))
            ->map(function (RecipeList $list): array {
                $item = $this->presenter->recipeList($list);
                $item['recipe_ids'] = $list->recipes->pluck('id')
                    ->map(fn ($id): int => (int) $id)
                    ->values()
                    ->all();

                return $item;
            })
            ->values()
            ->all();

        return Envelope::make($lists);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeListRules::store(), RecipeRules::messages());
        $list = $this->lists->create(Actor::fromRequest($request), $validated);

        return Envelope::make($this->presenter->recipeList($list), 201, meta: [
            'message' => 'تم إنشاء قائمة الوصفات بنجاح.',
        ]);
    }

    public function update(Request $request, RecipeList $recipeList): JsonResponse
    {
        $validated = $request->validate(RecipeListRules::update(), RecipeRules::messages());
        $list = $this->lists->update(Actor::fromRequest($request), $recipeList, $validated);

        return Envelope::make($this->presenter->recipeList($list), meta: [
            'message' => 'تم تحديث قائمة الوصفات بنجاح.',
        ]);
    }

    public function destroy(Request $request, RecipeList $recipeList): JsonResponse
    {
        $this->lists->delete(Actor::fromRequest($request), $recipeList);

        return Envelope::make(null, meta: [
            'message' => 'تم حذف قائمة الوصفات بنجاح.',
        ]);
    }

    public function toggleRecipe(Request $request, RecipeList $recipeList): JsonResponse
    {
        $validated = $request->validate(RecipeListRules::toggleRecipe(), RecipeRules::messages());
        $result = $this->lists->toggleRecipe(
            Actor::fromRequest($request),
            $recipeList,
            (int) $validated['recipe_id'],
        );

        return Envelope::make([
            'attached' => $result['attached'],
            'list' => $this->presenter->recipeList($result['list']),
        ], meta: [
            'message' => $result['attached'] ? 'تمت إضافة الوصفة إلى القائمة.' : 'تمت إزالة الوصفة من القائمة.',
        ]);
    }

    public function requestPublish(Request $request, RecipeList $recipeList): JsonResponse
    {
        $list = $this->lists->requestPublish(Actor::fromRequest($request), $recipeList);

        return Envelope::make($this->presenter->recipeList($list), meta: [
            'message' => 'تم إرسال القائمة للمراجعة قبل النشر.',
        ]);
    }

    public function unpublish(Request $request, RecipeList $recipeList): JsonResponse
    {
        $list = $this->lists->unpublish(Actor::fromRequest($request), $recipeList);

        return Envelope::make($this->presenter->recipeList($list), meta: [
            'message' => 'تم إلغاء نشر القائمة بنجاح.',
        ]);
    }
}
