<?php

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Recipes\RecipeAdminService;
use App\Services\Recipes\RecipePolicy;
use App\Services\Recipes\RecipeReportService;
use App\Services\Recipes\RecipeRules;
use App\Services\Recipes\RecipeService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

beforeEach(function (): void {
    Storage::fake('public');
    config()->set('filesystems.media_disk', 'public');
});

function recipeActor(?User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

function validRecipePayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'كبة مقلية حلبية',
        'description' => 'كبة مقرمشة محشوة باللحم والصنوبر',
        'servings' => '٦ أشخاص',
        'difficulty' => 'متوسطة',
        'time_needed' => ['التحضير' => '٣٠ دقيقة', 'القلي' => '١٥ دقيقة'],
        'steps' => [
            'نقع البرغل بالماء الدافئ',
            'عجن الكبة وحشوها ثم قليها',
        ],
        'ingredients' => [
            [
                'name' => 'العجينة',
                'items' => [
                    ['name' => 'برغل ناعم', 'amount' => '٢', 'unit' => 'كوب', 'descriptor' => 'منقوع'],
                    ['name' => 'لحمة هبرة', 'amount' => '500', 'unit' => 'غ'],
                ],
            ],
        ],
    ], $overrides);
}

it('validates recipe payloads and returns Arabic validation messages', function (): void {
    $invalid = Validator::make([
        'name' => '',
        'difficulty' => 'غير موجودة',
        'steps' => [],
    ], RecipeRules::store(), RecipeRules::messages());

    expect($invalid->fails())->toBeTrue()
        ->and($invalid->errors()->has('name'))->toBeTrue()
        ->and($invalid->errors()->has('difficulty'))->toBeTrue()
        ->and($invalid->errors()->has('steps'))->toBeTrue()
        ->and($invalid->errors()->first('name'))->toBe('يرجى إدخال الاسم.');

    $valid = Validator::make(validRecipePayload(), RecipeRules::store(), RecipeRules::messages());
    expect($valid->passes())->toBeTrue();

    $rejectInvalid = Validator::make(['reason' => 'لا'], RecipeRules::adminReject(), RecipeRules::messages());
    expect($rejectInvalid->fails())->toBeTrue();

    $reportValid = Validator::make([
        'reportable_type' => RecipeReport::TARGET_RECIPE,
        'reportable_id' => 1,
        'type' => RecipeReport::TYPE_CONTENT_ISSUE,
        'message' => 'المقادير ناقصة في الخطوة الثانية',
    ], RecipeRules::storeReport(), RecipeRules::messages());
    expect($reportValid->passes())->toBeTrue();
});

it('lets a regular user create a pending recipe with synced ingredients, tags, and normalized steps', function (): void {
    $user = User::factory()->create();
    $city = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
    $tag = RecipeTag::create(['name' => 'مقبلات', 'slug' => 'appetizers']);

    $service = app(RecipeService::class);

    // Even if a regular user passes status=approved, it must remain pending.
    $recipe = $service->create(recipeActor($user), validRecipePayload([
        'recipe_city_id' => $city->id,
        'tag_ids' => [$tag->id],
        'status' => Recipe::STATUS_APPROVED,
    ]));

    expect($recipe->status)->toBe(Recipe::STATUS_PENDING)
        ->and($recipe->user_id)->toBe($user->id)
        ->and($recipe->servings)->toBe('6 أشخاص')
        ->and($recipe->steps)->toBe([
            ['name' => null, 'items' => ['نقع البرغل بالماء الدافئ', 'عجن الكبة وحشوها ثم قليها']],
        ])
        ->and($recipe->time_needed)->toBe([
            ['label' => 'التحضير', 'value' => '30 دقيقة'],
            ['label' => 'القلي', 'value' => '15 دقيقة'],
        ])
        ->and($recipe->ingredients)->toHaveCount(2)
        ->and($recipe->ingredients->first()->pivot->amount)->toBe('2')
        ->and($recipe->ingredients->first()->pivot->group)->toBe('العجينة')
        ->and($recipe->tags)->toHaveCount(1)
        ->and($recipe->city?->id)->toBe($city->id);

    $draft = $service->create(recipeActor($user), validRecipePayload([
        'name' => 'مسودة تبولة',
        'status' => Recipe::STATUS_DRAFT,
    ]));

    expect($draft->status)->toBe(Recipe::STATUS_DRAFT);

    $mine = $service->userRecipes(recipeActor($user));
    expect($mine->total())->toBe(2)
        ->and($mine->items()[0]->id)->toBe($draft->id);
});

