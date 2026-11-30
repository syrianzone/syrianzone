<?php

use App\Services\Wildlife\WildlifeData;
use Illuminate\Routing\Middleware\ThrottleRequests;

/*
|--------------------------------------------------------------------------
| The public wildlife API matches its documented contract
|--------------------------------------------------------------------------
|
| The shape is WildlifeData's documented return type, which the /wild pages
| and the API share. The migration imports the seed species, so these run it
| against every real record.
|
*/

it('answers the hub in the documented shape, and filters it', function () {
    $hub = $this->getJson('/api/v1/wildlife')->assertOk();
    assertMatchesContract($hub, 'GET', '/v1/wildlife');
    $cards = collect($hub->json('data.species'));
    expect($hub->json('meta.count'))->toBe($cards->count())->toBeGreaterThan(0);

    $first = $cards->first();
    $slugs = fn (string $query) => collect($this->getJson('/api/v1/wildlife?'.$query)->assertOk()->json('data.species'))->pluck('slug')->all();

    // Each filter returns exactly the cards that match it, not just a list
    // that happens to contain the first one.
    expect($slugs('group='.$first['group']))
        ->toBe($cards->where('group', $first['group'])->pluck('slug')->all());

    $category = $first['iucn']['category'];
    expect($slugs('status='.$category))
        ->toBe($cards->filter(fn ($c) => $c['iucn']['category'] === $category || $c['syriaStatus'] === $category)->pluck('slug')->all())
        ->and(count($slugs('status='.$category)))->toBeLessThan($cards->count());

    expect($slugs('q='.urlencode($first['scientific'])))->toBe([$first['slug']]);
    $byArabicName = $slugs('q='.urlencode($first['nameAr']));
    expect($byArabicName)->toContain($first['slug'])->and(count($byArabicName))->toBeLessThan($cards->count());
    expect($slugs('q=no-such-animal-anywhere'))->toBe([]);
});

it('answers every species in the documented shape', function () {
    $slugs = array_column(app(WildlifeData::class)->all(), 'slug');
    expect($slugs)->not->toBeEmpty();

    // More species than the per-minute limit; the limit has its own tests.
    $this->withoutMiddleware(ThrottleRequests::class);

    foreach ($slugs as $slug) {
        assertMatchesContract(
            $this->getJson("/api/v1/wildlife/{$slug}")->assertOk()->assertJsonPath('data.species.slug', $slug),
            'GET',
            '/v1/wildlife/{slug}',
        );
    }

    $this->getJson('/api/v1/wildlife/not-a-species')->assertNotFound();
});
