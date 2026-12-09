<?php

use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeTag;
use App\Services\Recipes\RecipeOfTheDay;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

beforeEach(function () {
    Cache::flush();
});

function createApprovedRecipe(array $attributes = [], ?RecipeCity $city = null, array $tags = []): Recipe
{
    static $seq = 1;
    $n = $seq++;

    $recipe = Recipe::create(array_merge([
        'name' => "وصفة {$n}",
        'slug' => "recipe-{$n}",
        'image_path' => "recipes/recipe-{$n}.webp",
        'recipe_city_id' => $city?->id,
        'time_needed' => null,
        'difficulty' => 'سهلة',
        'steps' => [['name' => null, 'items' => ['الخطوة الأولى']]],
        'status' => Recipe::STATUS_APPROVED,
        'approved_at' => now(),
    ], $attributes));

    if ($tags !== []) {
        $recipe->tags()->sync(collect($tags)->pluck('id')->all());
    }

    return $recipe;
}

test('normalizes a realistic payload', function () {
    $city = RecipeCity::create(['name' => 'حلب', 'slug' => 'aleppo']);
    $tag = RecipeTag::create(['name' => 'حلويات', 'slug' => 'hloyat']);

    $recipe = createApprovedRecipe([
        'name' => 'معمول تمر',
        'slug' => 'maamol-tmr-1v4hnP',
        'image_path' => 'recipes/maamol-tmr-1v4hnP.webp',
        'difficulty' => 'متوسطة',
        'time_needed' => ['تحضير الطبق' => '١٠ دقائق', 'تحضير الكاسترد' => '20 دقيقة'],
    ], $city, [$tag]);

    $response = $this->getJson('/api/v1/recipes/today')
        ->assertOk()
        ->assertHeader('Cache-Control', 'max-age=1800, public');

    $response->assertJson(['data' => [
        'id' => $recipe->id,
        'name' => 'معمول تمر',
        'url' => '/recipes/maamol-tmr-1v4hnP',
        'image_url' => '/storage/recipes/maamol-tmr-1v4hnP.webp',
        'city' => 'حلب',
        'difficulty' => 'متوسطة',
        'tags' => ['حلويات'],
    ]]);

    $response->assertJsonPath('data.time_needed', [
        ['label' => 'تحضير الطبق', 'value' => '10 دقائق'],
        ['label' => 'تحضير الكاسترد', 'value' => '20 دقيقة'],
    ]);
});

test('nulls out an unspecified city named غير محدد or with slug general', function () {
    $unspecified = RecipeCity::create(['name' => 'غير محدد', 'slug' => 'unspecified']);
    createApprovedRecipe(['slug' => 'unspecified-city-recipe'], $unspecified);

    $this->getJson('/api/v1/recipes/today')
        ->assertOk()
        ->assertJsonPath('data.city', null);

    Cache::flush();
    Recipe::query()->delete();

    $general = RecipeCity::create(['name' => 'عام', 'slug' => 'general']);
    createApprovedRecipe(['slug' => 'general-city-recipe'], $general);

    $this->getJson('/api/v1/recipes/today')
        ->assertOk()
        ->assertJsonPath('data.city', null);
});

test('the same date always yields the same recipe', function () {
    for ($i = 1; $i <= 30; $i++) {
        createApprovedRecipe(['name' => "وصفة يومية {$i}", 'slug' => "daily-{$i}"]);
    }

    $this->travelTo('2026-07-20 08:00:00');
    $first = $this->getJson('/api/v1/recipes/today')->assertOk()->json('data.id');

    Cache::flush();
    $this->travelTo('2026-07-20 23:59:00');
    $second = $this->getJson('/api/v1/recipes/today')->assertOk()->json('data.id');

    expect($second)->toBe($first);
});

test('a different date yields a different pick across the pool', function () {
    for ($i = 1; $i <= 90; $i++) {
        createApprovedRecipe(['name' => "وصفة {$i}", 'slug' => "pool-{$i}"]);
    }

    $picks = [];
    foreach (['2026-07-20', '2026-07-21', '2026-07-22', '2026-07-23', '2026-07-24'] as $day) {
        Cache::flush();
        $this->travelTo("{$day} 09:00:00");
        $picks[] = $this->getJson('/api/v1/recipes/today')->assertOk()->json('data.id');
    }

    expect(array_unique($picks))->toHaveCount(count($picks));
});

test('caches a successful response without requerying the database', function () {
    createApprovedRecipe(['name' => 'كبة مقلية', 'slug' => 'kibbeh-fried']);
    $this->travelTo('2026-07-20 08:00:00');

    $this->getJson('/api/v1/recipes/today')->assertOk();

    DB::flushQueryLog();
    DB::enableQueryLog();

    $this->getJson('/api/v1/recipes/today')->assertOk();

    expect(DB::getQueryLog())->toBeEmpty();
    DB::disableQueryLog();
});

test('the cache expires with the day and forgetForDay invalidates it', function () {
    for ($i = 1; $i <= 90; $i++) {
        createApprovedRecipe(['name' => "وصفة {$i}", 'slug' => "exp-{$i}"]);
    }

    $this->travelTo('2026-07-20 08:00:00');
    $before = $this->getJson('/api/v1/recipes/today')->assertOk()->json('data.id');

    $this->travelTo('2026-07-21 00:05:00');
    $after = $this->getJson('/api/v1/recipes/today')->assertOk()->json('data.id');

    expect($after)->not->toBe($before);

    expect(Cache::has('recipe-of-the-day:v3:2026-07-21'))->toBeTrue();
    RecipeOfTheDay::forgetForDay('2026-07-21');
    expect(Cache::has('recipe-of-the-day:v3:2026-07-21'))->toBeFalse();
});

test('returns 502 and does not cache when no approved recipes exist', function () {
    $this->travelTo('2026-07-20 08:00:00');

    createApprovedRecipe(['status' => Recipe::STATUS_PENDING, 'approved_at' => null, 'slug' => 'pending-only']);

    $this->getJson('/api/v1/recipes/today')
        ->assertStatus(502)
        ->assertJsonPath('message', 'تعذر تحميل وصفة اليوم');

    expect(Cache::has('recipe-of-the-day:v3:2026-07-20'))->toBeFalse();

    createApprovedRecipe(['name' => 'فتوش', 'slug' => 'fattoush']);

    $this->getJson('/api/v1/recipes/today')
        ->assertOk()
        ->assertJsonPath('data.name', 'فتوش');
});

test('answers its documented shape in the envelope', function () {
    $city = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus']);
    $tag = RecipeTag::create(['name' => 'مقبلات', 'slug' => 'appetizers']);
    createApprovedRecipe([
        'name' => 'تبولة',
        'slug' => 'tabbouleh',
        'time_needed' => ['التحضير' => '15 دقيقة'],
    ], $city, [$tag]);

    $response = $this->getJson('/api/v1/recipes/today')->assertOk();

    expect(array_keys($response->json()))->toBe(['data'])
        ->and(array_keys($response->json('data')))->toBe(['id', 'name', 'url', 'image_url', 'city', 'time_needed', 'difficulty', 'tags']);

    assertMatchesContract($response, 'GET', '/v1/recipes/today');
});