it('auto-approves recipes created by an approver unless draft is requested and supports staff anonymous author', function (): void {
    $approver = capabilityUser([RecipePolicy::EDIT, RecipePolicy::APPROVE]);
    $author = RecipeAnonymousAuthor::create(['name' => 'شيف مجهول', 'bio' => 'تراث دمشقي']);

    Cache::put(RecipeService::LLMS_CACHE_KEY, 'cached', 60);

    $service = app(RecipeService::class);
    $recipe = $service->create(recipeActor($approver), validRecipePayload([
        'anonymous_author_id' => $author->id,
        'is_anonymous' => true,
    ]));

    expect($recipe->status)->toBe(Recipe::STATUS_APPROVED)
        ->and($recipe->approved_by)->toBe($approver->id)
        ->and($recipe->approved_at)->not->toBeNull()
        ->and($recipe->anonymous_author_id)->toBe($author->id)
        ->and($recipe->authorName())->toBe('شيف مجهول')
        ->and(Cache::has(RecipeService::LLMS_CACHE_KEY))->toBeFalse();

    $draft = $service->create(recipeActor($approver), validRecipePayload([
        'name' => 'مسودة مشرف',
        'status' => Recipe::STATUS_DRAFT,
    ]));

    expect($draft->status)->toBe(Recipe::STATUS_DRAFT)
        ->and($draft->approved_by)->toBeNull();
});

it('records a revision snapshot and flags needs_reapproval when a non-approver edits an approved recipe', function (): void {
    $owner = User::factory()->create();
    $moderator = capabilityUser([RecipePolicy::APPROVE, RecipePolicy::REVIEW]);

    $service = app(RecipeService::class);
    $adminService = app(RecipeAdminService::class);

    $recipe = $service->create(recipeActor($owner), validRecipePayload());
    $recipe = $adminService->approve(recipeActor($moderator), $recipe);

    expect($recipe->status)->toBe(Recipe::STATUS_APPROVED)
        ->and($recipe->needs_reapproval)->toBeFalse();

    Cache::put(RecipeService::LLMS_CACHE_KEY, 'stale', 60);

    $updated = $service->update(recipeActor($owner), $recipe, [
        'name' => 'كبة مقلية محدثة',
        'steps' => [['name' => 'التحضير', 'items' => ['خطوة محدثة']]],
        'change_summary' => 'تعديل المقادير والخطوات',
    ]);

    expect($updated->name)->toBe('كبة مقلية محدثة')
        ->and($updated->status)->toBe(Recipe::STATUS_APPROVED)
        ->and($updated->needs_reapproval)->toBeTrue()
        ->and(Cache::has(RecipeService::LLMS_CACHE_KEY))->toBeFalse();

    $revisions = $service->revisions(recipeActor($owner), $updated);
    expect($revisions)->toHaveCount(1)
        ->and($revisions->first()->change_summary)->toBe('تعديل المقادير والخطوات')
        ->and($revisions->first()->content['name'])->toBe('كبة مقلية حلبية')
        ->and($revisions->first()->user_id)->toBe($owner->id);

    // Moderator re-approves and clears needs_reapproval.
    $reapproved = $adminService->approve(recipeActor($moderator), $updated);
    expect($reapproved->needs_reapproval)->toBeFalse();

    // Editor can clear revision history.
    $editor = capabilityUser([RecipePolicy::EDIT]);
    $cleared = $service->clearRevisions(recipeActor($editor), $reapproved);
    expect($cleared)->toBe(1)
        ->and($reapproved->revisions()->count())->toBe(0);
});

