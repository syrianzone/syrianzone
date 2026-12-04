<?php

use App\Mcp\Servers\AdminServer;
use App\Mcp\Tools\Public\GetRecipePublicTool;
use App\Mcp\Tools\Public\ListRecipesPublicTool;
use App\Mcp\Tools\Public\RandomRecipePublicTool;
use App\Mcp\Tools\Recipes\ApproveRecipeTool;
use App\Mcp\Tools\Recipes\GetRecipeAdminTool;
use App\Mcp\Tools\Recipes\ListRecipeListsAdminTool;
use App\Mcp\Tools\Recipes\ListRecipeReportsTool;
use App\Mcp\Tools\Recipes\ListRecipesAdminTool;
use App\Mcp\Tools\Recipes\ModerateRecipeListTool;
use App\Mcp\Tools\Recipes\RejectRecipeTool;
use App\Mcp\Tools\Recipes\ResolveRecipeReportTool;
use App\Mcp\Tools\Recipes\UnpublishRecipeTool;
use App\Models\McpToolCall;
use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeRevision;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Account\AccountDeletion;
use App\Services\Account\AccountHub;
use App\Services\Admin\AdminOverview;
use App\Services\Recipes\RecipePresenter;
use App\Support\Agents\TokenIssuer;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

function createIntegrationRecipe(array $attributes = [], array $ingredients = [], array $tags = []): Recipe
{
    static $seq = 1;
    $n = $seq++;

    $recipe = Recipe::create(array_merge([
        'name' => "وصفة متكاملة {$n}",
        'description' => "وصف مختصر للوصفة {$n}",
        'slug' => "integration-recipe-{$n}-".uniqid(),
        'steps' => [['name' => null, 'items' => ['الخطوة الأولى', 'الخطوة الثانية']]],
        'difficulty' => 'متوسطة',
        'servings' => '4 أشخاص',
        'status' => Recipe::STATUS_APPROVED,
        'approved_at' => now(),
    ], $attributes));

    foreach ($ingredients as $index => $ingredient) {
        RecipeIngredientItem::create([
            'recipe_id' => $recipe->id,
            'ingredient_id' => $ingredient->id,
            'amount' => '2',
            'unit' => 'كوب',
            'sort_order' => $index,
        ]);
    }

    if ($tags !== []) {
        $recipe->tags()->sync(collect($tags)->pluck('id')->all());
    }

    return $recipe;
}

