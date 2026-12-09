<?php

declare(strict_types=1);

use App\Mcp\Tools\Recipes\ApproveRecipeTool;
use App\Mcp\Tools\Recipes\ListRecipeListsAdminTool;
use App\Mcp\Tools\Recipes\ModerateRecipeListTool;
use App\Mcp\Tools\Recipes\ResolveRecipeReportTool;
use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Recipes\RecipeBulkImportService;
use App\Services\Recipes\SafeRemoteImageFetcher;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

function greptileStaff(array $permissions): User
{
    return User::factory()->create([
        'role' => 'user',
        'permissions' => $permissions,
    ]);
}

function greptileRecipe(array $overrides = []): Recipe
{
    return Recipe::create(array_merge([
        'name' => 'وصفة اختبار',
        'description' => 'وصف عام للوصفة.',
        'slug' => 'recipe-'.uniqid(),
        'steps' => [['name' => null, 'items' => ['خطوة أولى']]],
        'difficulty' => 'متوسطة',
        'status' => Recipe::STATUS_APPROVED,
        'approved_at' => now(),
    ], $overrides));
}

describe('Greptile PR #332 security & correctness regressions', function (): void {
    it('#1 hides contributor name on anonymous recipes even when anonymous_author_id is null', function (): void {
        $contributor = User::factory()->create(['name' => 'اسم سري للغاية']);

        $created = $this->actingAs($contributor)->postJson('/api/v1/recipes', [
            'name' => 'وصفة مجهولة',
            'difficulty' => 'سهلة',
            'is_anonymous' => true,
            'steps' => [['name' => null, 'items' => ['تُطهى على نار هادئة.']]],
        ])->assertCreated();

        expect($created->json('data.is_anonymous'))->toBeTrue()
            ->and($created->json('data.author_name'))->toBe('مجهول')
            ->and($created->json('data.author_id'))->toBeNull()
            ->and($created->json('data.author_avatar_url'))->toBeNull();

        $recipe = Recipe::findOrFail($created->json('data.id'));
        $recipe->update(['status' => Recipe::STATUS_APPROVED, 'approved_at' => now()]);

        $publicShow = $this->getJson("/api/v1/recipes/{$recipe->slug}")->assertOk();
        expect($publicShow->json('data.author_name'))->toBe('مجهول')
            ->and($publicShow->json('data.author_id'))->toBeNull();

        // Editorial anonymous author still shows its editorial pseudonym when assigned.
        $editorial = RecipeAnonymousAuthor::create(['name' => 'مطبخ ستي']);
        $recipe->update(['anonymous_author_id' => $editorial->id]);
        $recipe->refresh()->load('anonymousAuthor');
        expect($recipe->authorName())->toBe('مطبخ ستي');
    });

    it('#2 enforces RecipePolicy::canView on saved recipes inside lists and meal plans', function (): void {
        $author = User::factory()->create();
        $saver = User::factory()->create();

        $recipe = greptileRecipe([
            'user_id' => $author->id,
            'name' => 'وصفة منشورة مؤقتاً',
            'description' => 'وصف عام أصلي',
        ]);

        // Saver saves the published recipe to both a list and a meal plan.
        $list = RecipeList::create([
            'user_id' => $saver->id,
            'name' => 'قائمتي',
            'slug' => 'my-list-privacy',
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);
        $list->recipes()->attach($recipe->id, ['sort_order' => 0]);

        $plan = MealPlan::create([
            'user_id' => $saver->id,
            'name' => 'خطتي',
            'slug' => 'my-plan-privacy',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-03',
            'is_public' => false,
        ]);
        $entry = MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => '2026-12-01',
            'recipe_id' => $recipe->id,
            'meal_type' => MealPlanEntry::MEAL_MAIN,
        ]);

        // Author unpublishes and edits the recipe with private notes.
        $recipe->update([
            'status' => Recipe::STATUS_UNPUBLISHED,
            'description' => 'مسودة خاصة سرية لا يجوز لغير المؤلف رؤيتها',
        ]);

        // Saver's list view and my-lists count must NOT leak the unpublished recipe.
        $listShow = $this->actingAs($saver)->getJson("/api/v1/recipe-lists/{$list->id}")->assertOk();
        expect($listShow->json('included.recipes'))->toBe([])
            ->and($listShow->json('data.recipes_count'))->toBe(0);

        $myLists = $this->actingAs($saver)->getJson('/api/v1/me/recipe-lists')->assertOk();
        $foundList = collect($myLists->json('data'))->firstWhere('id', $list->id);
        expect($foundList['recipes_count'])->toBe(0)
            ->and($foundList['recipe_ids'])->toBe([]);

        // Saver's meal plan view must NOT leak the unpublished recipe details.
        $planShow = $this->actingAs($saver)->getJson("/api/v1/meal-plans/{$plan->id}")->assertOk();
        expect($planShow->json('included.entries.0.id'))->toBe($entry->id)
            ->and($planShow->json('included.entries.0.recipe'))->toBeNull();

        // Toggling the entry must also keep the private recipe hidden.
        $toggled = $this->actingAs($saver)
            ->postJson("/api/v1/meal-plans/{$plan->id}/entries/{$entry->id}/toggle")
            ->assertOk();
        expect($toggled->json('data.recipe'))->toBeNull();

        // Author's own unpublished recipe saved in their own list remains visible to them.
        $authorList = RecipeList::create([
            'user_id' => $author->id,
            'name' => 'قائمة المؤلف',
            'slug' => 'author-own-list',
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);
        $authorList->recipes()->attach($recipe->id, ['sort_order' => 0]);
        $authorListShow = $this->actingAs($author)->getJson("/api/v1/recipe-lists/{$authorList->id}")->assertOk();
        expect($authorListShow->json('included.recipes'))->toHaveCount(1);
    });

    it('#3 rejects stale single and bulk approvals when a contributor edits after review opened', function (): void {
        $contributor = User::factory()->create();
        $moderator = greptileStaff([PermissionCatalogue::RECIPES_REVIEW, PermissionCatalogue::RECIPES_APPROVE]);

        $recipe = greptileRecipe([
            'user_id' => $contributor->id,
            'status' => Recipe::STATUS_APPROVED,
            'needs_reapproval' => true,
        ]);
        $recipe->forceFill(['updated_at' => now()->subMinutes(5)])->save(['timestamps' => false]);
        $recipe->refresh();
        $seenUpdatedAt = $recipe->updated_at->toIso8601String();

        // Contributor edits the recipe after moderator loaded it.
        $recipe->forceFill(['name' => 'تعديل غير مراجع', 'updated_at' => now()])->save(['timestamps' => false]);

        // Single approval with stale timestamp fails with 409 and keeps needs_reapproval=true.
        $this->actingAs($moderator)
            ->postJson("/api/v1/admin/recipes/{$recipe->id}/approve", [
                'expected_updated_at' => $seenUpdatedAt,
            ])
            ->assertStatus(409);

        expect($recipe->fresh()->needs_reapproval)->toBeTrue();

        // Bulk approval with stale expected_versions also fails with 409 and leaves untouched.
        $this->actingAs($moderator)
            ->postJson('/api/v1/admin/recipes/bulk', [
                'ids' => [$recipe->id],
                'action' => 'approve',
                'expected_versions' => [
                    ['id' => $recipe->id, 'updated_at' => $seenUpdatedAt],
                ],
            ])
            ->assertStatus(409);

        expect($recipe->fresh()->needs_reapproval)->toBeTrue();

        // Approving with the fresh timestamp succeeds.
        $freshUpdatedAt = $recipe->fresh()->updated_at->toIso8601String();
        $this->actingAs($moderator)
            ->postJson("/api/v1/admin/recipes/{$recipe->id}/approve", [
                'expected_updated_at' => $freshUpdatedAt,
            ])
            ->assertOk();

        expect($recipe->fresh()->needs_reapproval)->toBeFalse();
    });

    it('#4 clears empty tag_ids, ingredients, and time_needed during multipart photo updates', function (): void {
        Storage::fake('public');
        $author = User::factory()->create();
        $tag = RecipeTag::create(['name' => 'غداء', 'slug' => 'lunch-clear-test']);

        $recipe = greptileRecipe([
            'user_id' => $author->id,
            'time_needed' => [['label' => 'الوقت الكلي', 'value' => '30 دقيقة']],
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);
        $recipe->tags()->sync([$tag->id]);

        $response = $this->actingAs($author)->post("/api/v1/recipes/{$recipe->id}", [
            '_method' => 'PUT',
            'name' => $recipe->name,
            'difficulty' => $recipe->difficulty,
            'tag_ids' => '[]',
            'ingredients' => '[]',
            'time_needed' => '[]',
            'image' => UploadedFile::fake()->image('dish.jpg', 400, 300),
        ], ['Accept' => 'application/json'])->assertOk();

        expect($response->json('data.tags'))->toBe([])
            ->and($response->json('data.ingredient_groups'))->toBe([])
            ->and($response->json('data.time_needed'))->toBe([]);
    });

    it('#6 refuses meal plan date range edits that orphan meals unless prune_out_of_range is explicitly true', function (): void {
        $owner = User::factory()->create();
        $plan = MealPlan::create([
            'user_id' => $owner->id,
            'name' => 'خطة أسبوع',
            'slug' => 'range-check-plan',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-07',
            'is_public' => false,
        ]);
        $inside = MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => '2026-12-02',
            'custom_title' => 'وجبة داخل النطاق',
            'meal_type' => MealPlanEntry::MEAL_MAIN,
        ]);
        $outside = MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => '2026-12-07',
            'custom_title' => 'وجبة ستصبح مخفية',
            'meal_type' => MealPlanEntry::MEAL_MAIN,
        ]);

        // Without prune_out_of_range, shortening end_date rejects with 409.
        $this->actingAs($owner)
            ->putJson("/api/v1/meal-plans/{$plan->id}", [
                'start_date' => '2026-12-01',
                'end_date' => '2026-12-04',
            ])
            ->assertStatus(409);

        expect(MealPlanEntry::find($outside->id))->not->toBeNull();

        // With explicit prune_out_of_range = true, removes out-of-range meals and updates dates.
        $this->actingAs($owner)
            ->putJson("/api/v1/meal-plans/{$plan->id}", [
                'start_date' => '2026-12-01',
                'end_date' => '2026-12-04',
                'prune_out_of_range' => true,
            ])
            ->assertOk();

        expect(MealPlanEntry::find($inside->id))->not->toBeNull()
            ->and(MealPlanEntry::find($outside->id))->toBeNull()
            ->and($plan->fresh()->end_date->toDateString())->toBe('2026-12-04');
    });

    it('#7 allows MCP list-recipe-lists to advance beyond page 1 explicitly', function (): void {
        $reviewer = greptileStaff([PermissionCatalogue::RECIPES_REVIEW]);
        agentToken($reviewer, [PermissionCatalogue::RECIPES_REVIEW]);
        $owner = User::factory()->create();

        for ($i = 1; $i <= 3; $i++) {
            RecipeList::create([
                'user_id' => $owner->id,
                'name' => "قائمة رقم {$i}",
                'slug' => "list-page-{$i}",
                'is_public' => false,
                'status' => RecipeList::STATUS_REVIEW,
            ]);
        }

        $page2 = toolPayload(callTool(ListRecipeListsAdminTool::class, [
            'per_page' => 2,
            'page' => 2,
        ]));
        expect($page2['current_page'])->toBe(2)
            ->and($page2['last_page'])->toBe(2)
            ->and($page2['total'])->toBe(3)
            ->and($page2['lists'])->toHaveCount(1);
    });

    it('#8 allows approval-only MCP tokens to moderate recipe lists and resolve reports without recipes.review', function (): void {
        $approverOnly = greptileStaff([PermissionCatalogue::RECIPES_APPROVE]);
        agentToken($approverOnly, [PermissionCatalogue::RECIPES_APPROVE]);
        $owner = User::factory()->create();
        $recipe = greptileRecipe(['user_id' => $owner->id]);

        $list = RecipeList::create([
            'user_id' => $owner->id,
            'name' => 'قائمة بانتظار النشر',
            'slug' => 'approve-only-mcp-list',
            'is_public' => false,
            'status' => RecipeList::STATUS_REVIEW,
        ]);

        $report = RecipeReport::create([
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'user_id' => $owner->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'بحاجة لتوضيح الخطوة الثانية.',
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        $approvedList = toolPayload(callTool(ModerateRecipeListTool::class, [
            'list_id' => $list->id,
            'action' => 'approve',
        ]));
        expect($approvedList['list']['status'])->toBe(RecipeList::STATUS_APPROVED)
            ->and($list->fresh()->status)->toBe(RecipeList::STATUS_APPROVED);

        $resolvedReport = toolPayload(callTool(ResolveRecipeReportTool::class, [
            'report_id' => $report->id,
            'status' => RecipeReport::STATUS_FIXED,
            'admin_reply' => 'تم التحديث',
        ]));
        expect($resolvedReport['report']['status'])->toBe(RecipeReport::STATUS_FIXED)
            ->and($report->fresh()->status)->toBe(RecipeReport::STATUS_FIXED);

        // ApproveRecipeTool also enforces expected_updated_at when passed.
        $recipe->update(['needs_reapproval' => true]);
        $staleAttempt = callTool(ApproveRecipeTool::class, [
            'recipe_id' => $recipe->id,
            'expected_updated_at' => now()->subHour()->toIso8601String(),
        ]);
        expect($staleAttempt->isError())->toBeTrue()
            ->and($recipe->fresh()->needs_reapproval)->toBeTrue();
    });

    it('#9 allows delete-only staff to bulk delete recipes, lists, and reports while still refusing bulk approve', function (): void {
        $deleter = greptileStaff([PermissionCatalogue::RECIPES_REVIEW, PermissionCatalogue::RECIPES_DELETE]);
        $owner = User::factory()->create();

        $recipe = greptileRecipe(['user_id' => $owner->id, 'status' => Recipe::STATUS_PENDING, 'approved_at' => null]);
        $list = RecipeList::create([
            'user_id' => $owner->id,
            'name' => 'قائمة للحذف',
            'slug' => 'bulk-delete-list',
            'is_public' => false,
            'status' => RecipeList::STATUS_REVIEW,
        ]);
        $report = RecipeReport::create([
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'user_id' => $owner->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'بلاغ للحذف الجماعي.',
            'status' => RecipeReport::STATUS_PENDING,
        ]);

        // Bulk approve still refused (403).
        $this->actingAs($deleter)
            ->postJson('/api/v1/admin/recipes/bulk', ['ids' => [$recipe->id], 'action' => 'approve'])
            ->assertForbidden();

        // Bulk delete succeeds on reports, lists, and recipes!
        $this->actingAs($deleter)
            ->postJson('/api/v1/admin/recipes/reports/bulk', ['ids' => [$report->id], 'action' => 'delete'])
            ->assertOk();
        $this->actingAs($deleter)
            ->postJson('/api/v1/admin/recipes/lists/bulk', ['ids' => [$list->id], 'action' => 'delete'])
            ->assertOk();
        $this->actingAs($deleter)
            ->postJson('/api/v1/admin/recipes/bulk', ['ids' => [$recipe->id], 'action' => 'delete'])
            ->assertOk();

        expect(RecipeReport::find($report->id))->toBeNull()
            ->and(RecipeList::find($list->id))->toBeNull()
            ->and(Recipe::find($recipe->id))->toBeNull();
    });

    it('#10 includes anonymous_author_id in detail response and allows editors to clear it to null', function (): void {
        $editor = greptileStaff([PermissionCatalogue::RECIPES_EDIT, PermissionCatalogue::RECIPES_REVIEW]);
        $editorial = RecipeAnonymousAuthor::create(['name' => 'مطبخ دمشقي قديم']);

        $recipe = greptileRecipe([
            'is_anonymous' => true,
            'anonymous_author_id' => $editorial->id,
        ]);

        $detail = $this->actingAs($editor)->getJson("/api/v1/recipes/{$recipe->slug}")->assertOk();
        expect($detail->json('data.anonymous_author_id'))->toBe($editorial->id);

        $cleared = $this->actingAs($editor)->putJson("/api/v1/recipes/{$recipe->id}", [
            'anonymous_author_id' => null,
        ])->assertOk();

        expect($cleared->json('data.anonymous_author_id'))->toBeNull()
            ->and($recipe->fresh()->anonymous_author_id)->toBeNull();
    });

    it('#11 cleans up stored bulk-import images when the DB transaction fails', function (): void {
        Storage::fake('public');
        $importerStaff = greptileStaff([PermissionCatalogue::RECIPES_IMPORT]);

        // Valid 1x1 PNG bytes returned by SafeRemoteImageFetcher stub.
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6Q0AAAAASUVORK5CYII=');

        $this->app->bind(SafeRemoteImageFetcher::class, fn () => new class($png) extends SafeRemoteImageFetcher
        {
            public function __construct(private readonly string $bytes) {}

            public function fetch(string $url): ?string
            {
                return $this->bytes;
            }
        });

        // Trigger a real SQLite failure inside the DB transaction after image storage succeeds.
        DB::statement("CREATE TRIGGER greptile_fail_ingredient_sync BEFORE INSERT ON recipe_ingredient_items BEGIN SELECT RAISE(ABORT, 'simulated db error'); END");

        try {
            $actor = Actor::fromRequest(request()->setUserResolver(fn () => $importerStaff));
            $result = app(RecipeBulkImportService::class)->import($actor, [[
                'name' => 'وصفة فاشلة الاستيراد',
                'image_link' => 'https://example.test/dish.png',
                'steps' => ['خطوة 1'],
                'ingredients' => [['name' => 'ملح']],
            ]]);
        } finally {
            DB::statement('DROP TRIGGER IF EXISTS greptile_fail_ingredient_sync');
        }

        expect($result['failed'])->toBe(1)
            ->and($result['success'])->toBe(0)
            ->and(Storage::disk('public')->allFiles())->toBe([]);
    });

    it('#12 does not overwrite unrelated destination recipes or meal plans on legacy slug collision', function (): void {
        $existingOwner = User::factory()->create(['name' => 'مستخدم حالي']);
        $unrelatedRecipe = greptileRecipe([
            'user_id' => $existingOwner->id,
            'name' => 'وصفة حالية محمية',
            'slug' => 'shared-slug-collision',
            'legacy_id' => null,
        ]);
        $unrelatedPlan = MealPlan::create([
            'user_id' => $existingOwner->id,
            'name' => 'خطة حالية محمية',
            'slug' => 'shared-plan-collision',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-03',
            'is_public' => false,
            'legacy_id' => null,
        ]);

        // Build a minimal source Wasfatna SQLite database containing colliding slugs.
        $sqlitePath = tempnam(sys_get_temp_dir(), 'wasfatna_collision_');
        @unlink($sqlitePath);
        $sqlitePath .= '.sqlite';
        touch($sqlitePath);

        config(['database.connections.wasfatna_collision_src' => [
            'driver' => 'sqlite',
            'database' => $sqlitePath,
            'prefix' => '',
        ]]);
        DB::purge('wasfatna_collision_src');

        $src = DB::connection('wasfatna_collision_src');
        $src->statement('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, google_id TEXT, role TEXT, is_banned INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT)');
        $src->statement('CREATE TABLE recipes (id INTEGER PRIMARY KEY, name TEXT, slug TEXT, steps TEXT, difficulty TEXT, status TEXT, user_id INTEGER, created_at TEXT, updated_at TEXT)');
        $src->statement('CREATE TABLE meal_plans (id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT, slug TEXT, start_date TEXT, end_date TEXT, is_public INTEGER, share_token TEXT, created_at TEXT, updated_at TEXT)');

        $src->table('users')->insert([
            'id' => 99,
            'name' => 'مستخدم قديم',
            'email' => 'legacy-collision@example.test',
            'google_id' => 'legacy-gid-99',
            'role' => 'user',
            'created_at' => now()->toDateTimeString(),
            'updated_at' => now()->toDateTimeString(),
        ]);
        $src->table('recipes')->insert([
            'id' => 500,
            'name' => 'وصفة قديمة متصادمة',
            'slug' => 'shared-slug-collision',
            'steps' => json_encode(['خطوة قديمة']),
            'difficulty' => 'سهلة',
            'status' => 'approved',
            'user_id' => 99,
            'created_at' => now()->toDateTimeString(),
            'updated_at' => now()->toDateTimeString(),
        ]);
        $src->table('meal_plans')->insert([
            'id' => 600,
            'user_id' => 99,
            'name' => 'خطة قديمة متصادمة',
            'slug' => 'shared-plan-collision',
            'start_date' => '2026-12-05',
            'end_date' => '2026-12-07',
            'is_public' => 1,
            'share_token' => 'legacy-token-600',
            'created_at' => now()->toDateTimeString(),
            'updated_at' => now()->toDateTimeString(),
        ]);

        try {
            $this->artisan('recipes:import-wasfatna', [
                '--connection' => 'wasfatna_collision_src',
            ])->assertSuccessful();

            // Unrelated destination records must remain completely untouched!
            $unrelatedRecipe->refresh();
            $unrelatedPlan->refresh();

            expect($unrelatedRecipe->name)->toBe('وصفة حالية محمية')
                ->and($unrelatedRecipe->user_id)->toBe($existingOwner->id)
                ->and($unrelatedRecipe->legacy_id)->toBeNull()
                ->and($unrelatedPlan->name)->toBe('خطة حالية محمية')
                ->and($unrelatedPlan->user_id)->toBe($existingOwner->id)
                ->and($unrelatedPlan->legacy_id)->toBeNull()
                ->and($unrelatedPlan->is_public)->toBeFalse();
        } finally {
            DB::purge('wasfatna_collision_src');
            @unlink($sqlitePath);
        }
    });
});