it('handles recipe image upload, replacement, removal, and deletion cleanly', function (): void {
    $owner = User::factory()->create();
    $service = app(RecipeService::class);

    $initialFile = UploadedFile::fake()->image('kibbeh.jpg', 600, 600);
    $recipe = $service->create(recipeActor($owner), validRecipePayload(), $initialFile);

    $firstDisplay = $recipe->image_path;
    $firstThumb = $recipe->image_thumb_path;

    expect($firstDisplay)->not->toBeNull()
        ->and($firstThumb)->not->toBeNull();
    Storage::disk('public')->assertExists($firstDisplay);
    Storage::disk('public')->assertExists($firstThumb);

    $replacementFile = UploadedFile::fake()->image('kibbeh-2.png', 600, 600);
    $replaced = $service->update(recipeActor($owner), $recipe, ['name' => 'كبة بصورة جديدة'], $replacementFile);

    Storage::disk('public')->assertMissing($firstDisplay);
    Storage::disk('public')->assertMissing($firstThumb);
    Storage::disk('public')->assertExists($replaced->image_path);
    Storage::disk('public')->assertExists($replaced->image_thumb_path);

    $secondDisplay = $replaced->image_path;
    $secondThumb = $replaced->image_thumb_path;

    $service->delete(recipeActor($owner), $replaced);

    Storage::disk('public')->assertMissing($secondDisplay);
    Storage::disk('public')->assertMissing($secondThumb);
    expect(Recipe::find($recipe->id))->toBeNull();
});

it('lets moderators approve, reject, unpublish, filter, and run bulk actions', function (): void {
    $author = User::factory()->create();
    $city = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
    $tag = RecipeTag::create(['name' => 'رئيسي', 'slug' => 'main']);
    $service = app(RecipeService::class);
    $admin = app(RecipeAdminService::class);

    $r1 = $service->create(recipeActor($author), validRecipePayload([
        'name' => 'شيش برك دمشقي',
        'recipe_city_id' => $city->id,
        'tag_ids' => [$tag->id],
    ]));
    $r2 = $service->create(recipeActor($author), validRecipePayload([
        'name' => 'شاكرية باللبن',
        'recipe_city_id' => $city->id,
    ]));
    $r3 = $service->create(recipeActor($author), validRecipePayload([
        'name' => 'فتوش بلدي',
    ]));

    $moderator = capabilityUser([RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE]);

    $listed = $admin->listRecipes(recipeActor($moderator), [
        'status' => Recipe::STATUS_PENDING,
        'city_id' => $city->id,
        'tag_id' => $tag->id,
        'q' => 'شيش',
    ]);
    expect($listed->total())->toBe(1)
        ->and($listed->items()[0]->id)->toBe($r1->id);

    $fetched = $admin->getRecipe(recipeActor($moderator), $r1->id);
    expect($fetched->id)->toBe($r1->id);

    expect(fn () => $admin->getRecipe(recipeActor($moderator), 999999))
        ->toThrow(RecipeActionException::class);

    $approved = $admin->approve(recipeActor($moderator), $r1);
    expect($approved->status)->toBe(Recipe::STATUS_APPROVED)
        ->and($approved->approved_by)->toBe($moderator->id);

    $rejected = $admin->reject(recipeActor($moderator), $r2, 'المقادير غير واضحة');
    expect($rejected->status)->toBe(Recipe::STATUS_REJECTED)
        ->and($rejected->rejection_reason)->toBe('المقادير غير واضحة');

    $unpublished = $admin->unpublish(recipeActor($moderator), $approved);
    expect($unpublished->status)->toBe(Recipe::STATUS_UNPUBLISHED);

    $bulkApproved = $admin->bulkAction(recipeActor($moderator), [$r1->id, $r2->id], 'approve');
    expect($bulkApproved)->toBe(['affected' => 2, 'action' => 'approve'])
        ->and($r1->fresh()->status)->toBe(Recipe::STATUS_APPROVED)
        ->and($r2->fresh()->status)->toBe(Recipe::STATUS_APPROVED);

    $bulkRejected = $admin->bulkAction(recipeActor($moderator), [$r3->id], 'reject', 'مكررة');
    expect($bulkRejected)->toBe(['affected' => 1, 'action' => 'reject'])
        ->and($r3->fresh()->status)->toBe(Recipe::STATUS_REJECTED)
        ->and($r3->fresh()->rejection_reason)->toBe('مكررة');

    $bulkDeleted = $admin->bulkAction(recipeActor($moderator), [$r2->id, $r3->id], 'delete');
    expect($bulkDeleted)->toBe(['affected' => 2, 'action' => 'delete'])
        ->and(Recipe::find($r2->id))->toBeNull()
        ->and(Recipe::find($r3->id))->toBeNull();
});

