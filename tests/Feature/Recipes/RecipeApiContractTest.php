<?php

use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeTag;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;

beforeEach(function (): void {
    Cache::flush();
    Storage::fake('public');
    config()->set('filesystems.media_disk', 'public');
});

function contractTestUser(array $attributes = []): User
{
    static $seq = 1;
    $n = $seq++;

    return User::factory()->create(array_merge([
        'name' => "طاهٍ تجريبي {$n}",
        'email' => "recipe-contract-{$n}@example.test.invalid",
    ], $attributes));
}

function contractTestRecipe(array $attributes = [], array $ingredients = [], array $tags = []): Recipe
{
    static $seq = 1;
    $n = $seq++;

    $recipe = Recipe::create(array_merge([
        'name' => "كبة تجريبية {$n}",
        'description' => "وصف تجريبي للوصفة {$n}",
        'slug' => "contract-recipe-{$n}",
        'time_needed' => [['label' => 'التحضير', 'value' => '25 دقيقة']],
        'servings' => '4 أشخاص',
        'difficulty' => 'متوسطة',
        'steps' => [
            ['name' => 'التحضير', 'items' => ['الخطوة الأولى', 'الخطوة الثانية']],
        ],
        'status' => Recipe::STATUS_APPROVED,
        'approved_at' => now(),
        'is_anonymous' => false,
    ], $attributes));

    foreach ($ingredients as $index => $ingredient) {
        RecipeIngredientItem::create([
            'recipe_id' => $recipe->id,
            'ingredient_id' => $ingredient->id,
            'amount' => '2',
            'unit' => 'كوب',
            'ingredient_descriptor' => 'ناعم',
            'group' => 'المكونات',
            'sort_order' => $index,
        ]);
    }

    if ($tags !== []) {
        $recipe->tags()->sync(collect($tags)->pluck('id')->all());
    }

    return $recipe;
}

