<?php

use App\Models\Recipe;
use App\Models\RecipeCity;
use App\Models\RecipeTag;
use App\Models\User;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| Every public read answers what the contract documents
|--------------------------------------------------------------------------
|
| ApiContractTest and the files beside this one check endpoints one by one,
| with data that fills every part of the shape. This sweep is the net under
| them: every GET in the spec that takes no path parameter is called, as a
| guest or as a signed-in user where the spec asks for one, and its real body
| is validated against its documented schema. A new endpoint is swept the day
| it is added, without anyone remembering to list it.
|
| An operation is left out only for a stated reason (SWEEP_SKIPS), and the
| last test fails when a skip no longer names a real operation.
|
*/

/** Query parameters an operation requires. */
const SWEEP_QUERIES = [
    '/v1/places/nearby' => ['lat' => 33.5138, 'lng' => 36.2765],
    '/v1/transit/stops/nearby' => ['lat' => 33.5138, 'lng' => 36.2765],
    '/v1/places/geocode' => ['q' => 'دمشق'],
    '/v1/transit/pois' => ['q' => 'مسجد'],
    '/v1/search/global' => ['q' => 'دمشق'],
];

/** Operations the sweep cannot call here, and why. */
const SWEEP_SKIPS = [
    '/v1/metrics' => 'Prometheus text, not JSON.',
    '/v1/transit/cities' => 'PostGIS SQL; the test database is SQLite.',
    '/v1/transit/stops/nearby' => 'PostGIS SQL; the test database is SQLite.',
    '/v1/weather' => 'Needs its upstream fixture: covered in WeatherTest.',
    '/v1/prayer-times' => 'Needs its upstream fixture: covered in PrayerTest.',
    '/v1/feed' => 'Needs its upstream fixture: covered in the feed tests.',
    '/v1/answers' => 'Needs its upstream fixture.',
    '/v1/events/today' => 'Needs its upstream fixture.',
    '/v1/app-icon' => 'Needs a store id and its upstream fixture: covered in AppIconTest.',
    '/v1/atlas/environment' => 'Needs its upstream fixture: covered in AtlasApiTest and ApiContractTest.',
];

/** @return list<array{0: string, 1: bool}> [path, needs a signed-in user] */
function sweptOperations(): array
{
    $operations = [];

    foreach (contractSpec()['paths'] as $path => $methods) {
        if (! isset($methods['get']) || str_contains($path, '{') || str_starts_with($path, '/v1/admin/')) {
            continue;
        }

        $operations[] = [$path, ($methods['get']['security'] ?? []) !== []];
    }

    return $operations;
}

it('answers each public read with its documented shape', function () {
    Http::fake(['*' => Http::response([], 200)]);
    $user = User::factory()->create();
    $recipeCity = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus', 'governorate_id' => 'damascus']);
    $recipeTag = RecipeTag::create(['name' => 'مقبلات', 'slug' => 'appetizers']);
    $sweepRecipe = Recipe::create([
        'name' => 'تبولة دمشقية',
        'slug' => 'tabbouleh-sweep',
        'difficulty' => 'سهلة',
        'time_needed' => [['label' => 'التحضير', 'value' => '15 دقيقة']],
        'steps' => [['name' => null, 'items' => ['افرم البقدونس ناعماً']]],
        'recipe_city_id' => $recipeCity->id,
        'status' => Recipe::STATUS_APPROVED,
        'approved_at' => now(),
    ]);
    $sweepRecipe->tags()->sync([$recipeTag->id]);
    $broken = [];
    $swept = 0;

    foreach (sweptOperations() as [$path, $signedIn]) {
        if (isset(SWEEP_SKIPS[$path])) {
            continue;
        }

        app('auth')->forgetGuards();
        $query = isset(SWEEP_QUERIES[$path]) ? '?'.http_build_query(SWEEP_QUERIES[$path]) : '';
        $response = ($signedIn ? $this->actingAs($user) : $this)->getJson('/api'.$path.$query);

        if ($response->status() !== 200) {
            $broken[] = "GET {$path}: answered {$response->status()}, not 200";

            continue;
        }

        $violations = contractViolations(
            json_decode((string) $response->getContent(), false, flags: JSON_THROW_ON_ERROR),
            contractResponseSchema('GET', $path),
        );

        foreach ($violations as $violation) {
            $broken[] = "GET {$path}: {$violation}";
        }

        $swept++;
    }

    expect($broken)->toBe([])->and($swept)->toBeGreaterThan(30);
});

it('skips only operations that exist', function () {
    $paths = array_column(sweptOperations(), 0);

    expect(array_values(array_diff(array_keys(SWEEP_SKIPS), $paths)))->toBe([])
        ->and(array_values(array_diff(array_keys(SWEEP_QUERIES), $paths)))->toBe([]);
});