it('enforces authorization boundaries for guests, banned users, non-owners, and MCP agents', function (): void {
    $owner = User::factory()->create();
    $otherUser = User::factory()->create();
    $banned = User::factory()->create(['is_banned' => true]);
    $reviewerOnly = capabilityUser([RecipePolicy::REVIEW]);
    $approverOnly = capabilityUser([RecipePolicy::APPROVE]);

    $service = app(RecipeService::class);
    $admin = app(RecipeAdminService::class);
    $reports = app(RecipeReportService::class);

    // Guest cannot create recipe or submit report.
    expect(fn () => $service->create(recipeActor(null), validRecipePayload()))
        ->toThrow(ActionNotAllowed::class);

    $recipe = $service->create(recipeActor($owner), validRecipePayload());

    expect(fn () => $reports->submit(recipeActor(null), [
        'reportable_type' => RecipeReport::TARGET_RECIPE,
        'reportable_id' => $recipe->id,
        'type' => RecipeReport::TYPE_FEEDBACK,
        'message' => 'ملاحظة مهمة',
    ]))->toThrow(ActionNotAllowed::class);

    // Banned user cannot submit recipes or reports, nor edit own recipe.
    expect(fn () => $service->create(recipeActor($banned), validRecipePayload()))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $reports->submit(recipeActor($banned), [
        'reportable_type' => RecipeReport::TARGET_RECIPE,
        'reportable_id' => $recipe->id,
        'type' => RecipeReport::TYPE_FEEDBACK,
        'message' => 'ملاحظة مهمة',
    ]))->toThrow(ActionNotAllowed::class);

    // Non-owner without capability cannot update, delete, or unpublish.
    expect(fn () => $service->update(recipeActor($otherUser), $recipe, ['name' => 'تعديل غير مخول']))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $service->delete(recipeActor($otherUser), $recipe))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $service->unpublish(recipeActor($otherUser), $recipe))
        ->toThrow(ActionNotAllowed::class);

    // Reviewer-only cannot approve, reject, bulk-delete, or create city.
    expect(fn () => $admin->approve(recipeActor($reviewerOnly), $recipe))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $admin->reject(recipeActor($reviewerOnly), $recipe, 'سبب'))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $admin->bulkAction(recipeActor($reviewerOnly), [$recipe->id], 'approve'))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $admin->createCity(recipeActor($reviewerOnly), ['name' => 'حمص']))
        ->toThrow(ActionNotAllowed::class);

    // Approver without delete capability cannot bulk-delete.
    expect(fn () => $admin->bulkAction(recipeActor($approverOnly), [$recipe->id], 'delete'))
        ->toThrow(ActionNotAllowed::class);

    // MCP agent cannot mutate owner's recipe without recipes.edit/delete capability.
    $agentOwner = moduleStaff('recipes');
    $reviewOnlyAgent = Actor::fromAgent(AgentContext::for($agentOwner, agentToken($agentOwner, [RecipePolicy::REVIEW])));
    $ownByAgentUser = $service->create(recipeActor($agentOwner), validRecipePayload());

    expect(fn () => $service->update($reviewOnlyAgent, $ownByAgentUser, ['name' => 'تحديث وكيل']))
        ->toThrow(ActionNotAllowed::class);
    expect(fn () => $service->delete($reviewOnlyAgent, $ownByAgentUser))
        ->toThrow(ActionNotAllowed::class);
});

