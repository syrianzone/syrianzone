<?php

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Recipes\MealPlanPolicy;
use App\Services\Recipes\MealPlanPresetService;
use App\Services\Recipes\MealPlanRules;
use App\Services\Recipes\MealPlanService;
use App\Services\Recipes\RecipeListPolicy;
use App\Services\Recipes\RecipeListRules;
use App\Services\Recipes\RecipeListService;
use App\Services\Recipes\RecipePolicy;
use App\Services\Recipes\RecipePresenter;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

function makeListPlanRecipe(array $attributes = []): Recipe
{
    static $counter = 0;
    $counter++;

    return Recipe::create(array_merge([
        'name' => 'وصفة تجريبية '.$counter,
        'description' => 'وصف تجريبي',
        'slug' => 'recipe-test-'.$counter.'-'.uniqid(),
        'steps' => [['name' => null, 'items' => ['الخطوة الأولى']]],
        'difficulty' => 'متوسطة',
        'status' => Recipe::STATUS_APPROVED,
    ], $attributes));
}

function sessionActor(User $user): Actor
{
    $request = Request::create('/', 'POST');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

describe('Recipe Lists', function () {
    it('auto-creates default favorites list once and blocks deleting or publishing it', function () {
        $user = User::factory()->create();
        $actor = sessionActor($user);
        $service = app(RecipeListService::class);

        $lists = $service->userLists($actor);
        expect($lists)->toHaveCount(1);

        $favorites = $lists->first();
        expect($favorites->is_default)->toBeTrue()
            ->and($favorites->name)->toBe('المفضلة')
            ->and($favorites->slug)->toBe('favorites')
            ->and($favorites->is_public)->toBeFalse()
            ->and($favorites->status)->toBe(RecipeList::STATUS_DRAFT);

        // Calling again does not create a duplicate.
        $secondEnsure = $service->ensureDefaultFavorites($user);
        expect($secondEnsure->id)->toBe($favorites->id)
            ->and(RecipeList::where('user_id', $user->id)->count())->toBe(1);

        expect(fn () => $service->delete($actor, $favorites))
            ->toThrow(RecipeActionException::class, 'لا يمكن حذف قائمة المفضلة الافتراضية.');

        expect(fn () => $service->requestPublish($actor, $favorites))
            ->toThrow(RecipeActionException::class, 'لا يمكن نشر قائمة المفضلة الافتراضية.');
    });

    it('supports list lifecycle: create, toggle recipe, request publish, admin approve, public visibility, and unpublish', function () {
        $owner = User::factory()->create();
        $ownerActor = sessionActor($owner);
        $reviewer = capabilityUser(RecipePolicy::REVIEW);
        $approver = capabilityUser([RecipePolicy::REVIEW, RecipePolicy::APPROVE]);
        $service = app(RecipeListService::class);

        $approvedRecipe = makeListPlanRecipe(['status' => Recipe::STATUS_APPROVED]);
        $draftRecipe = makeListPlanRecipe(['status' => Recipe::STATUS_DRAFT, 'user_id' => $owner->id]);

        $list = $service->create($ownerActor, [
            'name' => 'أطباق دمشقية',
            'description' => 'مجموعة مختارة من الأطباق',
        ]);

        expect($list->is_default)->toBeFalse()
            ->and($list->is_public)->toBeFalse()
            ->and($list->status)->toBe(RecipeList::STATUS_DRAFT);

        $attachOne = $service->toggleRecipe($ownerActor, $list, $approvedRecipe->id);
        expect($attachOne['attached'])->toBeTrue()
            ->and($attachOne['list']->recipes_count)->toBe(1);

        $attachTwo = $service->toggleRecipe($ownerActor, $list, $draftRecipe->id);
        expect($attachTwo['attached'])->toBeTrue()
            ->and($attachTwo['list']->recipes_count)->toBe(2);

        // Owner sees all recipes in their private list.
        $ownerView = $service->findVisible($list->id, $ownerActor);
        expect($ownerView->recipes)->toHaveCount(2);

        // Guest cannot view private draft list.
        expect(fn () => $service->findVisible($list->id, null))
            ->toThrow(RecipeActionException::class);

        // Request publish moves to review, still private.
        $inReview = $service->requestPublish($ownerActor, $list);
        expect($inReview->status)->toBe(RecipeList::STATUS_REVIEW)
            ->and($inReview->is_public)->toBeFalse();

        // Reviewer can inspect in review.
        $reviewerView = $service->findVisible($list->id, sessionActor($reviewer));
        expect($reviewerView->recipes)->toHaveCount(2);

        // Admin approves -> public and approved.
        $approved = $service->adminApprove(sessionActor($approver), $inReview);
        expect($approved->is_public)->toBeTrue()
            ->and($approved->status)->toBe(RecipeList::STATUS_APPROVED);

        // Public listing includes it, search filters work.
        $publicPage = $service->publicLists(['q' => 'دمشقية']);
        expect($publicPage->total())->toBe(1)
            ->and($publicPage->items()[0]->id)->toBe($list->id);

        // Guest only sees approved recipes inside the approved public list.
        $guestView = $service->findVisible($list->id, null);
        expect($guestView->recipes)->toHaveCount(1)
            ->and($guestView->recipes->first()->id)->toBe($approvedRecipe->id);

        // Detach works.
        $detached = $service->toggleRecipe($ownerActor, $list, $approvedRecipe->id);
        expect($detached['attached'])->toBeFalse()
            ->and($detached['list']->recipes_count)->toBe(1);

        // Unpublish returns to private draft.
        $unpublished = $service->unpublish($ownerActor, $approved);
        expect($unpublished->is_public)->toBeFalse()
            ->and($unpublished->status)->toBe(RecipeList::STATUS_DRAFT);
    });

    it('enforces authorization for non-owners, banned users, agents, and unprivileged admins', function () {
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $banned = User::factory()->create(['is_banned' => true]);
        $service = app(RecipeListService::class);
        $policy = app(RecipeListPolicy::class);

        $list = $service->create(sessionActor($owner), ['name' => 'قائمتي']);
        $recipe = makeListPlanRecipe();

        // Stranger blocked from owner-only mutations.
        expect(fn () => $service->update(sessionActor($stranger), $list, ['name' => 'اختراق']))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->delete(sessionActor($stranger), $list))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->toggleRecipe(sessionActor($stranger), $list, $recipe->id))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->requestPublish(sessionActor($stranger), $list))
            ->toThrow(ActionNotAllowed::class);

        // Banned owner blocked.
        $owner->forceFill(['is_banned' => true])->save();
        $owner->refresh();
        expect($policy->owns(sessionActor($owner), $list))->toBeFalse();
        expect(fn () => $service->toggleRecipe(sessionActor($owner), $list, $recipe->id))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->userLists(sessionActor($banned)))
            ->toThrow(ActionNotAllowed::class);

        // MCP agent acting on behalf of owner does not get owner bypass.
        $owner->forceFill(['is_banned' => false])->save();
        $owner->refresh();
        agentToken($owner, []);
        $agentContext = app(AgentContext::class);
        $agentActor = Actor::fromAgent($agentContext);
        expect($policy->owns($agentActor, $list))->toBeFalse();
        expect(fn () => $service->toggleRecipe($agentActor, $list, $recipe->id))
            ->toThrow(ActionNotAllowed::class);

        // Admin actions require capabilities.
        expect(fn () => $service->adminList(sessionActor($stranger)))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->adminApprove(sessionActor($stranger), $list))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->adminReject(sessionActor($stranger), $list))
            ->toThrow(ActionNotAllowed::class);
        expect(fn () => $service->adminBulk(sessionActor($stranger), [$list->id], 'delete'))
            ->toThrow(ActionNotAllowed::class);
    });

    it('supports admin list filtering, reject, and bulk approve/reject/delete skipping default lists', function () {
        $user = User::factory()->create();
        $userActor = sessionActor($user);
        $admin = moduleStaff('recipes');
        $adminActor = sessionActor($admin);
        $service = app(RecipeListService::class);

        $default = $service->ensureDefaultFavorites($user);
        $listA = $service->create($userActor, ['name' => 'حلويات رمضان']);
        $listB = $service->create($userActor, ['name' => 'مقبلات شامية']);
        $service->requestPublish($userActor, $listA);
        $service->requestPublish($userActor, $listB);

        $reviewPage = $service->adminList($adminActor, ['status' => 'review', 'q' => 'رمضان']);
        expect($reviewPage->total())->toBe(1)
            ->and($reviewPage->items()[0]->id)->toBe($listA->id);

        $rejected = $service->adminReject($adminActor, $listB);
        expect($rejected->status)->toBe(RecipeList::STATUS_REJECTED)
            ->and($rejected->is_public)->toBeFalse();

        // Bulk approve ignores default list.
        $approvedCount = $service->adminBulk($adminActor, [$default->id, $listA->id, $listB->id], 'approve');
        expect($approvedCount)->toBe(2);
        expect($default->fresh()->is_public)->toBeFalse()
            ->and($listA->fresh()->is_public)->toBeTrue()
            ->and($listB->fresh()->status)->toBe(RecipeList::STATUS_APPROVED);

        // Bulk delete ignores default list.
        $deletedCount = $service->adminBulk($adminActor, [$default->id, $listA->id], 'delete');
        expect($deletedCount)->toBe(1)
            ->and(RecipeList::find($default->id))->not->toBeNull()
            ->and(RecipeList::find($listA->id))->toBeNull();
    });

    it('validates RecipeListRules payloads', function () {
        expect(Validator::make(['name' => 'قائمة جديدة'], RecipeListRules::store())->passes())->toBeTrue();
        expect(Validator::make(['name' => ''], RecipeListRules::store())->fails())->toBeTrue();
        expect(Validator::make(['action' => 'approve'], RecipeListRules::adminModerate())->passes())->toBeTrue();
        expect(Validator::make(['ids' => [999999], 'action' => 'approve'], RecipeListRules::adminBulk())->fails())->toBeTrue();
    });
});

