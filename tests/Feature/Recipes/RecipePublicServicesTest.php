<?php

use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Recipes\RecipeCityService;
use App\Services\Recipes\RecipeDirectory;
use App\Services\Recipes\RecipeMarkdownService;
use App\Services\Recipes\RecipeRandomizerService;
use App\Services\Recipes\RecipeSettingsService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

beforeEach(function () {
    Cache::flush();
});

function makePublicTestRecipe(array $attributes = [], array $ingredients = [], array $tags = []): Recipe
{
    static $seq = 1;
    $n = $seq++;

    $recipe = Recipe::create(array_merge([
        'name' => "وصفة {$n}",
        'slug' => "recipe-svc-{$n}",
        'difficulty' => 'متوسطة',
        'steps' => [['name' => null, 'items' => ['الخطوة الأولى']]],
        'status' => Recipe::STATUS_APPROVED,
        'approved_at' => now(),
    ], $attributes));

    foreach ($ingredients as $index => $entry) {
        if ($entry instanceof RecipeIngredient) {
            RecipeIngredientItem::create([
                'recipe_id' => $recipe->id,
                'ingredient_id' => $entry->id,
                'sort_order' => $index,
            ]);
        } else {
            RecipeIngredientItem::create([
                'recipe_id' => $recipe->id,
                'ingredient_id' => $entry['ingredient']->id,
                'amount' => $entry['amount'] ?? null,
                'unit' => $entry['unit'] ?? null,
                'ingredient_descriptor' => $entry['descriptor'] ?? null,
                'group' => $entry['group'] ?? null,
                'sort_order' => $index,
            ]);
        }
    }

    if ($tags !== []) {
        $recipe->tags()->sync(collect($tags)->pluck('id')->all());
    }

    return $recipe;
}

