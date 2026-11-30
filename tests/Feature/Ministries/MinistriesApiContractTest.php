<?php

use App\Models\OfficialEntity;
use App\Services\Ministries\MinistryDirectoryService;

/*
|--------------------------------------------------------------------------
| The public ministries API matches its documented contract
|--------------------------------------------------------------------------
|
| The shape is MinistryDirectoryService's documented return type, which the
| page and the API share. These run it against the real dataset, so a field
| the docblock gets wrong fails here.
|
*/

it('answers the index in the documented shape, and filters it', function () {
    $all = $this->getJson('/api/v1/ministries')->assertOk();
    assertMatchesContract($all, 'GET', '/v1/ministries');
    expect($all->json('meta.count'))->toBe(count($all->json('data.all_ministries')))->toBeGreaterThan(0);

    $sovereign = $this->getJson('/api/v1/ministries?kind=sovereign')->assertOk();
    expect(collect($sovereign->json('data.all_ministries'))->pluck('kind')->unique()->all())->toBe(['sovereign'])
        ->and($sovereign->json('meta.filters.kind'))->toBe('sovereign');

    // The search reaches the current holder's name.
    $minister = collect($all->json('data.all_ministries'))->first(fn ($m) => $m['current_holder'] !== null);
    $found = $this->getJson('/api/v1/ministries?q='.urlencode($minister['current_holder']['name']))->assertOk();
    expect(collect($found->json('data.all_ministries'))->pluck('slug'))->toContain($minister['slug']);
});

it('answers every ministry in the documented shape', function () {
    foreach (app(MinistryDirectoryService::class)->slugs() as $slug) {
        assertMatchesContract(
            $this->getJson("/api/v1/ministries/{$slug}")->assertOk()->assertJsonPath('meta.slug', $slug),
            'GET',
            '/v1/ministries/{slug}',
        );
    }

    $this->getJson('/api/v1/ministries/not-a-ministry')->assertNotFound();
});

it('keeps an official account\'s socials a JSON object when it has none', function () {
    $raw = collect(app(MinistryDirectoryService::class)->allRaw())->first(fn ($m) => is_string($m['official_entity_id'] ?? null));
    OfficialEntity::factory()->create([
        'id' => $raw['official_entity_id'], 'name' => 'Ministry', 'name_ar' => 'وزارة', 'socials' => [],
    ]);

    $res = $this->getJson("/api/v1/ministries/{$raw['slug']}")->assertOk();
    assertMatchesContract($res, 'GET', '/v1/ministries/{slug}');
    expect($res->getContent())->toContain('"socials":{}');
});