it('manages recipe cities, tags, anonymous authors, and settings with conflict checks', function (): void {
    $editor = capabilityUser([RecipePolicy::REVIEW, RecipePolicy::EDIT]);
    $aiUser = capabilityUser([RecipePolicy::AI]);
    $reviewer = capabilityUser([RecipePolicy::REVIEW]);
    $admin = app(RecipeAdminService::class);

    // Cities CRUD & conflict
    $city = $admin->createCity(recipeActor($editor), [
        'name' => 'حمص',
        'slug' => 'homs',
        'governorate_id' => 'homs',
        'description' => 'مطبخ حمص',
    ]);
    expect($city->slug)->toBe('homs')
        ->and($admin->listCities(recipeActor($reviewer)))->toHaveCount(1);

    expect(fn () => $admin->createCity(recipeActor($editor), ['name' => 'حمص', 'slug' => 'homs-2']))
        ->toThrow(RecipeActionException::class);
    expect(fn () => $admin->createCity(recipeActor($editor), ['name' => 'حماة', 'slug' => 'homs']))
        ->toThrow(RecipeActionException::class);

    $updatedCity = $admin->updateCity(recipeActor($editor), $city, ['name' => 'حمص العدية', 'slug' => 'homs-city']);
    expect($updatedCity->name)->toBe('حمص العدية')
        ->and($updatedCity->slug)->toBe('homs-city');

    // Tags CRUD & conflict
    $tag = $admin->createTag(recipeActor($editor), ['name' => 'حلويات', 'slug' => 'desserts']);
    expect($tag->slug)->toBe('desserts')
        ->and($admin->listTags(recipeActor($reviewer)))->toHaveCount(1);

    expect(fn () => $admin->createTag(recipeActor($editor), ['name' => 'حلويات', 'slug' => 'sweets']))
        ->toThrow(RecipeActionException::class);

    $updatedTag = $admin->updateTag(recipeActor($editor), $tag, ['name' => 'حلويات شرقية', 'slug' => 'eastern-sweets']);
    expect($updatedTag->name)->toBe('حلويات شرقية');

    // Anonymous authors
    $anon = $admin->createAnonymousAuthor(recipeActor($editor), ['name' => 'أم كريم', 'bio' => 'وصفات ريف دمشق']);
    expect($anon->name)->toBe('أم كريم')
        ->and($admin->listAnonymousAuthors(recipeActor($reviewer)))->toHaveCount(1);

    // Settings read/write (allowed for EDIT or AI, denied for REVIEW only)
    expect(fn () => $admin->updateSettings(recipeActor($reviewer), ['gemini_model' => 'gemini-2.5-pro']))
        ->toThrow(ActionNotAllowed::class);

    $settingsAfterAi = $admin->updateSettings(recipeActor($aiUser), [
        'default_city_id' => $updatedCity->id,
        'gemini_model' => 'gemini-2.5-pro',
        'randomizer_tag_ids' => [$updatedTag->id],
    ]);

    expect($settingsAfterAi)->toBe([
        'default_city_id' => $updatedCity->id,
        'gemini_model' => 'gemini-2.5-pro',
        'randomizer_tag_ids' => [$updatedTag->id],
    ])->and($admin->getSettings(recipeActor($reviewer)))->toBe($settingsAfterAi);

    $deleter = capabilityUser([RecipePolicy::DELETE]);
    $admin->deleteTag(recipeActor($deleter), $updatedTag);
    $admin->deleteCity(recipeActor($deleter), $updatedCity);

    expect(RecipeTag::find($updatedTag->id))->toBeNull()
        ->and(RecipeCity::find($updatedCity->id))->toBeNull();
});