describe('RecipeDirectory', function () {
    it('browses approved recipes with Arabic folded search across name, description, ingredients, city, and tags', function () {
        $aleppo = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $homs = RecipeCity::create(['name' => 'حمص', 'slug' => 'homs']);
        $dessertTag = RecipeTag::create(['name' => 'حلويات شامية', 'slug' => 'desserts']);
        $saffron = RecipeIngredient::create(['name' => 'زعفران', 'normalized_name' => 'زعفران']);
        $pistachio = RecipeIngredient::create(['name' => 'فستق حلبي', 'normalized_name' => 'فستق حلبي']);

        $ahmad = makePublicTestRecipe([
            'name' => 'كبة أحمد الحلبية',
            'description' => 'وصفة تقليدية مميزة',
            'recipe_city_id' => $aleppo->id,
        ], [$pistachio]);

        $taMarbuta = makePublicTestRecipe([
            'name' => 'شاكريه باللحم',
            'description' => 'أكلة شتوية دافئة',
            'recipe_city_id' => $homs->id,
        ], [$saffron], [$dessertTag]);

        $draft = makePublicTestRecipe([
            'name' => 'كبة أحمد مسودة',
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);

        $directory = app(RecipeDirectory::class);

        // أ/ا folding
        $res1 = $directory->browse(['q' => 'احمد']);
        expect($res1->pluck('id')->all())->toBe([$ahmad->id])
            ->and($res1->pluck('id')->all())->not->toContain($draft->id);

        // ة/ه folding
        $res2 = $directory->browse(['q' => 'شاكرية']);
        expect($res2->pluck('id')->all())->toBe([$taMarbuta->id]);

        // description match with ة/ه folding
        $resDesc = $directory->browse(['q' => 'تقليديه']);
        expect($resDesc->pluck('id')->all())->toBe([$ahmad->id]);

        // ingredient match
        $resIng = $directory->browse(['q' => 'زعفران']);
        expect($resIng->pluck('id')->all())->toBe([$taMarbuta->id]);

        // city match
        $resCity = $directory->browse(['q' => 'حلب']);
        expect($resCity->pluck('id')->all())->toBe([$ahmad->id]);

        // tag match with ة/ه folding
        $resTag = $directory->browse(['q' => 'شاميه']);
        expect($resTag->pluck('id')->all())->toBe([$taMarbuta->id]);
    });

    it('filters by city, tag/tags, difficulty, ingredient/ingredients, author_id, and sorts cleanly', function () {
        $damascus = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $latakia = RecipeCity::create(['name' => 'اللاذقية', 'slug' => 'latakia']);

        $tagMain = RecipeTag::create(['name' => 'أطباق رئيسية', 'slug' => 'mains']);
        $tagSalad = RecipeTag::create(['name' => 'سلطات', 'slug' => 'salads']);

        $tomato = RecipeIngredient::create(['name' => 'بندورة']);
        $parsley = RecipeIngredient::create(['name' => 'بقدونس']);

        $author = User::factory()->create(['name' => 'ليلى']);

        $r1 = makePublicTestRecipe([
            'name' => 'أول وصفة',
            'recipe_city_id' => $damascus->id,
            'difficulty' => 'سهلة',
            'user_id' => $author->id,
            'is_anonymous' => false,
        ], [$tomato], [$tagMain]);
        $r1->forceFill(['created_at' => Carbon::parse('2026-01-01 10:00:00')])->saveQuietly();

        $r2 = makePublicTestRecipe([
            'name' => 'بامية دمشقية',
            'recipe_city_id' => $latakia->id,
            'difficulty' => 'متوسطة',
            'user_id' => $author->id,
            'is_anonymous' => true,
        ], [$parsley], [$tagSalad]);
        $r2->forceFill(['created_at' => Carbon::parse('2026-01-03 10:00:00')])->saveQuietly();

        $r3 = makePublicTestRecipe([
            'name' => 'تارت البندورة',
            'recipe_city_id' => $damascus->id,
            'difficulty' => 'صعبة',
            'user_id' => $author->id,
            'is_anonymous' => false,
        ], [$tomato, $parsley], [$tagMain, $tagSalad]);
        $r3->forceFill(['created_at' => Carbon::parse('2026-01-02 10:00:00')])->saveQuietly();

        $directory = app(RecipeDirectory::class);

        expect($directory->browse(['city' => 'damascus'])->pluck('id')->all())->toEqualCanonicalizing([$r1->id, $r3->id])
            ->and($directory->browse(['tag' => 'salads'])->pluck('id')->all())->toEqualCanonicalizing([$r2->id, $r3->id])
            ->and($directory->browse(['tags' => [$tagMain->id]])->pluck('id')->all())->toEqualCanonicalizing([$r1->id, $r3->id])
            ->and($directory->browse(['difficulty' => 'متوسطة'])->pluck('id')->all())->toBe([$r2->id])
            ->and($directory->browse(['ingredient' => 'بندوره'])->pluck('id')->all())->toEqualCanonicalizing([$r1->id, $r3->id])
            ->and($directory->browse(['ingredients' => [$parsley->id]])->pluck('id')->all())->toEqualCanonicalizing([$r2->id, $r3->id])
            ->and($directory->browse(['author_id' => $author->id])->pluck('id')->all())->toEqualCanonicalizing([$r1->id, $r3->id])
            ->and($directory->browse(['sort' => 'oldest'])->pluck('id')->all())->toBe([$r1->id, $r3->id, $r2->id])
            ->and($directory->browse(['sort' => 'name'])->pluck('id')->all())->toBe([$r1->id, $r2->id, $r3->id])
            ->and($directory->browse([], 200)->perPage())->toBe(48)
            ->and($directory->browse([], 0)->perPage())->toBe(1);
    });

    it('finds published recipes by slug and computes same_name and similar_ingredients variations', function () {
        $ingA = RecipeIngredient::create(['name' => 'برغل']);
        $ingB = RecipeIngredient::create(['name' => 'لحم مفروم']);
        $ingC = RecipeIngredient::create(['name' => 'بصل']);

        $main = makePublicTestRecipe(['name' => 'كبة صاجية', 'slug' => 'kibbeh-sajieh'], [$ingA, $ingB, $ingC]);
        $sameName = makePublicTestRecipe(['name' => 'كبة صاجيه', 'slug' => 'kibbeh-sajieh-2'], [$ingA]);
        $pendingSame = makePublicTestRecipe(['name' => 'كبة صاجية', 'slug' => 'kibbeh-pending', 'status' => Recipe::STATUS_PENDING, 'approved_at' => null], [$ingA, $ingB]);
        $twoShared = makePublicTestRecipe(['name' => 'كبة بالصينية', 'slug' => 'kibbeh-tray'], [$ingA, $ingB]);
        $oneShared = makePublicTestRecipe(['name' => 'مجدرة', 'slug' => 'mjaddara'], [$ingC]);

        $directory = app(RecipeDirectory::class);

        expect($directory->findPublishedBySlug('kibbeh-sajieh')?->id)->toBe($main->id)
            ->and($directory->findPublishedBySlug('kibbeh-pending'))->toBeNull();

        $vars = $directory->variations($main, 6);

        expect($vars['same_name']->pluck('id')->all())->toBe([$sameName->id])
            ->and($vars['same_name']->pluck('id')->all())->not->toContain($pendingSame->id)
            ->and($vars['similar_ingredients']->pluck('id')->all())->toBe([$twoShared->id, $oneShared->id, $sameName->id])
            ->and($vars['similar_ingredients']->pluck('shared_ingredients_count')->all())->toBe([2, 1, 1]);
    });

    it('searches ingredients with folding and lists tags with approved counts', function () {
        RecipeIngredient::create(['name' => 'بندورة كرزية']);
        RecipeIngredient::create(['name' => 'رب البندورة']);
        RecipeIngredient::create(['name' => 'ثوم']);

        $tagA = RecipeTag::create(['name' => 'أطباق رئيسية', 'slug' => 'main']);
        $tagB = RecipeTag::create(['name' => 'مقبلات', 'slug' => 'apps']);
        makePublicTestRecipe([], [], [$tagA]);
        makePublicTestRecipe(['status' => Recipe::STATUS_DRAFT, 'approved_at' => null], [], [$tagB]);

        $directory = app(RecipeDirectory::class);

        $found = $directory->searchIngredients('بندوره');
        expect($found->pluck('name')->all())->toBe(['بندورة كرزية', 'رب البندورة']);

        $tags = $directory->tags();
        expect($tags->pluck('name')->all())->toBe(['أطباق رئيسية', 'مقبلات'])
            ->and($tags->firstWhere('id', $tagA->id)->recipes_count)->toBe(1)
            ->and($tags->firstWhere('id', $tagB->id)->recipes_count)->toBe(0);
    });

    it('builds authorProfile excluding unpublished and anonymous recipes and returns null for deleted or purged users', function () {
        $user = User::factory()->create(['name' => 'أمل']);
        $pub = makePublicTestRecipe(['user_id' => $user->id, 'is_anonymous' => false, 'status' => Recipe::STATUS_APPROVED]);
        makePublicTestRecipe(['user_id' => $user->id, 'is_anonymous' => true, 'status' => Recipe::STATUS_APPROVED]);
        makePublicTestRecipe(['user_id' => $user->id, 'is_anonymous' => false, 'status' => Recipe::STATUS_PENDING, 'approved_at' => null]);

        $directory = app(RecipeDirectory::class);
        $profile = $directory->authorProfile($user->id);

        expect($profile)->not->toBeNull()
            ->and($profile['user']['id'])->toBe($user->id)
            ->and($profile['user']['name'])->toBe('أمل')
            ->and($profile['approved_count'])->toBe(1)
            ->and($profile['recipes']->pluck('id')->all())->toBe([$pub->id]);

        $deleted = User::factory()->create();
        $deleted->delete();
        expect($directory->authorProfile($deleted->id))->toBeNull();

        $purged = User::factory()->create(['purged_at' => now()]);
        expect($directory->authorProfile($purged->id))->toBeNull();
    });
});

describe('RecipeCityService', function () {
    it('lists cities with approved recipe counts and optionally filters empty cities', function () {
        $aleppo = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $damascus = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $idlib = RecipeCity::create(['name' => 'إدلب', 'slug' => 'idlib']);

        makePublicTestRecipe(['recipe_city_id' => $damascus->id]);
        makePublicTestRecipe(['recipe_city_id' => $damascus->id]);
        makePublicTestRecipe(['recipe_city_id' => $aleppo->id]);
        makePublicTestRecipe(['recipe_city_id' => $idlib->id, 'status' => Recipe::STATUS_PENDING, 'approved_at' => null]);

        $service = app(RecipeCityService::class);

        $all = $service->allWithCounts();
        expect($all->pluck('slug')->all())->toBe(['damascus', 'aleppo', 'idlib'])
            ->and($all->firstWhere('slug', 'damascus')->approved_recipes_count)->toBe(2)
            ->and($all->firstWhere('slug', 'idlib')->approved_recipes_count)->toBe(0);

        $onlyNonEmpty = $service->allWithCounts(onlyWithRecipes: true);
        expect($onlyNonEmpty->pluck('slug')->all())->toBe(['damascus', 'aleppo']);

        $found = $service->findBySlug('aleppo');
        expect($found)->not->toBeNull()
            ->and($found->approved_recipes_count)->toBe(1);
    });
});

describe('RecipeRandomizerService', function () {
    it('filters by city, difficulty, include/exclude ingredients, exclude_recipe_ids, and uses default settings tags with fallback', function () {
        $aleppo = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $hama = RecipeCity::create(['name' => 'حماة', 'slug' => 'hama']);
        $tagDefault = RecipeTag::create(['name' => 'غداء', 'slug' => 'lunch']);
        $tagOther = RecipeTag::create(['name' => 'فطور', 'slug' => 'breakfast']);
        $garlic = RecipeIngredient::create(['name' => 'ثوم']);
        $onion = RecipeIngredient::create(['name' => 'بصل']);

        $r1 = makePublicTestRecipe(['recipe_city_id' => $aleppo->id, 'difficulty' => 'سهلة'], [$garlic], [$tagDefault]);
        $r2 = makePublicTestRecipe(['recipe_city_id' => $hama->id, 'difficulty' => 'صعبة'], [$onion], [$tagOther]);
        $r3 = makePublicTestRecipe(['recipe_city_id' => $aleppo->id, 'difficulty' => 'سهلة'], [$garlic, $onion], [$tagOther]);

        $randomizer = app(RecipeRandomizerService::class);

        $res = $randomizer->pick([
            'city' => 'aleppo',
            'difficulty' => 'سهلة',
            'include_ingredients' => ['ثوم'],
            'exclude_ingredients' => [$onion->id],
        ]);
        expect($res['pool_count'])->toBe(1)
            ->and($res['recipe']?->id)->toBe($r1->id);

        $excluded = $randomizer->pick([
            'city' => 'aleppo',
            'exclude_recipe_ids' => [$r1->id, $r3->id],
        ]);
        expect($excluded['pool_count'])->toBe(0)
            ->and($excluded['recipe'])->toBeNull();

        // Default randomizer tags from settings
        app(RecipeSettingsService::class)->update(['randomizer_tag_ids' => [$tagDefault->id]]);
        $defaultPick = $randomizer->pick();
        expect($defaultPick['pool_count'])->toBe(1)
            ->and($defaultPick['recipe']?->id)->toBe($r1->id);

        // Fallback to all approved recipes when default tag subset is empty (e.g. excluded)
        $fallbackPick = $randomizer->pick(['exclude_recipe_ids' => [$r1->id]]);
        expect($fallbackPick['pool_count'])->toBe(2)
            ->and($fallbackPick['recipe']?->id)->toBeIn([$r2->id, $r3->id]);
    });
});

describe('RecipeMarkdownService', function () {
    it('renders a clean Arabic Markdown recipe and caches the full approved catalog', function () {
        $city = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
        $tag = RecipeTag::create(['name' => 'شامي', 'slug' => 'shami']);
        $anon = RecipeAnonymousAuthor::create(['name' => 'أبو خالد']);
        $flour = RecipeIngredient::create(['name' => 'طحين']);
        $water = RecipeIngredient::create(['name' => 'ماء']);

        $approved = makePublicTestRecipe([
            'name' => 'حراق أصبعو',
            'description' => 'أكلة دمشقية تقليدية',
            'slug' => 'harraq-esbao',
            'recipe_city_id' => $city->id,
            'anonymous_author_id' => $anon->id,
            'is_anonymous' => true,
            'difficulty' => 'متوسطة',
            'servings' => '٤ أشخاص',
            'time_needed' => ['التحضير' => '١٥ دقيقة', 'الطبخ' => '٣٠ دقيقة'],
            'steps' => [
                ['name' => 'العجينة', 'items' => ['اعجن الطحين مع الماء', 'قطّع العجينة']],
            ],
        ], [
            ['ingredient' => $flour, 'amount' => '٢', 'unit' => 'كوب', 'descriptor' => 'منخول', 'group' => 'العجينة'],
            ['ingredient' => $water, 'amount' => '1', 'unit' => 'كوب', 'group' => 'العجينة'],
        ], [$tag]);

        makePublicTestRecipe(['name' => 'وصفة غير منشورة', 'slug' => 'draft-secret', 'status' => Recipe::STATUS_DRAFT, 'approved_at' => null]);

        $service = app(RecipeMarkdownService::class);
        $md = $service->renderRecipe($approved);

        $expectedUrl = rtrim((string) config('seo.base_url'), '/').'/recipes/harraq-esbao';

        expect($md)
            ->toContain('# حراق أصبعو')
            ->toContain('> أكلة دمشقية تقليدية')
            ->toContain($expectedUrl)
            ->toContain('- **المدينة:** دمشق')
            ->toContain('- **الصعوبة:** متوسطة')
            ->toContain('- **عدد الحصص:** 4 أشخاص')
            ->toContain('التحضير: 15 دقيقة، الطبخ: 30 دقيقة')
            ->toContain('- **الكاتب:** أبو خالد')
            ->toContain('- **الوسوم:** شامي')
            ->toContain('## المكونات')
            ->toContain('### العجينة')
            ->toContain('- 2 كوب طحين (منخول)')
            ->toContain('- 1 كوب ماء')
            ->toContain('## طريقة التحضير')
            ->toContain('1. اعجن الطحين مع الماء')
            ->toContain('2. قطّع العجينة');

        $catalog = $service->renderFullCatalog();
        expect($catalog)
            ->toStartWith('# وصفاتنا — الدليل الكامل للوصفات السورية')
            ->toContain('# حراق أصبعو')
            ->not->toContain('وصفة غير منشورة')
            ->and(Cache::has('recipes_llms_full_txt_v1'))->toBeTrue();

        RecipeMarkdownService::forgetCache();
        expect(Cache::has('recipes_llms_full_txt_v1'))->toBeFalse();
    });
});
