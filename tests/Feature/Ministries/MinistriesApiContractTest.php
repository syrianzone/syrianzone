<?php

use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\OfficialEntity;
use App\Models\Promise;
use App\Models\PromiseSpeaker;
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

it('answers a ministry with its linked official, app and promise in the documented shape', function () {
    // foreign-affairs: its entity is min-foreign and its current holder links
    // to the asaad-al-shaibani CV.
    $speaker = PromiseSpeaker::factory()->create();
    GovtOfficial::create([
        'slug' => 'asaad-al-shaibani', 'full_name_ar' => 'أسعد حسن الشيباني', 'display_name_ar' => 'أسعد الشيباني',
        'office_status' => 'in_office', 'highest_tier' => 'minister', 'publish_status' => 'published',
        'bio_summary_ar' => 'نبذة', 'promise_speaker_id' => $speaker->id,
    ]);
    OfficialEntity::factory()->create(['id' => 'min-foreign', 'name' => 'MoFA', 'name_ar' => 'وزارة الخارجية', 'socials' => ['x' => 'https://x.com/mofa']]);
    GovApp::factory()->create(['id' => 'consular', 'official_entity_id' => 'min-foreign', 'links' => ['website' => 'https://mofa.example']]);
    $promise = Promise::factory()->published()->create(['speaker_id' => $speaker->id]);

    $res = $this->getJson('/api/v1/ministries/foreign-affairs')->assertOk();
    assertMatchesContract($res, 'GET', '/v1/ministries/{slug}');

    expect($res->json('data.ministry.current_holder.govtcvs_slug'))->toBe('asaad-al-shaibani')
        ->and($res->json('data.ministry.current_holder.bio_summary_ar'))->toBe('نبذة')
        ->and($res->json('data.official_accounts.primary.socials'))->toBe(['x' => 'https://x.com/mofa'])
        ->and($res->json('data.gov_apps.0.id'))->toBe('consular')
        ->and($res->json('data.gov_apps.0.website'))->toBe('https://mofa.example')
        ->and($res->json('data.promises.0.number'))->toBe($promise->fresh()->number)
        ->and($res->json('data.promises.0.speaker_slug'))->toBe('asaad-al-shaibani')
        ->and($res->json('data.promises.0.is_current_minister'))->toBeTrue();
});