describe('Public Recipe API contract', function (): void {
    it('validates public recipe browse, detail, taxonomy, ingredients, and randomizer endpoints against OpenAPI', function (): void {
        $author = contractTestUser(['name' => 'أحمد الشامي']);
        $city = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo', 'governorate_id' => 'aleppo']);
        $tag = RecipeTag::create(['name' => 'أطباق رئيسية', 'slug' => 'main-dishes']);
        $bulgur = RecipeIngredient::create(['name' => 'برغل ناعم']);
        $meat = RecipeIngredient::create(['name' => 'لحم مفروم']);

        $primary = contractTestRecipe([
            'name' => 'كبة مقلية',
            'slug' => 'kibbeh-maqliya',
            'user_id' => $author->id,
            'recipe_city_id' => $city->id,
        ], [$bulgur, $meat], [$tag]);

        $variation = contractTestRecipe([
            'name' => 'كبة مشوية',
            'slug' => 'kibbeh-mashwiya',
            'user_id' => $author->id,
            'recipe_city_id' => $city->id,
        ], [$bulgur], [$tag]);

        $index = $this->getJson('/api/v1/recipes')->assertOk();
        expect($index->json('data'))->toHaveCount(2);
        assertMatchesContract($index, 'GET', '/v1/recipes');

        $filtered = $this->getJson('/api/v1/recipes?city=aleppo&tag=main-dishes&difficulty='.urlencode('متوسطة').'&q='.urlencode('كبة').'&ingredient='.urlencode('برغل ناعم').'&sort=latest')
            ->assertOk();
        expect($filtered->json('data'))->toHaveCount(2);
        assertMatchesContract($filtered, 'GET', '/v1/recipes');

        $today = $this->getJson('/api/v1/recipes/today')->assertOk();
        assertMatchesContract($today, 'GET', '/v1/recipes/today');

        $cities = $this->getJson('/api/v1/recipes/cities')->assertOk();
        expect($cities->json('data.0.slug'))->toBe('aleppo');
        assertMatchesContract($cities, 'GET', '/v1/recipes/cities');

        $tags = $this->getJson('/api/v1/recipes/tags')->assertOk();
        expect($tags->json('data.0.slug'))->toBe('main-dishes');
        assertMatchesContract($tags, 'GET', '/v1/recipes/tags');

        $ingredients = $this->getJson('/api/v1/recipes/ingredients?q='.urlencode('برغل'))->assertOk();
        expect($ingredients->json('data.0.name'))->toBe('برغل ناعم');
        assertMatchesContract($ingredients, 'GET', '/v1/recipes/ingredients');

        $random = $this->postJson('/api/v1/recipes/random', [
            'city' => 'aleppo',
            'tag_ids' => [$tag->id],
            'difficulty' => 'متوسطة',
            'include_ingredients' => ['برغل ناعم'],
            'exclude_recipe_ids' => [$variation->id],
        ])->assertOk();
        expect($random->json('data.pool_count'))->toBe(1)
            ->and($random->json('data.recipe.slug'))->toBe('kibbeh-maqliya');
        assertMatchesContract($random, 'POST', '/v1/recipes/random');

        $emptyRandom = $this->postJson('/api/v1/recipes/random', [
            'exclude_recipe_ids' => [$primary->id, $variation->id],
        ])->assertOk();
        expect($emptyRandom->json('data.pool_count'))->toBe(0)
            ->and($emptyRandom->json('data.recipe'))->toBeNull();
        assertMatchesContract($emptyRandom, 'POST', '/v1/recipes/random');

        $show = $this->getJson('/api/v1/recipes/kibbeh-maqliya')->assertOk();
        expect($show->json('data.slug'))->toBe('kibbeh-maqliya');
        assertMatchesContract($show, 'GET', '/v1/recipes/{slug}');
    });

    it('validates public author profile endpoint against OpenAPI', function (): void {
        $author = contractTestUser(['name' => 'أحمد الشامي']);
        contractTestRecipe([
            'name' => 'كبة مقلية',
            'slug' => 'kibbeh-author-test',
            'user_id' => $author->id,
        ]);

        $authorRes = $this->getJson("/api/v1/recipes/authors/{$author->id}")->assertOk();
        expect($authorRes->json('meta.approved_count'))->toBe(1);
        assertMatchesContract($authorRes, 'GET', '/v1/recipes/authors/{userId}');
    });

    it('validates public recipe variations endpoint against OpenAPI', function (): void {
        $bulgur = RecipeIngredient::create(['name' => 'برغل ناعم']);
        contractTestRecipe(['name' => 'كبة مقلية', 'slug' => 'kibbeh-var-1'], [$bulgur]);
        contractTestRecipe(['name' => 'كبة مشوية', 'slug' => 'kibbeh-var-2'], [$bulgur]);

        $variations = $this->getJson('/api/v1/recipes/kibbeh-var-1/variations')->assertOk();
        expect($variations->json('data.similar_ingredients'))->toHaveCount(1);
        assertMatchesContract($variations, 'GET', '/v1/recipes/{slug}/variations');
    });

    it('validates public recipe-list and meal-plan read endpoints against OpenAPI', function (): void {
        $author = contractTestUser(['name' => 'سلمى الدمشقية']);
        $recipe = contractTestRecipe(['name' => 'فتة حمص', 'slug' => 'fattet-hummus', 'user_id' => $author->id]);

        $list = RecipeList::create([
            'user_id' => $author->id,
            'name' => 'سفرة حلبية',
            'slug' => 'aleppo-table',
            'description' => 'مختارات حلبية',
            'is_default' => false,
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);
        $list->recipes()->attach($recipe->id, ['sort_order' => 1]);

        $listsIndex = $this->getJson('/api/v1/recipe-lists')->assertOk();
        expect($listsIndex->json('data'))->toHaveCount(1);
        assertMatchesContract($listsIndex, 'GET', '/v1/recipe-lists');

        $listShow = $this->getJson("/api/v1/recipe-lists/{$list->id}")->assertOk();
        expect($listShow->json('included.recipes'))->toHaveCount(1);
        assertMatchesContract($listShow, 'GET', '/v1/recipe-lists/{id}');

        $preset = MealPlanPreset::create([
            'name' => 'أسبوع تجريبي',
            'slug' => 'synthetic-week',
            'description' => 'قالب تجريبي',
            'start_date' => '2026-05-01',
            'end_date' => '2026-05-07',
            'type' => MealPlanPreset::TYPE_CUSTOM,
            'is_active' => true,
        ]);

        $plan = MealPlan::create([
            'user_id' => $author->id,
            'name' => 'خطة مشاركة',
            'slug' => 'shared-plan-contract',
            'start_date' => '2026-05-01',
            'end_date' => '2026-05-07',
            'preset_id' => $preset->id,
            'is_public' => true,
            'share_token' => 'share-tok-synthetic-01',
        ]);
        MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => '2026-05-01',
            'recipe_id' => $recipe->id,
            'meal_type' => MealPlanEntry::MEAL_LUNCH,
            'is_done' => false,
            'sort_order' => 1,
        ]);

        $presetsRes = $this->getJson('/api/v1/meal-plans/presets')->assertOk();
        expect($presetsRes->json('data'))->toHaveCount(1);
        assertMatchesContract($presetsRes, 'GET', '/v1/meal-plans/presets');

        $publicPlans = $this->getJson('/api/v1/meal-plans/public')->assertOk();
        expect($publicPlans->json('data'))->toHaveCount(1);
        assertMatchesContract($publicPlans, 'GET', '/v1/meal-plans/public');

        $sharedPlan = $this->getJson('/api/v1/meal-plans/shared/share-tok-synthetic-01')->assertOk();
        expect($sharedPlan->json('included.entries'))->toHaveCount(1);
        assertMatchesContract($sharedPlan, 'GET', '/v1/meal-plans/shared/{token}');
    });

    it('serves cacheable Markdown exports without Set-Cookie headers and omits drafts', function (): void {
        $city = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $approved = contractTestRecipe([
            'name' => 'فتوش دمشقي',
            'slug' => 'fattoush-damascus',
            'recipe_city_id' => $city->id,
            'status' => Recipe::STATUS_APPROVED,
        ]);
        $draft = contractTestRecipe([
            'name' => 'مسودة سرية',
            'slug' => 'secret-draft-recipe',
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);

        $md = $this->get("/recipes/{$approved->slug}.md")->assertOk();
        expect($md->headers->get('Content-Type'))->toBe('text/markdown; charset=UTF-8')
            ->and((string) $md->headers->get('Cache-Control'))->toContain('public')
            ->and($md->headers->has('Set-Cookie'))->toBeFalse()
            ->and($md->headers->getCookies())->toBe([])
            ->and($md->getContent())->toContain('# فتوش دمشقي');

        $this->withoutVite();
        $this->get("/recipes/{$draft->slug}.md")->assertNotFound();

        $llms = $this->get('/recipes/llms-full.txt')->assertOk();
        expect($llms->headers->get('Content-Type'))->toBe('text/markdown; charset=UTF-8')
            ->and((string) $llms->headers->get('Cache-Control'))->toContain('public')
            ->and($llms->headers->has('Set-Cookie'))->toBeFalse()
            ->and($llms->headers->getCookies())->toBe([])
            ->and($llms->getContent())->toContain('فتوش دمشقي')
            ->and($llms->getContent())->not->toContain('مسودة سرية');
    });
});

