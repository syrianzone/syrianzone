<?php

namespace App\Http\Controllers\Recipes;

use App\Exceptions\Recipes\RecipeActionException;
use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Services\Recipes\MealPlanPresetService;
use App\Services\Recipes\MealPlanRules;
use App\Services\Recipes\MealPlanService;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public and authenticated JSON API controller for meal plans, presets, and
 * entries (/api/v1/meal-plans/* and /api/v1/me/meal-plans).
 */
class MealPlanApiController extends Controller
{
    public function __construct(
        private readonly MealPlanService $mealPlans,
        private readonly MealPlanPresetService $presets,
        private readonly RecipePresenter $presenter,
    ) {}

    public function presets(): JsonResponse
    {
        $items = $this->presets->active()
            ->map(fn (MealPlanPreset $preset): array => $this->presenter->mealPlanPreset($preset))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function publicIndex(Request $request): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::publicIndex(), RecipeRules::messages());
        $perPage = (int) ($validated['per_page'] ?? 12);

        $page = $this->mealPlans->publicPlans($validated, $perPage)
            ->through(fn (MealPlan $plan): array => $this->presenter->mealPlan($plan));

        return Envelope::paginated($page);
    }

    /**
     * @throws RecipeActionException<404>
     */
    public function shared(string $token): JsonResponse
    {
        $plan = $this->mealPlans->findSharedByToken($token);
        if ($plan === null) {
            throw RecipeActionException::notFound('خطة الوجبات غير موجودة.');
        }

        return Envelope::make($this->presenter->mealPlan($plan), included: [
            'entries' => $plan->entries
                ->map(fn (MealPlanEntry $entry): array => $this->presenter->mealPlanEntry($entry))
                ->values()
                ->all(),
            'preset' => $plan->preset ? $this->presenter->mealPlanPreset($plan->preset) : null,
        ]);
    }

    public function mine(Request $request): JsonResponse
    {
        $items = $this->mealPlans->userPlans(Actor::fromRequest($request))
            ->map(fn (MealPlan $plan): array => $this->presenter->mealPlan($plan))
            ->values()
            ->all();

        return Envelope::make($items);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::store(), RecipeRules::messages());
        $plan = $this->mealPlans->create(Actor::fromRequest($request), $validated);

        return Envelope::make($this->presenter->mealPlan($plan), 201, meta: [
            'message' => 'تم إنشاء خطة الوجبات بنجاح.',
        ]);
    }

    public function show(Request $request, MealPlan $mealPlan): JsonResponse
    {
        $plan = $this->mealPlans->showForOwner(Actor::fromRequest($request), $mealPlan);

        return Envelope::make($this->presenter->mealPlan($plan), included: [
            'entries' => $plan->entries
                ->map(fn (MealPlanEntry $entry): array => $this->presenter->mealPlanEntry($entry))
                ->values()
                ->all(),
            'preset' => $plan->preset ? $this->presenter->mealPlanPreset($plan->preset) : null,
        ]);
    }

    public function update(Request $request, MealPlan $mealPlan): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::update(), RecipeRules::messages());
        $plan = $this->mealPlans->update(Actor::fromRequest($request), $mealPlan, $validated);

        return Envelope::make($this->presenter->mealPlan($plan), meta: [
            'message' => 'تم تحديث خطة الوجبات بنجاح.',
        ]);
    }

    public function destroy(Request $request, MealPlan $mealPlan): JsonResponse
    {
        $this->mealPlans->delete(Actor::fromRequest($request), $mealPlan);

        return Envelope::make(null, meta: [
            'message' => 'تم حذف خطة الوجبات بنجاح.',
        ]);
    }

    public function togglePublic(Request $request, MealPlan $mealPlan): JsonResponse
    {
        $plan = $this->mealPlans->togglePublic(Actor::fromRequest($request), $mealPlan);

        return Envelope::make($this->presenter->mealPlan($plan), meta: [
            'message' => $plan->is_public ? 'أصبحت الخطة عامة ويمكن مشاركتها.' : 'أصبحت الخطة خاصة.',
        ]);
    }

    public function storeEntry(Request $request, MealPlan $mealPlan): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::storeEntry(), RecipeRules::messages());
        $entry = $this->mealPlans->addEntry(Actor::fromRequest($request), $mealPlan, $validated);

        return Envelope::make($this->presenter->mealPlanEntry($entry), 201, meta: [
            'message' => 'تمت إضافة الوجبة إلى الخطة.',
        ]);
    }

    public function updateEntry(Request $request, MealPlan $mealPlan, MealPlanEntry $entry): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::updateEntry(), RecipeRules::messages());
        $updated = $this->mealPlans->updateEntry(Actor::fromRequest($request), $mealPlan, $entry, $validated);

        return Envelope::make($this->presenter->mealPlanEntry($updated), meta: [
            'message' => 'تم تحديث الوجبة بنجاح.',
        ]);
    }

    public function toggleEntry(Request $request, MealPlan $mealPlan, MealPlanEntry $entry): JsonResponse
    {
        $updated = $this->mealPlans->toggleEntryDone(Actor::fromRequest($request), $mealPlan, $entry);

        return Envelope::make($this->presenter->mealPlanEntry($updated));
    }

    public function destroyEntry(Request $request, MealPlan $mealPlan, MealPlanEntry $entry): JsonResponse
    {
        $this->mealPlans->removeEntry(Actor::fromRequest($request), $mealPlan, $entry);

        return Envelope::make(null, meta: [
            'message' => 'تمت إزالة الوجبة من الخطة.',
        ]);
    }

    public function randomFill(Request $request, MealPlan $mealPlan): JsonResponse
    {
        $validated = $request->validate(MealPlanRules::randomFill(), RecipeRules::messages());
        $result = $this->mealPlans->randomFill(Actor::fromRequest($request), $mealPlan, $validated);

        $entries = $result['entries']
            ->map(fn (MealPlanEntry $entry): array => $this->presenter->mealPlanEntry($entry))
            ->values()
            ->all();

        return Envelope::make([
            'added' => $result['added'],
            'entries' => $entries,
        ], meta: [
            'message' => $result['added'] > 0 ? 'تم تعبئة الخطة بالوصفات بنجاح.' : 'لم يتم إضافة وصفات جديدة.',
        ]);
    }
}
