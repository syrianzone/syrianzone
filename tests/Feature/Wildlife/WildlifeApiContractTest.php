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
    $byGroup = $this->getJson('/api/v1/wildlife?group='.$first['group'])->assertOk();
    expect(collect($byGroup->json('data.species'))->pluck('group')->unique()->all())->toBe([$first['group']]);

    $byStatus = $this->getJson('/api/v1/wildlife?status='.$first['iucn']['category'])->assertOk();
    expect(collect($byStatus->json('data.species'))->pluck('slug'))->toContain($first['slug']);

    $byName = $this->getJson('/api/v1/wildlife?q='.urlencode($first['nameAr']))->assertOk();
    expect(collect($byName->json('data.species'))->pluck('slug'))->toContain($first['slug']);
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