describe('Meal Plans & Presets', function () {
    it('creates meal plan from preset and enforces 90-day span limit', function () {
        $user = User::factory()->create();
        $actor = sessionActor($user);
        $service = app(MealPlanService::class);

        $preset = MealPlanPreset::create([
            'name' => 'رمضان 2026',
            'slug' => 'ramadan-2026',
            'start_date' => '2026-02-18',
            'end_date' => '2026-03-19',
            'type' => MealPlanPreset::TYPE_RAMADAN,
            'is_active' => true,
        ]);

        $plan = $service->create($actor, [
            'name' => 'خطتي الرمضانية',
            'preset_id' => $preset->id,
        ]);

        expect($plan->start_date->toDateString())->toBe('2026-02-18')
            ->and($plan->end_date->toDateString())->toBe('2026-03-19')
            ->and($plan->preset_id)->toBe($preset->id)
            ->and($plan->share_token)->not->toBeEmpty()
            ->and($plan->is_public)->toBeFalse();

        // Exactly 90 days inclusive passes (2026-01-01 to 2026-03-31 is 90 days).
        $ninety = $service->create($actor, [
            'name' => 'خطة 90 يوماً',
            'start_date' => '2026-01-01',
            'end_date' => '2026-03-31',
        ]);
        expect($ninety->daysCount())->toBe(90);

        // 91 days fails.
        expect(fn () => $service->create($actor, [
            'name' => 'خطة طويلة جداً',
            'start_date' => '2026-01-01',
            'end_date' => '2026-04-01',
        ]))->toThrow(RecipeActionException::class);

        // End date before start date fails.
        expect(fn () => $service->create($actor, [
            'name' => 'خطة معكوسة',
            'start_date' => '2026-03-10',
            'end_date' => '2026-03-05',
        ]))->toThrow(RecipeActionException::class);

        expect($service->userPlans($actor))->toHaveCount(2);
    });

    it('handles entries CRUD, toggle done, date boundary validation, and cross-plan guard', function () {
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $ownerActor = sessionActor($owner);
        $service = app(MealPlanService::class);
        $recipe = makeListPlanRecipe();

        $planA = $service->create($ownerActor, [
            'name' => 'خطة الأسبوع',
            'start_date' => '2026-05-01',
            'end_date' => '2026-05-07',
        ]);
        $planB = $service->create($ownerActor, [
            'name' => 'خطة أخرى',
            'start_date' => '2026-05-01',
            'end_date' => '2026-05-07',
        ]);

        // Out-of-bounds date rejected.
        expect(fn () => $service->addEntry($ownerActor, $planA, [
            'date' => '2026-05-08',
            'recipe_id' => $recipe->id,
        ]))->toThrow(RecipeActionException::class);

        $entry = $service->addEntry($ownerActor, $planA, [
            'date' => '2026-05-03',
            'recipe_id' => $recipe->id,
            'meal_type' => MealPlanEntry::MEAL_LUNCH,
            'notes' => 'تحضير مسبق',
        ]);

        expect($entry->is_done)->toBeFalse()
            ->and($entry->meal_type)->toBe(MealPlanEntry::MEAL_LUNCH);

        $updated = $service->updateEntry($ownerActor, $planA, $entry, [
            'custom_title' => 'غداء مميز',
            'notes' => 'تم التحديث',
        ]);
        expect($updated->custom_title)->toBe('غداء مميز')
            ->and($updated->notes)->toBe('تم التحديث');

        $toggled = $service->toggleEntryDone($ownerActor, $planA, $entry);
        expect($toggled->is_done)->toBeTrue();

        $presenter = app(RecipePresenter::class);
        $presentedPlan = $presenter->mealPlan($service->showForOwner($ownerActor, $planA));
        expect($presentedPlan['entries_count'])->toBe(1)
            ->and($presentedPlan['done_count'])->toBe(1);

        // Cross-plan entry guard.
        expect(fn () => $service->toggleEntryDone($ownerActor, $planB, $entry))
            ->toThrow(RecipeActionException::class);
        expect(fn () => $service->removeEntry($ownerActor, $planB, $entry))
            ->toThrow(RecipeActionException::class);

        // Stranger blocked.
        expect(fn () => $service->addEntry(sessionActor($stranger), $planA, [
            'date' => '2026-05-02',
            'custom_title' => 'تطفل',
        ]))->toThrow(ActionNotAllowed::class);

        $service->removeEntry($ownerActor, $planA, $entry);
        expect(MealPlanEntry::find($entry->id))->toBeNull();
    });

    it('random fills plan dates without repeats until pool is exhausted and respects overwrite_existing', function () {
        $user = User::factory()->create();
        $actor = sessionActor($user);
        $service = app(MealPlanService::class);

        $damascus = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $aleppo = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $ramadanTag = RecipeTag::create(['name' => 'رمضاني', 'slug' => 'ramadan']);

        $r1 = makeListPlanRecipe(['recipe_city_id' => $damascus->id, 'status' => Recipe::STATUS_APPROVED]);
        $r2 = makeListPlanRecipe(['recipe_city_id' => $damascus->id, 'status' => Recipe::STATUS_APPROVED]);
        $r3 = makeListPlanRecipe(['recipe_city_id' => $damascus->id, 'status' => Recipe::STATUS_APPROVED]);
        $aleppoRecipe = makeListPlanRecipe(['recipe_city_id' => $aleppo->id, 'status' => Recipe::STATUS_APPROVED]);
        $pendingRecipe = makeListPlanRecipe(['recipe_city_id' => $damascus->id, 'status' => Recipe::STATUS_PENDING]);

        $r1->tags()->attach($ramadanTag->id);
        $r2->tags()->attach($ramadanTag->id);
        $r3->tags()->attach($ramadanTag->id);
        $aleppoRecipe->tags()->attach($ramadanTag->id);
        $pendingRecipe->tags()->attach($ramadanTag->id);

        // 3-day plan, pre-fill day 2 with iftar.
        $plan = $service->create($actor, [
            'name' => 'خطة عشوائية',
            'start_date' => '2026-06-01',
            'end_date' => '2026-06-03',
        ]);

        $manual = $service->addEntry($actor, $plan, [
            'date' => '2026-06-02',
            'custom_title' => 'إفطار خاص',
            'meal_type' => MealPlanEntry::MEAL_IFTAR,
        ]);

        // Without overwrite_existing: fills days 1 and 3 only (2 entries), filtering to damascus + ramadanTag.
        $firstFill = $service->randomFill($actor, $plan, [
            'meal_type' => MealPlanEntry::MEAL_IFTAR,
            'city_slug' => 'damascus',
            'tag_ids' => [$ramadanTag->id],
            'overwrite_existing' => false,
        ]);

        expect($firstFill['added'])->toBe(2);
        $filledRecipeIds = $firstFill['entries']->pluck('recipe_id')->all();
        expect(count(array_unique($filledRecipeIds)))->toBe(2)
            ->and($filledRecipeIds)->not->toContain($aleppoRecipe->id)
            ->and($filledRecipeIds)->not->toContain($pendingRecipe->id)
            ->and(MealPlanEntry::find($manual->id))->not->toBeNull();

        // With overwrite_existing = true: replaces all 3 days with unique recipes from pool of 3.
        $secondFill = $service->randomFill($actor, $plan, [
            'meal_type' => MealPlanEntry::MEAL_IFTAR,
            'city_slug' => 'damascus',
            'tag_ids' => [$ramadanTag->id],
            'overwrite_existing' => true,
        ]);

        expect($secondFill['added'])->toBe(3);
        $allThree = $secondFill['entries']->pluck('recipe_id')->sort()->values()->all();
        expect($allThree)->toBe(collect([$r1->id, $r2->id, $r3->id])->sort()->values()->all())
            ->and(MealPlanEntry::find($manual->id))->toBeNull();
    });

    it('controls shared token visibility and public plan listing', function () {
        $owner = User::factory()->create();
        $actor = sessionActor($owner);
        $service = app(MealPlanService::class);
        $policy = app(MealPlanPolicy::class);

        $plan = $service->create($actor, [
            'name' => 'خطة قابلة للمشاركة',
            'start_date' => '2026-07-01',
            'end_date' => '2026-07-05',
            'is_public' => false,
        ]);

        expect($service->findSharedByToken($plan->share_token))->toBeNull()
            ->and($service->publicPlans()->total())->toBe(0)
            ->and($policy->canView(null, $plan))->toBeFalse()
            ->and($policy->canView($actor, $plan))->toBeTrue();

        $publicPlan = $service->togglePublic($actor, $plan);
        expect($publicPlan->is_public)->toBeTrue()
            ->and($service->findSharedByToken($publicPlan->share_token)?->id)->toBe($plan->id)
            ->and($service->publicPlans(['q' => 'للمشاركة'])->total())->toBe(1)
            ->and($policy->canView(null, $publicPlan))->toBeTrue();
    });

    it('manages meal plan presets for admins and blocks unprivileged callers', function () {
        $user = User::factory()->create();
        $staff = capabilityUser([RecipePolicy::EDIT, RecipePolicy::DELETE]);
        $presetService = app(MealPlanPresetService::class);

        expect(fn () => $presetService->adminList(sessionActor($user)))->toThrow(ActionNotAllowed::class);
        expect(fn () => $presetService->create(sessionActor($user), [
            'name' => 'قالب غير مصرح',
            'start_date' => '2026-08-01',
            'end_date' => '2026-08-10',
            'type' => 'custom',
        ]))->toThrow(ActionNotAllowed::class);

        $preset = $presetService->create(sessionActor($staff), [
            'name' => 'أسبوع الشام',
            'slug' => 'sham-week',
            'start_date' => '2026-08-01',
            'end_date' => '2026-08-07',
            'type' => MealPlanPreset::TYPE_CUSTOM,
            'is_active' => true,
        ]);

        expect($presetService->active()->pluck('id')->all())->toContain($preset->id);

        // Duplicate slug rejected.
        expect(fn () => $presetService->create(sessionActor($staff), [
            'name' => 'مكرر',
            'slug' => 'sham-week',
            'start_date' => '2026-08-01',
            'end_date' => '2026-08-07',
            'type' => MealPlanPreset::TYPE_CUSTOM,
        ]))->toThrow(RecipeActionException::class);

        $updated = $presetService->update(sessionActor($staff), $preset, [
            'name' => 'أسبوع الشام المحدّث',
            'is_active' => false,
        ]);
        expect($updated->name)->toBe('أسبوع الشام المحدّث')
            ->and($updated->is_active)->toBeFalse()
            ->and($presetService->active()->pluck('id')->all())->not->toContain($preset->id);

        expect($presetService->adminList(sessionActor($staff))->pluck('id')->all())->toContain($preset->id);

        $presetService->delete(sessionActor($staff), $preset);
        expect(MealPlanPreset::find($preset->id))->toBeNull();
    });

    it('validates MealPlanRules payloads', function () {
        expect(Validator::make([
            'name' => 'خطة',
            'start_date' => '2026-09-01',
            'end_date' => '2026-09-07',
        ], MealPlanRules::store())->passes())->toBeTrue();

        expect(Validator::make([
            'name' => 'خطة',
        ], MealPlanRules::store())->fails())->toBeTrue();

        expect(Validator::make([
            'date' => '2026-09-01',
            'custom_title' => 'فطور',
            'meal_type' => MealPlanEntry::MEAL_BREAKFAST,
        ], MealPlanRules::storeEntry())->passes())->toBeTrue();

        expect(Validator::make([
            'date' => '2026-09-01',
            'meal_type' => 'invalid_type',
        ], MealPlanRules::storeEntry())->fails())->toBeTrue();

        expect(Validator::make([
            'name' => 'رمضان',
            'start_date' => '2026-02-18',
            'end_date' => '2026-03-19',
            'type' => 'ramadan',
        ], MealPlanRules::storePreset())->passes())->toBeTrue();
    });

    it('blocks attaching another user private draft recipe to lists or meal plans and filters shared plan recipes', function () {
        $owner = User::factory()->create();
        $other = User::factory()->create();

        $privateDraft = makeListPlanRecipe([
            'user_id' => $other->id,
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);
        $approved = makeListPlanRecipe(['user_id' => $other->id]);

        $listService = app(RecipeListService::class);
        $list = $listService->create(sessionActor($owner), ['name' => 'قائمتي']);

        expect(fn () => $listService->toggleRecipe(sessionActor($owner), $list, $privateDraft->id))
            ->toThrow(RecipeActionException::class);

        $planService = app(MealPlanService::class);
        $plan = $planService->create(sessionActor($owner), [
            'name' => 'خطة مشتركة',
            'start_date' => '2026-10-01',
            'end_date' => '2026-10-03',
            'is_public' => true,
        ]);

        expect(fn () => $planService->addEntry(sessionActor($owner), $plan, [
            'date' => '2026-10-01',
            'recipe_id' => $privateDraft->id,
        ]))->toThrow(RecipeActionException::class);

        $ownDraft = makeListPlanRecipe([
            'user_id' => $owner->id,
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);

        $planService->addEntry(sessionActor($owner), $plan, [
            'date' => '2026-10-01',
            'recipe_id' => $approved->id,
        ]);
        $planService->addEntry(sessionActor($owner), $plan, [
            'date' => '2026-10-02',
            'recipe_id' => $ownDraft->id,
            'custom_title' => 'ملاحظة خاصة',
        ]);

        $shared = $planService->findSharedByToken($plan->share_token);
        expect($shared)->not->toBeNull()
            ->and($shared->entries_count)->toBe(2)
            ->and($shared->done_entries_count)->toBe(0);

        $draftEntry = $shared->entries->firstWhere('recipe_id', $ownDraft->id);
        expect($draftEntry?->recipe)->toBeNull();
    });
});
