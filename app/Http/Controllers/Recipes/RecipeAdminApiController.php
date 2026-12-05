<?php

namespace App\Http\Controllers\Recipes;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Services\Recipes\MealPlanPresetService;
use App\Services\Recipes\MealPlanRules;
use App\Services\Recipes\RecipeAdminService;
use App\Services\Recipes\RecipeListRules;
use App\Services\Recipes\RecipeListService;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeReportService;
use App\Services\Recipes\RecipeRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Staff JSON API controller for recipe moderation, reports, lists, taxonomy,
 * meal-plan presets, and module settings (/api/v1/admin/recipes/*).
 */
class RecipeAdminApiController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly RecipeAdminService $admin,
        private readonly RecipeReportService $reports,
        private readonly RecipeListService $lists,
        private readonly MealPlanPresetService $presets,
        private readonly RecipePresenter $presenter,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminIndex(), RecipeRules::messages());

        $page = $this->admin->listRecipes(Actor::fromRequest($request), $validated)
            ->through(fn (Recipe $recipe): array => array_merge($this->presenter->summary($recipe), [
                'revisions_count' => (int) ($recipe->revisions_count ?? 0),
                'reports_count' => (int) ($recipe->reports_count ?? 0),
            ]));

        return Envelope::paginated($page);
    }

    public function show(Request $request, int $recipe): JsonResponse
    {
        $found = $this->admin->getRecipe(Actor::fromRequest($request), $recipe);

        return Envelope::make(array_merge($this->presenter->detail($found), [
            'revisions_count' => (int) ($found->revisions_count ?? 0),
            'reports_count' => (int) ($found->reports_count ?? 0),
        ]));
    }

    public function approve(Request $request, int $recipe): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminApprove(), RecipeRules::messages());
        $updated = $this->admin->approveById(
            Actor::fromRequest($request),
            $recipe,
            isset($validated['expected_updated_at']) ? (string) $validated['expected_updated_at'] : null,
        );

        return $this->done('تمت الموافقة على الوصفة ونشرها.', $this->presenter->detail($updated));
    }

    public function reject(Request $request, int $recipe): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminReject(), RecipeRules::messages());
        $updated = $this->admin->rejectById(Actor::fromRequest($request), $recipe, (string) $validated['reason']);

        return $this->done('تم رفض الوصفة.', $this->presenter->detail($updated));
    }

    public function unpublish(Request $request, int $recipe): JsonResponse
    {
        $updated = $this->admin->unpublishById(Actor::fromRequest($request), $recipe);

        return $this->done('تم إلغاء نشر الوصفة.', $this->presenter->detail($updated));
    }

    public function destroy(Request $request, Recipe $recipe): JsonResponse
    {
        $this->admin->delete(Actor::fromRequest($request), $recipe);

        return $this->done('تم حذف الوصفة نهائياً.');
    }

    public function bulk(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminBulk(), RecipeRules::messages());
        $result = $this->admin->bulkAction(
            Actor::fromRequest($request),
            $validated['ids'],
            (string) $validated['action'],
            $validated['reason'] ?? null,
            $validated['expected_versions'] ?? [],
        );

        return $this->done('تم تنفيذ الإجراء الجماعي بنجاح.', $result);
    }

    public function reportsIndex(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminReportIndex(), RecipeRules::messages());

        $page = $this->reports->adminList(Actor::fromRequest($request), $validated)
            ->through(fn (RecipeReport $report): array => $this->presenter->report($report, includeAdminNote: true));

        return Envelope::paginated($page);
    }

    public function reportsUpdate(Request $request, RecipeReport $report): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminUpdateReport(), RecipeRules::messages());
        $updated = $this->reports->adminUpdate(Actor::fromRequest($request), $report, $validated);

        return $this->done(
            'تم تحديث حالة البلاغ بنجاح.',
            $this->presenter->report($updated, includeAdminNote: true),
        );
    }

    public function reportsDestroy(Request $request, RecipeReport $report): JsonResponse
    {
        $this->reports->adminDelete(Actor::fromRequest($request), $report);

        return $this->done('تم حذف البلاغ بنجاح.');
    }

    public function reportsBulk(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminBulkReport(), RecipeRules::messages());
        $result = $this->reports->adminBulk(
            Actor::fromRequest($request),
            $validated['ids'],
            (string) $validated['action'],
        );

        return $this->done('تم تنفيذ الإجراء الجماعي على البلاغات بنجاح.', $result);
    }

    public function listsIndex(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeListRules::adminIndex(), RecipeRules::messages());

        $page = $this->lists->adminList(Actor::fromRequest($request), $validated)
            ->through(fn (RecipeList $list): array => $this->presenter->recipeList($list));

        return Envelope::paginated($page);
    }

    public function listsApprove(Request $request, RecipeList $recipeList): JsonResponse
    {
        $updated = $this->lists->adminApprove(Actor::fromRequest($request), $recipeList);

        return $this->done('تمت الموافقة على القائمة ونشرها.', $this->presenter->recipeList($updated));
    }

    public function listsReject(Request $request, RecipeList $recipeList): JsonResponse
    {
        $updated = $this->lists->adminReject(Actor::fromRequest($request), $recipeList);

        return $this->done('تم رفض القائمة.', $this->presenter->recipeList($updated));
    }

    public function listsBulk(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeListRules::adminBulk(), RecipeRules::messages());
        $affected = $this->lists->adminBulk(
            Actor::fromRequest($request),
            $validated['ids'],
            (string) $validated['action'],
        );

        return $this->done('تم تنفيذ الإجراء الجماعي على القوائم بنجاح.', [
            'affected' => $affected,
            'action' => (string) $validated['action'],
        ]);
    }

    public function citiesIndex(Request $request): JsonResponse
    {
        $items = $this->admin->listCities(Actor::fromRequest($request))
            ->map(fn (RecipeCity $city): array => $this->presenter->city($city))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function citiesStore(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::storeCity(), RecipeRules::messages());
        $city = $this->admin->createCity(Actor::fromRequest($request), $validated);

        return $this->done('تمت إضافة المدينة بنجاح.', $this->presenter->city($city), 201);
    }

    public function citiesUpdate(Request $request, RecipeCity $city): JsonResponse
    {
        $validated = $request->validate(RecipeRules::updateCity(), RecipeRules::messages());
        $updated = $this->admin->updateCity(Actor::fromRequest($request), $city, $validated);

        return $this->done('تم تحديث المدينة بنجاح.', $this->presenter->city($updated));
    }

    public function citiesDestroy(Request $request, RecipeCity $city): JsonResponse
    {
        $this->admin->deleteCity(Actor::fromRequest($request), $city);

        return $this->done('تم حذف المدينة بنجاح.');
    }

    public function tagsIndex(Request $request): JsonResponse
    {
        $items = $this->admin->listTags(Actor::fromRequest($request))
            ->map(fn (RecipeTag $tag): array => $this->presenter->tag($tag))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function tagsStore(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::storeTag(), RecipeRules::messages());
        $tag = $this->admin->createTag(Actor::fromRequest($request), $validated);

        return $this->done('تمت إضافة الوسم بنجاح.', $this->presenter->tag($tag), 201);
    }

    public function tagsUpdate(Request $request, RecipeTag $tag): JsonResponse
    {
        $validated = $request->validate(RecipeRules::updateTag(), RecipeRules::messages());
        $updated = $this->admin->updateTag(Actor::fromRequest($request), $tag, $validated);

        return $this->done('تم تحديث الوسم بنجاح.', $this->presenter->tag($updated));
    }

    public function tagsDestroy(Request $request, RecipeTag $tag): JsonResponse
    {
        $this->admin->deleteTag(Actor::fromRequest($request), $tag);

        return $this->done('تم حذف الوسم بنجاح.');
    }

    public function anonymousAuthorsIndex(Request $request): JsonResponse
    {
        $items = $this->admin->listAnonymousAuthors(Actor::fromRequest($request))
            ->map(fn (RecipeAnonymousAuthor $author): array => $this->presenter->anonymousAuthor($author))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function anonymousAuthorsStore(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::storeAnonymousAuthor(), RecipeRules::messages());
        $author = $this->admin->createAnonymousAuthor(Actor::fromRequest($request), $validated);

        return $this->done('تمت إضافة المؤلف المجهول بنجاح.', $this->presenter->anonymousAuthor($author), 201);
    }

    public function presetsIndex(Request $request): JsonResponse
    {
        $items = $this->presets->adminList(Actor::fromRequest($request))
            ->map(fn (MealPlanPreset $preset): array => $this->presenter->mealPlanPreset($preset))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function presetsStore(Request $request): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::storePreset(), RecipeRules::messages());
        $preset = $this->presets->create(Actor::fromRequest($request), $validated);

        return $this->done('تم إنشاء قالب خطة الوجبات بنجاح.', $this->presenter->mealPlanPreset($preset), 201);
    }

    public function presetsUpdate(Request $request, MealPlanPreset $preset): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::updatePreset(), RecipeRules::messages());
        $updated = $this->presets->update(Actor::fromRequest($request), $preset, $validated);

        return $this->done('تم تحديث قالب خطة الوجبات بنجاح.', $this->presenter->mealPlanPreset($updated));
    }

    public function presetsDestroy(Request $request, MealPlanPreset $preset): JsonResponse
    {
        $this->presets->delete(Actor::fromRequest($request), $preset);

        return $this->done('تم حذف قالب خطة الوجبات بنجاح.');
    }

    public function settingsShow(Request $request): JsonResponse
    {
        return Envelope::make($this->admin->getSettings(Actor::fromRequest($request)));
    }

    public function settingsUpdate(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::adminSettings(), RecipeRules::messages());
        $updated = $this->admin->updateSettings(Actor::fromRequest($request), $validated);

        return $this->done('تم تحديث الإعدادات بنجاح.', $updated);
    }
}