describe('AccountHub & AccountDeletion recipes integration', function () {
    it('populates myRecipes, myRecipeLists, myMealPlans, and myRecipeReports via RecipePresenter', function () {
        $user = User::factory()->create(['name' => 'ليلى']);
        $other = User::factory()->create(['name' => 'مستخدم آخر']);

        $city = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $tag = RecipeTag::create(['name' => 'مقبلات', 'slug' => 'appetizers']);

        $recipe = createIntegrationRecipe([
            'user_id' => $user->id,
            'recipe_city_id' => $city->id,
            'name' => 'كبة حلبية',
        ], [], [$tag]);
        createIntegrationRecipe(['user_id' => $other->id, 'name' => 'وصفة أخرى']);

        $list = RecipeList::create([
            'user_id' => $user->id,
            'name' => 'قائمة رمضان',
            'slug' => 'ramadan-list',
            'is_default' => false,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);
        $list->recipes()->attach($recipe->id, ['sort_order' => 1]);
        RecipeList::create([
            'user_id' => $other->id,
            'name' => 'قائمة غريبة',
            'slug' => 'other-list',
            'is_default' => false,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);

        $plan = MealPlan::create([
            'user_id' => $user->id,
            'name' => 'خطة الأسبوع',
            'start_date' => '2026-04-01',
            'end_date' => '2026-04-07',
            'is_public' => false,
        ]);
        MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => '2026-04-01',
            'recipe_id' => $recipe->id,
            'meal_type' => MealPlanEntry::MEAL_LUNCH,
            'is_done' => true,
            'sort_order' => 1,
        ]);
        MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => '2026-04-02',
            'custom_title' => 'سلطة خضراء',
            'meal_type' => MealPlanEntry::MEAL_DINNER,
            'is_done' => false,
            'sort_order' => 2,
        ]);

        $report = RecipeReport::create([
            'user_id' => $user->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'نقص في كمية الملح',
            'status' => RecipeReport::STATUS_FIXED,
            'admin_note' => 'ملاحظة داخلية سرية',
            'admin_reply' => 'تم التعديل',
        ]);

        $lists = app(AccountHub::class)->listsFor($user);
        $presenter = app(RecipePresenter::class);

        expect($lists)->toHaveKeys(['myRecipes', 'myRecipeLists', 'myMealPlans', 'myRecipeReports'])
            ->and($lists['myRecipes'])->toHaveCount(1)
            ->and($lists['myRecipes'][0])->toBe($presenter->summary($recipe->fresh(['city', 'tags', 'user', 'anonymousAuthor'])))
            ->and($lists['myRecipeLists'])->toHaveCount(1)
            ->and($lists['myRecipeLists'][0])->toBe($presenter->recipeList($list->fresh('user')->loadCount('recipes')))
            ->and($lists['myMealPlans'])->toHaveCount(1)
            ->and($lists['myMealPlans'][0])->toBe($presenter->mealPlan(
                $plan->fresh('user')->loadCount([
                    'entries',
                    'entries as done_entries_count' => fn ($q) => $q->where('is_done', true),
                ])
            ))
            ->and($lists['myMealPlans'][0]['entries_count'])->toBe(2)
            ->and($lists['myMealPlans'][0]['done_count'])->toBe(1)
            ->and($lists['myRecipeReports'])->toHaveCount(1)
            ->and($lists['myRecipeReports'][0])->toBe($presenter->report($report->fresh(['user', 'recipe', 'recipeList']), includeAdminNote: false))
            ->and($lists['myRecipeReports'][0]['admin_note'])->toBeNull();
    });

    it('purges private lists, private meal plans, reports, and personal drafts while preserving approved recipes as erased user', function () {
        Storage::fake('public');
        config()->set('filesystems.media_disk', 'public');

        $user = User::factory()->create(['name' => 'سارة']);

        $approvedRecipe = createIntegrationRecipe([
            'user_id' => $user->id,
            'name' => 'محشي كوسا',
            'status' => Recipe::STATUS_APPROVED,
        ]);

        Storage::disk('public')->put('recipes/draft-photo_display.webp', 'img');
        Storage::disk('public')->put('recipes/draft-photo_thumb.webp', 'thumb');
        $draftRecipe = createIntegrationRecipe([
            'user_id' => $user->id,
            'name' => 'مسودة شخصية',
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
            'image_path' => 'recipes/draft-photo_display.webp',
            'image_thumb_path' => 'recipes/draft-photo_thumb.webp',
        ]);

        $privateList = RecipeList::create([
            'user_id' => $user->id,
            'name' => 'مفضلة خاصة',
            'slug' => 'favorites',
            'is_default' => true,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);
        $publicList = RecipeList::create([
            'user_id' => $user->id,
            'name' => 'قائمة منشورة',
            'slug' => 'public-list',
            'is_default' => false,
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);

        $privatePlan = MealPlan::create([
            'user_id' => $user->id,
            'name' => 'خطة خاصة',
            'start_date' => '2026-04-01',
            'end_date' => '2026-04-03',
            'is_public' => false,
        ]);
        $publicPlan = MealPlan::create([
            'user_id' => $user->id,
            'name' => 'خطة منشورة',
            'start_date' => '2026-04-01',
            'end_date' => '2026-04-03',
            'is_public' => true,
        ]);

        $report = RecipeReport::create([
            'user_id' => $user->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $approvedRecipe->id,
            'type' => RecipeReport::TYPE_FEEDBACK,
            'message' => 'وصفة ممتازة',
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        $deletion = app(AccountDeletion::class);
        $deletion->deleteOwn($user);

        $this->travel(AccountDeletion::GRACE_DAYS + 1)->days();
        expect($deletion->purge($user->fresh()))->toBeTrue();

        expect(RecipeList::find($privateList->id))->toBeNull()
            ->and(RecipeList::find($publicList->id))->not->toBeNull()
            ->and(MealPlan::find($privatePlan->id))->toBeNull()
            ->and(MealPlan::find($publicPlan->id))->not->toBeNull()
            ->and(RecipeReport::find($report->id))->toBeNull()
            ->and(Recipe::find($draftRecipe->id))->toBeNull()
            ->and(Storage::disk('public')->exists('recipes/draft-photo_display.webp'))->toBeFalse()
            ->and(Storage::disk('public')->exists('recipes/draft-photo_thumb.webp'))->toBeFalse();

        $keptRecipe = $approvedRecipe->fresh(['user']);
        expect($keptRecipe)->not->toBeNull()
            ->and($keptRecipe->status)->toBe(Recipe::STATUS_APPROVED)
            ->and($keptRecipe->authorName())->toBe(AccountDeletion::ERASED_NAME)
            ->and(app(RecipePresenter::class)->summary($keptRecipe)['author_name'])->toBe(AccountDeletion::ERASED_NAME);
    });
});

describe('AdminOverview & R2 asset allowlist', function () {
    it('computes pending recipes count for recipes capability holders and omits it otherwise', function () {
        $author = User::factory()->create();
        $recipesReviewer = capabilityUser([PermissionCatalogue::RECIPES_REVIEW]);
        $placesReviewer = capabilityUser([PermissionCatalogue::PLACES_REVIEW]);

        $pendingRecipe = createIntegrationRecipe([
            'user_id' => $author->id,
            'status' => Recipe::STATUS_PENDING,
            'approved_at' => null,
        ]);
        $needsReapproval = createIntegrationRecipe([
            'user_id' => $author->id,
            'status' => Recipe::STATUS_APPROVED,
            'needs_reapproval' => true,
        ]);
        // Draft/clean approved/rejected should NOT count toward pending.
        createIntegrationRecipe([
            'user_id' => $author->id,
            'status' => Recipe::STATUS_APPROVED,
            'needs_reapproval' => false,
        ]);
        createIntegrationRecipe([
            'user_id' => $author->id,
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);

        RecipeReport::create([
            'user_id' => $author->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $needsReapproval->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'تفصيل ناقص',
            'status' => RecipeReport::STATUS_PENDING,
        ]);
        RecipeReport::create([
            'user_id' => $author->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $needsReapproval->id,
            'type' => RecipeReport::TYPE_FEEDBACK,
            'message' => 'تم الحل',
            'status' => RecipeReport::STATUS_FIXED,
        ]);

        RecipeList::create([
            'user_id' => $author->id,
            'name' => 'قائمة بانتظار المراجعة',
            'slug' => 'review-list',
            'is_default' => false,
            'is_public' => false,
            'status' => RecipeList::STATUS_REVIEW,
        ]);
        RecipeList::create([
            'user_id' => $author->id,
            'name' => 'قائمة مسودة',
            'slug' => 'draft-list',
            'is_default' => false,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);

        $overview = app(AdminOverview::class);

        $forRecipes = $overview->pendingCountsFor($recipesReviewer);
        $forPlaces = $overview->pendingCountsFor($placesReviewer);

        expect($forRecipes)->toHaveKey('recipes')
            ->and($forRecipes['recipes'])->toBe(4) // 1 pending + 1 needs_reapproval + 1 pending report + 1 review list
            ->and($forPlaces)->not->toHaveKey('recipes')
            ->and($pendingRecipe->id)->toBeInt();
    });

    it('allows uploading and deleting hosted assets inside the recipes folder', function () {
        Storage::fake('r2');
        $staff = capabilityUser(PermissionCatalogue::ASSETS_MANAGE);

        $upload = $this->actingAs($staff)->post('/api/v1/admin/assets/upload', [
            'file' => UploadedFile::fake()->image('dish.png', 40, 40),
            'folder' => 'recipes',
        ], ['Accept' => 'application/json'])->assertCreated();

        $path = $upload->json('data.path');
        expect($path)->toStartWith('recipes/')->toEndWith('.png');
        Storage::disk('r2')->assertExists($path);

        $this->actingAs($staff)
            ->deleteJson('/api/v1/admin/assets/delete', ['path' => $path])
            ->assertNoContent();
        Storage::disk('r2')->assertMissing($path);
    });
});

describe('Public Recipes MCP tools', function () {
    it('discovers public recipe tools on /mcp/public and browses, reads, and randomizes without auditing', function () {
        $city = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $tag = RecipeTag::create(['name' => 'رئيسي', 'slug' => 'main']);
        $ingredient = RecipeIngredient::create(['name' => 'برغل', 'normalized_name' => 'برغل']);

        $r1 = createIntegrationRecipe([
            'name' => 'تبولة دمشقية',
            'slug' => 'tabbouleh-damascus',
            'recipe_city_id' => $city->id,
            'difficulty' => 'سهلة',
        ], [$ingredient], [$tag]);

        $r2 = createIntegrationRecipe([
            'name' => 'كبة نية',
            'slug' => 'kibbeh-nayyeh',
            'recipe_city_id' => $city->id,
            'difficulty' => 'متوسطة',
        ]);

        // Unapproved recipe must never appear on public MCP tools.
        createIntegrationRecipe([
            'name' => 'وصفة معلقة',
            'slug' => 'pending-secret',
            'status' => Recipe::STATUS_PENDING,
            'approved_at' => null,
        ]);

        $listResponse = callTool(ListRecipesPublicTool::class, [
            'city' => 'damascus',
            'difficulty' => 'سهلة',
            'ingredient' => 'برغل',
            'tag' => 'main',
            'per_page' => 1,
            'page' => 1,
        ]);
        $listPayload = toolPayload($listResponse);

        expect($listPayload['total'])->toBe(1)
            ->and($listPayload['per_page'])->toBe(1)
            ->and($listPayload['current_page'])->toBe(1)
            ->and($listPayload['recipes'][0]['slug'])->toBe('tabbouleh-damascus');

        // Page 2 pagination check across all approved recipes.
        $pageTwo = toolPayload(callTool(ListRecipesPublicTool::class, [
            'sort' => 'name',
            'per_page' => 1,
            'page' => 2,
        ]));
        expect($pageTwo['current_page'])->toBe(2)
            ->and($pageTwo['last_page'])->toBe(2)
            ->and($pageTwo['total'])->toBe(2);

        // GetRecipePublicTool
        $detail = toolPayload(callTool(GetRecipePublicTool::class, ['slug' => 'tabbouleh-damascus']));
        expect($detail['id'])->toBe($r1->id)
            ->and($detail['ingredient_groups'][0]['items'][0]['name'])->toBe('برغل')
            ->and($detail['step_groups'][0]['items'])->toHaveCount(2);

        $missing = callTool(GetRecipePublicTool::class, ['slug' => 'pending-secret']);
        expect($missing->isError())->toBeTrue()
            ->and(toolText($missing))->toContain('was not found');

        // RandomRecipePublicTool
        $picked = toolPayload(callTool(RandomRecipePublicTool::class, [
            'city' => 'damascus',
            'exclude_recipe_ids' => [$r1->id],
        ]));
        expect($picked['pool_count'])->toBe(1)
            ->and($picked['recipe']['id'])->toBe($r2->id);

        $emptyPick = toolPayload(callTool(RandomRecipePublicTool::class, [
            'city' => 'damascus',
            'exclude_recipe_ids' => [$r1->id, $r2->id],
        ]));
        expect($emptyPick['pool_count'])->toBe(0)
            ->and($emptyPick['recipe'])->toBeNull();

        // Zero audit rows for public tools.
        expect(McpToolCall::count())->toBe(0);

        // Public MCP endpoint lists all 3 recipe tools.
        $discovery = $this->postJson('/mcp/public', [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => 'tools/list',
        ])->assertOk();
        $publicToolNames = collect($discovery->json('result.tools'))->pluck('name');
        expect($publicToolNames)->toContain('list-recipes', 'get-recipe', 'random-recipe');
    });
});

describe('Admin Recipes MCP tools', function () {
    it('gates recipe admin tools by capabilities and exposes them on AdminServer', function () {
        $noRecipeAccess = capabilityUser([PermissionCatalogue::PLACES_REVIEW]);
        $noRecipeToken = app(TokenIssuer::class)->issue($noRecipeAccess, 'places', [PermissionCatalogue::PLACES_REVIEW])['token']->plainTextToken;

        expect(mcpToolNames($noRecipeToken))->not->toContain('list-recipes-admin', 'get-recipe-admin', 'list-recipe-reports', 'list-recipe-lists')
            ->and(mcpSearchToolNames($noRecipeToken, 'approve recipe'))->not->toContain('approve-recipe', 'reject-recipe', 'unpublish-recipe', 'resolve-recipe-report', 'moderate-recipe-list');

        app('auth')->forgetGuards();

        $reviewOnly = capabilityUser([PermissionCatalogue::RECIPES_REVIEW]);
        $reviewToken = app(TokenIssuer::class)->issue($reviewOnly, 'reviewer', [PermissionCatalogue::RECIPES_REVIEW])['token']->plainTextToken;

        expect(mcpToolNames($reviewToken))->toContain('list-recipes-admin', 'get-recipe-admin', 'list-recipe-reports', 'list-recipe-lists')
            ->and(mcpSearchToolNames($reviewToken, 'approve recipe'))->not->toContain('approve-recipe', 'reject-recipe', 'unpublish-recipe');

        app('auth')->forgetGuards();

        $approver = capabilityUser([PermissionCatalogue::RECIPES_REVIEW, PermissionCatalogue::RECIPES_APPROVE]);
        $approveToken = app(TokenIssuer::class)->issue($approver, 'approver', [PermissionCatalogue::RECIPES_REVIEW, PermissionCatalogue::RECIPES_APPROVE])['token']->plainTextToken;

        expect(mcpToolNames($approveToken))->toContain('list-recipes-admin', 'get-recipe-admin', 'list-recipe-reports', 'list-recipe-lists')
            ->and(mcpSearchToolNames($approveToken, 'recipe'))->toContain(
                'approve-recipe',
                'reject-recipe',
                'unpublish-recipe',
                'resolve-recipe-report',
                'moderate-recipe-list',
            );
    });

    it('refuses write tools for review-only tokens and records denied audit rows', function () {
        $reviewer = capabilityUser([PermissionCatalogue::RECIPES_REVIEW]);
        agentToken($reviewer, [PermissionCatalogue::RECIPES_REVIEW]);

        $pending = createIntegrationRecipe([
            'status' => Recipe::STATUS_PENDING,
            'approved_at' => null,
        ]);

        $response = callTool(ApproveRecipeTool::class, ['recipe_id' => $pending->id]);

        expect($response->isError())->toBeTrue()
            ->and(toolText($response))->toContain('Permission denied')
            ->and($pending->fresh()->status)->toBe(Recipe::STATUS_PENDING);

        $audit = McpToolCall::query()->latest('id')->first();
        expect($audit)->not->toBeNull()
            ->and($audit->tool)->toBe('approve-recipe')
            ->and($audit->outcome)->toBe('denied');
    });

    it('reads, moderates recipes, triages reports, moderates lists, and logs McpToolCall audit rows', function () {
        $author = User::factory()->create(['name' => 'أحمد']);
        $city = RecipeCity::create(['name' => 'حمص', 'slug' => 'homs']);
        $tag = RecipeTag::create(['name' => 'شامي', 'slug' => 'shami']);

        $pending = createIntegrationRecipe([
            'user_id' => $author->id,
            'name' => 'شيش برك حمصي',
            'recipe_city_id' => $city->id,
            'status' => Recipe::STATUS_PENDING,
            'approved_at' => null,
        ], [], [$tag]);

        $editedApproved = createIntegrationRecipe([
            'user_id' => $author->id,
            'name' => 'حراق أصبعو معدل',
            'status' => Recipe::STATUS_APPROVED,
            'needs_reapproval' => true,
        ]);
        RecipeRevision::create([
            'recipe_id' => $editedApproved->id,
            'user_id' => $author->id,
            'content' => ['name' => 'حراق أصبعو'],
            'change_summary' => 'تحديث الوصفة',
        ]);

        $report = RecipeReport::create([
            'user_id' => $author->id,
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $editedApproved->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'الوقت غير دقيق',
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        $defaultList = RecipeList::create([
            'user_id' => $author->id,
            'name' => 'المفضلة',
            'slug' => 'favorites',
            'is_default' => true,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);
        $reviewList = RecipeList::create([
            'user_id' => $author->id,
            'name' => 'أطباق التراث',
            'slug' => 'heritage-dishes',
            'is_default' => false,
            'is_public' => false,
            'status' => RecipeList::STATUS_REVIEW,
        ]);

        $moderator = capabilityUser([PermissionCatalogue::RECIPES_REVIEW, PermissionCatalogue::RECIPES_APPROVE]);
        $token = agentToken($moderator, [PermissionCatalogue::RECIPES_REVIEW, PermissionCatalogue::RECIPES_APPROVE]);

        // List & Get recipes
        $listed = toolPayload(callTool(ListRecipesAdminTool::class, [
            'status' => 'needs_reapproval',
            'q' => 'حراق',
        ]));
        expect($listed['total'])->toBe(1)
            ->and($listed['recipes'][0]['id'])->toBe($editedApproved->id)
            ->and($listed['recipes'][0]['revisions_count'])->toBe(1)
            ->and($listed['recipes'][0]['reports_count'])->toBe(1);

        $got = toolPayload(callTool(GetRecipeAdminTool::class, ['recipe_id' => $editedApproved->id]));
        expect($got['recipe']['id'])->toBe($editedApproved->id)
            ->and($got['recipe']['revisions_count'])->toBe(1);

        // Missing id returns domain error with hint and audits outcome=error.
        $missing = callTool(GetRecipeAdminTool::class, ['recipe_id' => 999999]);
        expect($missing->isError())->toBeTrue()
            ->and(toolText($missing))->toContain('list');

        // Approve pending recipe & clear needs_reapproval
        $approved = toolPayload(callTool(ApproveRecipeTool::class, ['recipe_id' => $pending->id]));
        expect($approved['status'])->toBe(Recipe::STATUS_APPROVED)
            ->and($pending->fresh()->status)->toBe(Recipe::STATUS_APPROVED)
            ->and($pending->fresh()->approved_by)->toBe($moderator->id);

        $reapproved = toolPayload(callTool(ApproveRecipeTool::class, ['recipe_id' => $editedApproved->id]));
        expect($reapproved['recipe']['needs_reapproval'])->toBeFalse()
            ->and($editedApproved->fresh()->needs_reapproval)->toBeFalse();

        // Unpublish recipe
        $unpublished = toolPayload(callTool(UnpublishRecipeTool::class, ['recipe_id' => $pending->id]));
        expect($unpublished['status'])->toBe(Recipe::STATUS_UNPUBLISHED)
            ->and($pending->fresh()->status)->toBe(Recipe::STATUS_UNPUBLISHED);

        // Reject recipe
        $rejected = toolPayload(callTool(RejectRecipeTool::class, [
            'recipe_id' => $pending->id,
            'reason' => 'المقادير غير مكتملة، يرجى إضافة الكميات.',
        ]));
        expect($rejected['status'])->toBe(Recipe::STATUS_REJECTED)
            ->and($pending->fresh()->rejection_reason)->toBe('المقادير غير مكتملة، يرجى إضافة الكميات.');

        // List & Resolve report
        $reports = toolPayload(callTool(ListRecipeReportsTool::class, [
            'status' => RecipeReport::STATUS_PENDING,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
        ]));
        expect($reports['total'])->toBe(1)
            ->and($reports['reports'][0]['id'])->toBe($report->id);

        $resolved = toolPayload(callTool(ResolveRecipeReportTool::class, [
            'report_id' => $report->id,
            'status' => RecipeReport::STATUS_FIXED,
            'admin_note' => 'تمت مراجعة الوقت',
            'admin_reply' => 'شكراً لتنبيهنا، تم التحديث.',
        ]));
        expect($resolved['report']['status'])->toBe(RecipeReport::STATUS_FIXED)
            ->and($resolved['report']['admin_note'])->toBe('تمت مراجعة الوقت')
            ->and($resolved['report']['admin_reply'])->toBe('شكراً لتنبيهنا، تم التحديث.');

        // List & Moderate recipe lists
        $lists = toolPayload(callTool(ListRecipeListsAdminTool::class, [
            'status' => RecipeList::STATUS_REVIEW,
            'q' => 'التراث',
        ]));
        expect($lists['total'])->toBe(1)
            ->and($lists['lists'][0]['id'])->toBe($reviewList->id);

        $approvedList = toolPayload(callTool(ModerateRecipeListTool::class, [
            'list_id' => $reviewList->id,
            'action' => 'approve',
        ]));
        expect($approvedList['list']['status'])->toBe(RecipeList::STATUS_APPROVED)
            ->and($approvedList['list']['is_public'])->toBeTrue();

        $rejectedList = toolPayload(callTool(ModerateRecipeListTool::class, [
            'list_id' => $reviewList->id,
            'action' => 'reject',
        ]));
        expect($rejectedList['list']['status'])->toBe(RecipeList::STATUS_REJECTED)
            ->and($rejectedList['list']['is_public'])->toBeFalse();

        // Default favorites list cannot be approved for public listing.
        $defaultRefused = callTool(ModerateRecipeListTool::class, [
            'list_id' => $defaultList->id,
            'action' => 'approve',
        ]);
        expect($defaultRefused->isError())->toBeTrue();

        // Real JSON-RPC execute_tools round-trip through AdminServer.
        app('auth')->forgetGuards();
        $plain = app(TokenIssuer::class)->issue($moderator, 'rpc-agent', [
            PermissionCatalogue::RECIPES_REVIEW,
            PermissionCatalogue::RECIPES_APPROVE,
        ])['token']->plainTextToken;

        $rpcResult = mcpExecuteTool($plain, 'approve-recipe', ['recipe_id' => $pending->id]);
        expect($rpcResult['ok'] ?? false)->toBeTrue()
            ->and($rpcResult['results'][0]['isError'] ?? true)->toBeFalse()
            ->and($rpcResult['results'][0]['structuredContent']['status'] ?? null)->toBe(Recipe::STATUS_APPROVED)
            ->and($pending->fresh()->status)->toBe(Recipe::STATUS_APPROVED);

        // Verify McpToolCall audit rows were written for ok and error outcomes.
        expect(McpToolCall::where('tool', 'approve-recipe')->where('outcome', 'ok')->exists())->toBeTrue()
            ->and(McpToolCall::where('tool', 'reject-recipe')->where('outcome', 'ok')->exists())->toBeTrue()
            ->and(McpToolCall::where('tool', 'resolve-recipe-report')->where('outcome', 'ok')->exists())->toBeTrue()
            ->and(McpToolCall::where('tool', 'moderate-recipe-list')->where('outcome', 'ok')->exists())->toBeTrue()
            ->and(McpToolCall::where('tool', 'get-recipe-admin')->where('outcome', 'error')->exists())->toBeTrue()
            ->and(McpToolCall::where('token_id', $token->id)->exists())->toBeTrue();
    });
});