describe('Authenticated Contributor Recipe API contract', function (): void {
    it('validates contributor recipe CRUD, multipart image upload, revisions, and unpublish', function (): void {
        $user = contractTestUser();
        $city = RecipeCity::create(['name' => 'حمص', 'slug' => 'homs']);
        $tag = RecipeTag::create(['name' => 'مقبلات', 'slug' => 'appetizers']);

        $created = $this->actingAs($user)->post('/api/v1/recipes', [
            'name' => 'حمص بالطحينة',
            'description' => 'حمص شامي كريمي بزيت الزيتون',
            'servings' => '4 أشخاص',
            'difficulty' => 'سهلة',
            'recipe_city_id' => $city->id,
            'time_needed' => [['label' => 'التحضير', 'value' => '15 دقيقة']],
            'steps' => ['سلق الحمص', 'طحن الحمص مع الطحينة'],
            'ingredients' => [
                ['name' => 'الأساس', 'items' => [['name' => 'حمص حب', 'amount' => '2', 'unit' => 'كوب']]],
            ],
            'tag_ids' => [$tag->id],
            'image' => UploadedFile::fake()->image('hummus.jpg', 400, 400),
            'status' => Recipe::STATUS_PENDING,
        ], ['Accept' => 'application/json'])->assertCreated();

        $recipeId = $created->json('data.id');
        expect($created->json('data.image_url'))->toBeString()
            ->and($created->json('data.status'))->toBe(Recipe::STATUS_PENDING);
        assertMatchesContract($created, 'POST', '/v1/recipes');

        $token = $user->createToken('mobile-test', ['mobile'])->plainTextToken;
        app('auth')->forgetGuards();

        $mine = $this->withToken($token)->getJson('/api/v1/me/recipes')->assertOk();
        expect($mine->json('data'))->toHaveCount(1);
        assertMatchesContract($mine, 'GET', '/v1/me/recipes');

        $updated = $this->withToken($token)->putJson("/api/v1/recipes/{$recipeId}", [
            'name' => 'حمص بالطحينة والكمون',
            'steps' => [['name' => null, 'items' => ['سلق الحمص جيداً', 'الطحن والتقديم']]],
            'change_summary' => 'إضافة الكمون',
        ])->assertOk();
        expect($updated->json('data.name'))->toBe('حمص بالطحينة والكمون');
        assertMatchesContract($updated, 'PUT', '/v1/recipes/{recipe}');

        $revisions = $this->withToken($token)->getJson("/api/v1/recipes/{$recipeId}/revisions")->assertOk();
        expect($revisions->json('data'))->toHaveCount(1);
        assertMatchesContract($revisions, 'GET', '/v1/recipes/{recipe}/revisions');

        $cleared = $this->withToken($token)->deleteJson("/api/v1/recipes/{$recipeId}/revisions")->assertOk();
        expect($cleared->json('data.deleted'))->toBe(1);
        assertMatchesContract($cleared, 'DELETE', '/v1/recipes/{recipe}/revisions');

        $unpublished = $this->withToken($token)->postJson("/api/v1/recipes/{$recipeId}/unpublish")->assertOk();
        expect($unpublished->json('data.status'))->toBe(Recipe::STATUS_UNPUBLISHED);
        assertMatchesContract($unpublished, 'POST', '/v1/recipes/{recipe}/unpublish');

        $deleted = $this->withToken($token)->deleteJson("/api/v1/recipes/{$recipeId}")->assertOk();
        expect($deleted->json('data'))->toBeNull();
        assertMatchesContract($deleted, 'DELETE', '/v1/recipes/{recipe}');
    });

    it('validates contributor recipe-list endpoints against OpenAPI', function (): void {
        $user = contractTestUser();
        $recipe = contractTestRecipe(['status' => Recipe::STATUS_APPROVED]);

        $mine = $this->actingAs($user)->getJson('/api/v1/me/recipe-lists')->assertOk();
        expect($mine->json('data'))->toHaveCount(1);
        assertMatchesContract($mine, 'GET', '/v1/me/recipe-lists');

        $created = $this->actingAs($user)->postJson('/api/v1/recipe-lists', [
            'name' => 'مقبلات رمضان',
            'description' => 'مختارات يومية',
        ])->assertCreated();
        $listId = $created->json('data.id');
        assertMatchesContract($created, 'POST', '/v1/recipe-lists');

        $updated = $this->actingAs($user)->putJson("/api/v1/recipe-lists/{$listId}", [
            'name' => 'مقبلات رمضان المبارك',
            'description' => 'وصف محدث',
        ])->assertOk();
        assertMatchesContract($updated, 'PUT', '/v1/recipe-lists/{recipeList}');

        $toggled = $this->actingAs($user)->postJson("/api/v1/recipe-lists/{$listId}/toggle-recipe", [
            'recipe_id' => $recipe->id,
        ])->assertOk();
        expect($toggled->json('data.attached'))->toBeTrue();
        assertMatchesContract($toggled, 'POST', '/v1/recipe-lists/{recipeList}/toggle-recipe');

        $publish = $this->actingAs($user)->postJson("/api/v1/recipe-lists/{$listId}/publish")->assertOk();
        expect($publish->json('data.status'))->toBe(RecipeList::STATUS_REVIEW);
        assertMatchesContract($publish, 'POST', '/v1/recipe-lists/{recipeList}/publish');

        $unpublish = $this->actingAs($user)->postJson("/api/v1/recipe-lists/{$listId}/unpublish")->assertOk();
        expect($unpublish->json('data.status'))->toBe(RecipeList::STATUS_DRAFT);
        assertMatchesContract($unpublish, 'POST', '/v1/recipe-lists/{recipeList}/unpublish');

        $deleted = $this->actingAs($user)->deleteJson("/api/v1/recipe-lists/{$listId}")->assertOk();
        expect($deleted->json('data'))->toBeNull();
        assertMatchesContract($deleted, 'DELETE', '/v1/recipe-lists/{recipeList}');
    });

    it('validates contributor meal-plan CRUD, entries, delete, and recipe-report endpoints against OpenAPI', function (): void {
        $user = contractTestUser();
        $recipe = contractTestRecipe();

        $created = $this->actingAs($user)->postJson('/api/v1/meal-plans', [
            'name' => 'خطة الأسبوع',
            'description' => 'خطة تجريبية',
            'start_date' => '2026-06-01',
            'end_date' => '2026-06-03',
            'is_public' => false,
        ])->assertCreated();
        $planId = $created->json('data.id');
        assertMatchesContract($created, 'POST', '/v1/meal-plans');

        $mine = $this->actingAs($user)->getJson('/api/v1/me/meal-plans')->assertOk();
        expect($mine->json('data'))->toHaveCount(1);
        assertMatchesContract($mine, 'GET', '/v1/me/meal-plans');

        $show = $this->actingAs($user)->getJson("/api/v1/meal-plans/{$planId}")->assertOk();
        assertMatchesContract($show, 'GET', '/v1/meal-plans/{mealPlan}');

        $updated = $this->actingAs($user)->putJson("/api/v1/meal-plans/{$planId}", [
            'name' => 'خطة الأسبوع المحدثة',
        ])->assertOk();
        assertMatchesContract($updated, 'PUT', '/v1/meal-plans/{mealPlan}');

        $toggledPublic = $this->actingAs($user)->postJson("/api/v1/meal-plans/{$planId}/toggle-public")->assertOk();
        expect($toggledPublic->json('data.is_public'))->toBeTrue();
        assertMatchesContract($toggledPublic, 'POST', '/v1/meal-plans/{mealPlan}/toggle-public');

        $entryCreated = $this->actingAs($user)->postJson("/api/v1/meal-plans/{$planId}/entries", [
            'date' => '2026-06-01',
            'recipe_id' => $recipe->id,
            'meal_type' => MealPlanEntry::MEAL_LUNCH,
            'notes' => 'ملاحظة تجريبية',
        ])->assertCreated();
        $entryId = $entryCreated->json('data.id');
        assertMatchesContract($entryCreated, 'POST', '/v1/meal-plans/{mealPlan}/entries');

        $entryUpdated = $this->actingAs($user)->putJson("/api/v1/meal-plans/{$planId}/entries/{$entryId}", [
            'notes' => 'ملاحظة محدثة',
        ])->assertOk();
        assertMatchesContract($entryUpdated, 'PUT', '/v1/meal-plans/{mealPlan}/entries/{entry}');

        $entryToggled = $this->actingAs($user)->postJson("/api/v1/meal-plans/{$planId}/entries/{$entryId}/toggle")->assertOk();
        expect($entryToggled->json('data.is_done'))->toBeTrue();
        assertMatchesContract($entryToggled, 'POST', '/v1/meal-plans/{mealPlan}/entries/{entry}/toggle');

        $entryDeleted = $this->actingAs($user)->deleteJson("/api/v1/meal-plans/{$planId}/entries/{$entryId}")->assertOk();
        assertMatchesContract($entryDeleted, 'DELETE', '/v1/meal-plans/{mealPlan}/entries/{entry}');

        $planDeleted = $this->actingAs($user)->deleteJson("/api/v1/meal-plans/{$planId}")->assertOk();
        assertMatchesContract($planDeleted, 'DELETE', '/v1/meal-plans/{mealPlan}');

        $reportCreated = $this->actingAs($user)->postJson('/api/v1/recipe-reports', [
            'reportable_type' => RecipeReport::TARGET_RECIPE,
            'reportable_id' => $recipe->id,
            'type' => RecipeReport::TYPE_CONTENT_ISSUE,
            'message' => 'كمية الملح غير واضحة في المكونات.',
        ])->assertCreated();
        assertMatchesContract($reportCreated, 'POST', '/v1/recipe-reports');

        $myReports = $this->actingAs($user)->getJson('/api/v1/me/recipe-reports')->assertOk();
        expect($myReports->json('data'))->toHaveCount(1);
        assertMatchesContract($myReports, 'GET', '/v1/me/recipe-reports');
    });

    it('validates meal-plan random-fill endpoint against OpenAPI', function (): void {
        $user = contractTestUser();
        $city = RecipeCity::create(['name' => 'حماة', 'slug' => 'hama']);
        $tag = RecipeTag::create(['name' => 'غداء', 'slug' => 'lunch']);
        contractTestRecipe(['recipe_city_id' => $city->id], [], [$tag]);

        $plan = MealPlan::create([
            'user_id' => $user->id,
            'name' => 'خطة عشوائية',
            'slug' => 'random-fill-contract',
            'start_date' => '2026-06-01',
            'end_date' => '2026-06-03',
            'is_public' => false,
        ]);

        $randomFilled = $this->actingAs($user)->postJson("/api/v1/meal-plans/{$plan->id}/random-fill", [
            'meal_type' => MealPlanEntry::MEAL_LUNCH,
            'city_slug' => 'hama',
            'tag_ids' => [$tag->id],
        ])->assertOk();
        expect($randomFilled->json('data.added'))->toBe(3);
        assertMatchesContract($randomFilled, 'POST', '/v1/meal-plans/{mealPlan}/random-fill');
    });
});