it('handles recipe report submission, listing, triage, and bulk moderation', function (): void {
    $reporter = User::factory()->create();
    $moderator = capabilityUser([RecipePolicy::REVIEW, RecipePolicy::APPROVE, RecipePolicy::DELETE]);

    $recipe = app(RecipeService::class)->create(recipeActor($reporter), validRecipePayload());
    $list = RecipeList::create([
        'user_id' => $reporter->id,
        'name' => 'أكلات رمضانية',
        'slug' => 'ramadan-list',
        'is_public' => true,
        'status' => RecipeList::STATUS_APPROVED,
    ]);

    $reports = app(RecipeReportService::class);

    expect(fn () => $reports->submit(recipeActor($reporter), [
        'reportable_type' => RecipeReport::TARGET_RECIPE,
        'reportable_id' => 999999,
        'type' => RecipeReport::TYPE_CONTENT_ISSUE,
        'message' => 'وصفة غير موجودة',
    ]))->toThrow(RecipeActionException::class);

    $r1 = $reports->submit(recipeActor($reporter), [
        'reportable_type' => RecipeReport::TARGET_RECIPE,
        'reportable_id' => $recipe->id,
        'type' => RecipeReport::TYPE_CONTENT_ISSUE,
        'message' => 'كمية الملح غير مذكورة',
    ]);
    $r2 = $reports->submit(recipeActor($reporter), [
        'reportable_type' => RecipeReport::TARGET_LIST,
        'reportable_id' => $list->id,
        'type' => RecipeReport::TYPE_FEEDBACK,
        'message' => 'قائمة ممتازة وأقترح إضافة الكبة',
    ]);

    expect($r1->status)->toBe(RecipeReport::STATUS_PENDING)
        ->and($reports->userReports(recipeActor($reporter))->total())->toBe(2);

    $queue = $reports->adminList(recipeActor($moderator), [
        'status' => RecipeReport::STATUS_PENDING,
        'type' => RecipeReport::TYPE_CONTENT_ISSUE,
    ]);
    expect($queue->total())->toBe(1)
        ->and($queue->items()[0]->id)->toBe($r1->id);

    $updated = $reports->adminUpdate(recipeActor($moderator), $r1, [
        'status' => RecipeReport::STATUS_FIXED,
        'admin_note' => 'تم التواصل مع الكاتب',
        'admin_reply' => 'شكراً لك، تم تعديل كمية الملح.',
    ]);
    expect($updated->status)->toBe(RecipeReport::STATUS_FIXED)
        ->and($updated->admin_note)->toBe('تم التواصل مع الكاتب')
        ->and($updated->admin_reply)->toBe('شكراً لك، تم تعديل كمية الملح.');

    $bulkRejected = $reports->adminBulk(recipeActor($moderator), [$r2->id], 'mark_rejected');
    expect($bulkRejected)->toBe(['affected' => 1, 'action' => 'mark_rejected'])
        ->and($r2->fresh()->status)->toBe(RecipeReport::STATUS_REJECTED);

    $bulkDeleted = $reports->adminBulk(recipeActor($moderator), [$r1->id, $r2->id], 'delete');
    expect($bulkDeleted)->toBe(['affected' => 2, 'action' => 'delete'])
        ->and(RecipeReport::count())->toBe(0);
});
