<?php

use App\Models\MealPlan;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use App\Models\RecipeList;
use App\Models\RecipeListItem;
use App\Models\RecipeTag;
use App\Models\User;
use App\Services\Search\GlobalSearch;
use App\Services\Sitemap\ImageSitemapBuilder;
use App\Services\Sitemap\SitemapBuilder;
use App\Support\Seo\LlmsTxt;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Preview\Previews;
use App\Support\Seo\Preview\Resolvers\RecipePreview;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

function makeSeoRecipe(array $attributes = [], array $ingredients = [], array $tags = []): Recipe
{
    static $seq = 1;
    $n = $seq++;

    $recipe = Recipe::create(array_merge([
        'name' => "وصفة {$n}",
        'slug' => "recipe-seo-{$n}",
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

describe('RecipePreview', function () {
    it('emits full Schema.org Recipe JSON-LD and photo share card for approved recipes', function () {
        $city = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo', 'governorate_id' => 'aleppo']);
        $author = User::factory()->create(['name' => 'أحمد الحلبي']);
        $tagMain = RecipeTag::create(['name' => 'أطباق رئيسية', 'slug' => 'main-dishes']);
        $tagHeritage = RecipeTag::create(['name' => 'تراثية', 'slug' => 'heritage']);
        $flour = RecipeIngredient::create(['name' => 'طحين']);
        $meat = RecipeIngredient::create(['name' => 'لحم مفروم']);

        $recipe = makeSeoRecipe([
            'name' => 'كبة صاجية حلبية',
            'description' => 'كبة حلبية تقليدية محشوة باللحم والجوز ومشوية على الصاج.',
            'slug' => 'kubba-sajiyeh',
            'image_path' => 'recipes/kubba.jpg',
            'time_needed' => [['label' => 'الوقت الكلي', 'value' => '١ ساعة و ٣٠ دقيقة']],
            'servings' => '٦ أشخاص',
            'difficulty' => 'صعبة',
            'recipe_city_id' => $city->id,
            'user_id' => $author->id,
            'steps' => [
                ['name' => 'تحضير العجينة', 'items' => ['نقع البرغل', 'فرم الكبة']],
                ['name' => 'الحشوة والشوي', 'items' => ['قلي اللحم مع الجوز', 'الخبز على الصاج']],
            ],
        ], [
            ['ingredient' => $flour, 'amount' => '٢', 'unit' => 'كوب', 'descriptor' => 'منخول'],
            ['ingredient' => $meat, 'amount' => '500', 'unit' => 'غ'],
        ], [$tagMain, $tagHeritage]);

        $meta = seoMetaFor('/recipes/kubba-sajiyeh');
        $card = Previews::cardSource('recipe')->card('kubba-sajiyeh');

        expect($meta['robots'])->toBe('index, follow')
            ->and($meta['title'])->toBe('كبة صاجية حلبية (حلب) | وصفاتنا')
            ->and($meta['og_title'])->toBe('كبة صاجية حلبية')
            ->and($meta['type'])->toBe('article')
            ->and($meta['canonical'])->toBe('https://syrian.zone/recipes/kubba-sajiyeh')
            ->and($meta['image'])->toBe('https://syrian.zone/og/r/recipe/kubba-sajiyeh.jpg?v='.$card->version());

        expect($card)->not->toBeNull()
            ->and($card->format)->toBe('jpg')
            ->and($card->model['kind'])->toBe('photo')
            ->and($card->model['photo'])->toBe('/storage/recipes/kubba.jpg')
            ->and(array_column($card->model['pills'], 'label'))->toBe(['حلب', 'صعبة', '1 ساعة و 30 دقيقة']);

        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
        $webpage = $graph->firstWhere('@type', 'WebPage');
        $entity = $webpage['mainEntity'];

        expect($entity['@type'])->toBe('Recipe')
            ->and($entity['name'])->toBe('كبة صاجية حلبية')
            ->and($entity['description'])->toBe('كبة حلبية تقليدية محشوة باللحم والجوز ومشوية على الصاج.')
            ->and($entity['image'])->toBe(['https://syrian.zone/storage/recipes/kubba.jpg'])
            ->and($entity['author'])->toBe(['@type' => 'Person', 'name' => 'أحمد الحلبي'])
            ->and($entity['recipeCuisine'])->toBe(['المطبخ السوري', 'حلب'])
            ->and($entity['recipeCategory'])->toBe('أطباق رئيسية')
            ->and($entity['keywords'])->toBe('أطباق رئيسية, تراثية')
            ->and($entity['recipeYield'])->toBe('6 أشخاص')
            ->and($entity['totalTime'])->toBe('PT1H30M')
            ->and($entity['recipeIngredient'])->toBe(['2 كوب طحين (منخول)', '500 غ لحم مفروم'])
            ->and($entity['recipeInstructions'])->toHaveCount(2)
            ->and($entity['recipeInstructions'][0]['@type'])->toBe('HowToSection')
            ->and($entity['recipeInstructions'][0]['name'])->toBe('تحضير العجينة')
            ->and($entity['recipeInstructions'][0]['itemListElement'][0])->toBe(['@type' => 'HowToStep', 'text' => 'نقع البرغل']);
    });

    it('omits totalTime when unparseable, skips general city, and emits flat HowToSteps for unnamed groups', function () {
        $general = RecipeCity::create(['name' => 'غير محدد', 'slug' => 'general']);
        $anon = RecipeAnonymousAuthor::create(['name' => 'أم كريم']);

        $recipe = makeSeoRecipe([
            'name' => 'مجدرة برغل',
            'slug' => 'mujaddara-bulgur',
            'description' => null,
            'image_path' => null,
            'time_needed' => [['label' => 'الوقت الكلي', 'value' => 'حسب الرغبة']],
            'recipe_city_id' => $general->id,
            'anonymous_author_id' => $anon->id,
            'is_anonymous' => true,
            'steps' => [['name' => null, 'items' => ['سلق العدس', 'إضافة البرغل']]],
        ]);

        $meta = seoMetaFor('/recipes/mujaddara-bulgur');
        $card = Previews::cardSource('recipe')->card('mujaddara-bulgur');

        expect($card->format)->toBe('png')
            ->and($card->model)->not->toHaveKey('photo')
            ->and(array_column($card->model['pills'], 'label'))->toBe(['متوسطة', 'حسب الرغبة']);

        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
        $entity = $graph->firstWhere('@type', 'WebPage')['mainEntity'];

        expect($entity['author'])->toBe(['@type' => 'Person', 'name' => 'أم كريم'])
            ->and($entity['recipeCuisine'])->toBe('المطبخ السوري')
            ->and($entity)->not->toHaveKey('totalTime')
            ->and($entity)->not->toHaveKey('image')
            ->and($entity['recipeInstructions'])->toBe([
                ['@type' => 'HowToStep', 'text' => 'سلق العدس'],
                ['@type' => 'HowToStep', 'text' => 'إضافة البرغل'],
            ]);
    });

    it('handles /recipes/{slug}/variations with distinct title, canonical, and 4-level breadcrumbs', function () {
        makeSeoRecipe([
            'name' => 'فتوش شامي',
            'slug' => 'fattoush-shami',
        ]);

        $meta = seoMetaFor('/recipes/fattoush-shami/variations');
        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
        $crumbs = $graph->firstWhere('@type', 'BreadcrumbList')['itemListElement'];

        expect($meta['title'])->toBe('نسخ أخرى من فتوش شامي — وصفاتنا')
            ->and($meta['canonical'])->toBe('https://syrian.zone/recipes/fattoush-shami/variations')
            ->and($meta['robots'])->toBe('index, follow')
            ->and(array_column($crumbs, 'name'))->toBe(['الرئيسية', 'وصفاتنا', 'فتوش شامي', 'نسخ أخرى'])
            ->and($crumbs[2]['item'])->toBe('https://syrian.zone/recipes/fattoush-shami')
            ->and($crumbs[3]['item'])->toBe('https://syrian.zone/recipes/fattoush-shami/variations');
    });

    it('marks non-approved remembered recipes as noindex without exposing card or Recipe schema', function () {
        $draft = makeSeoRecipe([
            'name' => 'وصفة قيد المراجعة',
            'slug' => 'pending-recipe-1',
            'status' => Recipe::STATUS_PENDING,
            'approved_at' => null,
        ]);

        expect(seoMetaFor('/recipes/pending-recipe-1')['title'])->toBe(config('seo.default_title'))
            ->and(Previews::cardSource('recipe')->card('pending-recipe-1'))->toBeNull();

        $request = Request::create('/recipes/pending-recipe-1', 'GET');
        SeoMeta::remember($request, 'recipe', $draft);
        $meta = SeoMeta::resolve($request);
        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);

        expect($meta['robots'])->toBe('noindex, follow')
            ->and($meta['title'])->toBe('وصفة قيد المراجعة | وصفاتنا')
            ->and($meta['image'])->toBe('https://syrian.zone'.StaticCards::url('recipes'))
            ->and($graph->firstWhere('@type', 'WebPage'))->not->toHaveKey('mainEntity');
    });

    it('skips static recipe sub-routes', function () {
        $resolver = app(RecipePreview::class);
        foreach (['cities', 'lists', 'meal-plans', 'authors', 'randomizer', 'about', 'create', 'llms-full.txt', 'kibbeh.md'] as $segment) {
            expect($resolver->resolve(Request::create('/recipes/'.$segment, 'GET'), '/recipes/'.$segment))->toBeNull();
        }
    });
});

describe('RecipeCityPreview', function () {
    it('renders governorate map art, CollectionPage JSON-LD, and breadcrumbs, and noindexes empty cities', function () {
        $homs = RecipeCity::create(['name' => 'حمص', 'slug' => 'homs', 'governorate_id' => 'homs']);
        $general = RecipeCity::create(['name' => 'عام', 'slug' => 'general', 'governorate_id' => null]);
        $empty = RecipeCity::create(['name' => 'إدلب', 'slug' => 'idlib', 'governorate_id' => 'idlib']);

        $r1 = makeSeoRecipe(['name' => 'حلاوة الجبن', 'slug' => 'halawat-al-jibn', 'recipe_city_id' => $homs->id]);
        makeSeoRecipe(['name' => 'وصفة مسودة', 'slug' => 'draft-in-idlib', 'recipe_city_id' => $empty->id, 'status' => Recipe::STATUS_DRAFT, 'approved_at' => null]);
        makeSeoRecipe(['name' => 'وصفة عامة', 'slug' => 'general-recipe', 'recipe_city_id' => $general->id]);

        $meta = seoMetaFor('/recipes/cities/homs');
        $card = Previews::cardSource('recipe_city')->card('homs');
        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
        $collection = $graph->firstWhere('@type', 'CollectionPage');
        $crumbs = $graph->firstWhere('@type', 'BreadcrumbList')['itemListElement'];

        expect($meta['robots'])->toBe('index, follow')
            ->and($meta['canonical'])->toBe('https://syrian.zone/recipes/cities/homs')
            ->and($meta['image'])->toBe('https://syrian.zone/og/r/recipe_city/homs.png?v='.$card->version())
            ->and($card->model['kind'])->toBe('split')
            ->and($card->model['art'])->toBe(['type' => 'map', 'highlight' => 'homs'])
            ->and($collection['mainEntity']['@type'])->toBe('ItemList')
            ->and($collection['mainEntity']['numberOfItems'])->toBe(1)
            ->and($collection['mainEntity']['itemListElement'][0]['url'])->toBe('https://syrian.zone/recipes/'.$r1->slug)
            ->and(array_column($crumbs, 'name'))->toBe(['الرئيسية', 'وصفاتنا', 'المدن', 'حمص']);

        $generalCard = Previews::cardSource('recipe_city')->card('general');
        expect($generalCard->model['art'])->toBe(['type' => 'icon', 'icon' => 'recipes']);

        $emptyMeta = seoMetaFor('/recipes/cities/idlib');
        expect($emptyMeta['robots'])->toBe('noindex, follow');
    });
});

describe('RecipeListPreview', function () {
    it('indexes public approved non-empty lists and noindexes empty, private, or unapproved lists', function () {
        $owner = User::factory()->create();
        $approvedRecipe = makeSeoRecipe(['name' => 'شيش برك', 'slug' => 'shish-barak']);
        $draftRecipe = makeSeoRecipe(['name' => 'مسودة', 'slug' => 'draft-item', 'status' => Recipe::STATUS_DRAFT, 'approved_at' => null]);

        $publicList = RecipeList::create([
            'user_id' => $owner->id,
            'name' => 'أطباق رمضانية',
            'slug' => 'ramadan-list',
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);
        RecipeListItem::create(['recipe_list_id' => $publicList->id, 'recipe_id' => $approvedRecipe->id, 'sort_order' => 0]);
        RecipeListItem::create(['recipe_list_id' => $publicList->id, 'recipe_id' => $draftRecipe->id, 'sort_order' => 1]);

        $emptyList = RecipeList::create([
            'user_id' => $owner->id,
            'name' => 'قائمة فارغة',
            'slug' => 'empty-list',
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);

        $privateList = RecipeList::create([
            'user_id' => $owner->id,
            'name' => 'قائمة خاصة',
            'slug' => 'private-list',
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);

        $meta = seoMetaFor('/recipes/lists/'.$publicList->id);
        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
        $collection = $graph->firstWhere('@type', 'CollectionPage');

        expect($meta['robots'])->toBe('index, follow')
            ->and($meta['canonical'])->toBe('https://syrian.zone/recipes/lists/'.$publicList->id)
            ->and($collection['mainEntity']['numberOfItems'])->toBe(1)
            ->and($collection['mainEntity']['itemListElement'][0]['name'])->toBe('شيش برك');

        expect(seoMetaFor('/recipes/lists/'.$emptyList->id)['robots'])->toBe('noindex, follow')
            ->and(seoMetaFor('/recipes/lists/'.$privateList->id)['title'])->toBe(config('seo.default_title'));
    });
});

describe('RecipeAuthorPreview', function () {
    it('indexes active contributors with approved non-anonymous recipes and noindexes authors with zero', function () {
        $activeAuthor = User::factory()->create(['name' => 'ليلى الشامية']);
        $zeroAuthor = User::factory()->create(['name' => 'مستخدم جديد']);
        $deletedAuthor = User::factory()->create(['name' => 'محذوف', 'deleted_at' => now()]);

        makeSeoRecipe(['name' => 'مقلوبة باذنجان', 'slug' => 'maqluba', 'user_id' => $activeAuthor->id, 'is_anonymous' => false]);
        makeSeoRecipe(['name' => 'وصفة مجهولة', 'slug' => 'anon-by-zero', 'user_id' => $zeroAuthor->id, 'is_anonymous' => true]);
        makeSeoRecipe(['name' => 'وصفة مسودة', 'slug' => 'draft-by-zero', 'user_id' => $zeroAuthor->id, 'is_anonymous' => false, 'status' => Recipe::STATUS_DRAFT, 'approved_at' => null]);

        $meta = seoMetaFor('/recipes/authors/'.$activeAuthor->id);
        $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
        $profile = $graph->firstWhere('@type', 'ProfilePage');
        $itemList = $graph->firstWhere('@type', 'ItemList');

        expect($meta['robots'])->toBe('index, follow')
            ->and($meta['type'])->toBe('profile')
            ->and($meta['canonical'])->toBe('https://syrian.zone/recipes/authors/'.$activeAuthor->id)
            ->and($profile['mainEntity']['@type'])->toBe('Person')
            ->and($profile['mainEntity']['name'])->toBe('ليلى الشامية')
            ->and($itemList['numberOfItems'])->toBe(1);

        expect(seoMetaFor('/recipes/authors/'.$zeroAuthor->id)['robots'])->toBe('noindex, follow')
            ->and(seoMetaFor('/recipes/authors/'.$deletedAuthor->id)['title'])->toBe(config('seo.default_title'));
    });
});

describe('MealPlanSharedPreview', function () {
    it('previews public shared meal plans as always noindex and ignores private plans', function () {
        $owner = User::factory()->create();

        $publicPlan = MealPlan::create([
            'user_id' => $owner->id,
            'name' => 'خطة الأسبوع الأول',
            'slug' => 'week-1-plan',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-07',
            'is_public' => true,
            'share_token' => 'sharetoken123',
        ]);

        $privatePlan = MealPlan::create([
            'user_id' => $owner->id,
            'name' => 'خطة خاصة',
            'slug' => 'private-plan',
            'start_date' => '2026-12-01',
            'end_date' => '2026-12-07',
            'is_public' => false,
            'share_token' => 'privatetoken456',
        ]);

        $meta = seoMetaFor('/recipes/meal-plans/shared/sharetoken123');
        expect($meta['robots'])->toBe('noindex, follow')
            ->and($meta['og_title'])->toBe('خطة الأسبوع الأول')
            ->and($meta['image'])->toBe('https://syrian.zone'.StaticCards::url('recipes-meal-plans'));

        expect(seoMetaFor('/recipes/meal-plans/shared/'.$privatePlan->share_token)['title'])
            ->toBe(config('seo.default_title'));
    });
});

describe('Recipe Sitemaps, LlmsTxt, and GlobalSearch', function () {
    it('includes approved recipes, non-empty cities, public non-empty lists, and active authors in SitemapBuilder', function () {
        $author = User::factory()->create();
        $anonOnlyAuthor = User::factory()->create();
        $deletedAuthor = User::factory()->create(['deleted_at' => now()]);

        $cityWithRecipe = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $emptyCity = RecipeCity::create(['name' => 'الرقة', 'slug' => 'raqqa']);

        $approved = makeSeoRecipe([
            'name' => 'كبة مشوية',
            'slug' => 'grilled-kubba',
            'recipe_city_id' => $cityWithRecipe->id,
            'user_id' => $author->id,
        ]);
        $draft = makeSeoRecipe([
            'name' => 'مسودة',
            'slug' => 'draft-recipe',
            'recipe_city_id' => $emptyCity->id,
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);
        makeSeoRecipe([
            'name' => 'وصفة مجهولة',
            'slug' => 'anon-only-recipe',
            'user_id' => $anonOnlyAuthor->id,
            'is_anonymous' => true,
        ]);
        makeSeoRecipe([
            'name' => 'وصفة محذوف',
            'slug' => 'deleted-user-recipe',
            'user_id' => $deletedAuthor->id,
            'is_anonymous' => false,
        ]);

        $publicList = RecipeList::create([
            'user_id' => $author->id,
            'name' => 'مختارات',
            'slug' => 'picks',
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);
        RecipeListItem::create(['recipe_list_id' => $publicList->id, 'recipe_id' => $approved->id, 'sort_order' => 0]);

        $emptyList = RecipeList::create([
            'user_id' => $author->id,
            'name' => 'فارغة',
            'slug' => 'empty',
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);

        $paths = collect(app(SitemapBuilder::class)->build())->pluck('path')->all();

        expect($paths)->toContain(
            '/recipes',
            '/recipes/cities',
            '/recipes/lists',
            '/recipes/meal-plans',
            '/recipes/randomizer',
            '/recipes/about',
            '/recipes/grilled-kubba',
            '/recipes/cities/aleppo',
            '/recipes/lists/'.$publicList->id,
            '/recipes/authors/'.$author->id,
        )->not->toContain(
            '/recipes/'.$draft->slug,
            '/recipes/cities/raqqa',
            '/recipes/lists/'.$emptyList->id,
            '/recipes/authors/'.$anonOnlyAuthor->id,
            '/recipes/authors/'.$deletedAuthor->id,
        );
    });

    it('includes approved recipes with photos in ImageSitemapBuilder and skips drafts or imageless recipes', function () {
        makeSeoRecipe(['name' => 'فتة حمص', 'slug' => 'fatteh-hummus', 'image_path' => 'recipes/fatteh.jpg']);
        makeSeoRecipe(['name' => 'بلا صورة', 'slug' => 'no-photo-recipe', 'image_path' => null]);
        makeSeoRecipe(['name' => 'مسودة بصورة', 'slug' => 'draft-photo-recipe', 'image_path' => 'recipes/draft.jpg', 'status' => Recipe::STATUS_DRAFT, 'approved_at' => null]);

        $entries = collect(app(ImageSitemapBuilder::class)->build())->keyBy('path');

        expect($entries)->toHaveKey('/recipes/fatteh-hummus')
            ->and($entries['/recipes/fatteh-hummus']->images)->toBe(['https://syrian.zone/storage/recipes/fatteh.jpg'])
            ->and($entries)->not->toHaveKey('/recipes/no-photo-recipe')
            ->and($entries)->not->toHaveKey('/recipes/draft-photo-recipe');
    });

    it('documents recipes markdown endpoints in LlmsTxt', function () {
        $text = app(LlmsTxt::class)->render();

        expect($text)->toContain('/recipes')
            ->and($text)->toContain('/recipes/llms-full.txt')
            ->and($text)->toContain('/recipes/{slug}.md');
    });

    it('returns matching approved recipes in GlobalSearch with Arabic folding and excludes drafts', function () {
        $aleppo = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
        $pistachio = RecipeIngredient::create(['name' => 'فستق حلبي']);

        $byName = makeSeoRecipe([
            'name' => 'حلاوة أحمد الحلبية',
            'slug' => 'halawat-ahmad',
            'recipe_city_id' => $aleppo->id,
            'difficulty' => 'سهلة',
            'image_path' => 'recipes/halawa.jpg',
        ]);
        $byIngredient = makeSeoRecipe([
            'name' => 'معمول العيد',
            'slug' => 'maamoul-eid',
            'description' => 'معمول سوري فاخر',
        ], [$pistachio]);
        makeSeoRecipe([
            'name' => 'حلاوة أحمد مسودة',
            'slug' => 'draft-halawa',
            'status' => Recipe::STATUS_DRAFT,
            'approved_at' => null,
        ]);

        $search = app(GlobalSearch::class);

        $short = $search->results('أ');
        expect($short['recipes'])->toBe([]);

        $nameMatches = $search->results('احمد')['recipes'];
        expect($nameMatches)->toHaveCount(1)
            ->and($nameMatches[0]['id'])->toBe($byName->id)
            ->and($nameMatches[0]['slug'])->toBe('halawat-ahmad')
            ->and($nameMatches[0]['cityName'])->toBe('حلب')
            ->and($nameMatches[0]['difficulty'])->toBe('سهلة')
            ->and($nameMatches[0]['imageThumbUrl'])->toBe('/storage/recipes/halawa.jpg');

        $ingredientMatches = $search->results('فستق')['recipes'];
        expect($ingredientMatches)->toHaveCount(1)
            ->and($ingredientMatches[0]['id'])->toBe($byIngredient->id);
    });
});
