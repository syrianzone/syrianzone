<?php

use App\Models\User;
use App\Support\Seo\Preview\Previews;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Inertia\Testing\AssertableInertia as Assert;

const EXPECTED_AMAN_ITEM_IDS = [
    'r01', 'r02', 'r03', 'r04', 'r05', 'r06', 'r07', 'r08', 'r09', 'r10',
    'r11', 'r12', 'r13', 'r14', 'r15', 'r16', 'r17', 'r18', 'r19', 'r20',
    'sim01', 'sim02', 'sim03', 'sim04', 'sim05', 'sim06', 'sim07', 'sim08',
];

test('GET /aman renders the hub without fetching unused stats', function () {
    if (! file_exists(public_path('build/manifest.json'))) {
        $this->withoutVite();
    }

    if (! file_exists(resource_path('js/Pages/Aman/Index.tsx'))) {
        config()->set('inertia.testing.ensure_pages_exist', false);
    }

    $this->get('/aman')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Aman/Index')
            ->missing('initialStats'));
});

test('GET /aman/reels and /aman/simulator render Inertia pages with initialStats', function (string $uri, string $component) {
    if (! file_exists(public_path('build/manifest.json'))) {
        $this->withoutVite();
    }

    if (! file_exists(resource_path("js/Pages/{$component}.tsx"))) {
        config()->set('inertia.testing.ensure_pages_exist', false);
    }

    $this->get($uri)
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component($component)
            ->has('initialStats.items', count(EXPECTED_AMAN_ITEM_IDS))
            ->where('initialStats.items.r01', ['safe' => 0, 'trapped' => 0])
            ->where('initialStats.items.sim01', ['safe' => 0, 'trapped' => 0])
            ->where('initialStats.simulator_scores.0', 0)
            ->where('initialStats.simulator_scores.8', 0)
            ->where('initialStats.total_runs', 0)
            ->where('initialStats.average_score', null));
})->with([
    'reels' => ['/aman/reels', 'Aman/Reels'],
    'simulator' => ['/aman/simulator', 'Aman/Simulator'],
]);

test('GET /aman/checklist renders its Inertia page and disabled /aman/first-aid returns 404', function () {
    if (! file_exists(public_path('build/manifest.json'))) {
        $this->withoutVite();
    }

    if (! file_exists(resource_path('js/Pages/Aman/Checklist.tsx'))) {
        config()->set('inertia.testing.ensure_pages_exist', false);
    }

    $this->get('/aman/checklist')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Aman/Checklist'));

    $this->get('/aman/first-aid')->assertNotFound();
});

test('GET /api/v1/aman/stats returns empty snapshot with all 28 items and simulator scores 0..8', function () {
    $response = $this->getJson('/api/v1/aman/stats')->assertOk();

    $data = $response->json('data');

    expect($response->json())->not->toHaveKey('items')
        ->and($response->json())->not->toHaveKey('simulator_scores');

    expect(array_keys($data['items']))->toBe(EXPECTED_AMAN_ITEM_IDS);
    foreach (EXPECTED_AMAN_ITEM_IDS as $itemId) {
        expect($data['items'][$itemId])->toBe(['safe' => 0, 'trapped' => 0]);
    }

    $expectedScores = [];
    for ($score = 0; $score <= 8; $score++) {
        $expectedScores[(string) $score] = 0;
    }

    expect($data['simulator_scores'])->toBe($expectedScores)
        ->and($data['total_runs'])->toBe(0)
        ->and($data['average_score'])->toBeNull()
        ->and($response->getContent())->toContain('"data":{"items":{"r01":')->toContain('"simulator_scores":{"0":0');
});

test('POST /api/v1/aman/answer increments safe and trapped counters for reels and simulator items and rejects invalid input', function () {
    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'r01',
        'outcome' => 'safe',
    ])
        ->assertOk()
        ->assertJsonPath('data.items.r01.safe', 1)
        ->assertJsonMissingPath('ok')
        ->assertJsonMissingPath('stats')
        ->assertJsonPath('data.items.r01.trapped', 0);

    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'r01',
        'outcome' => 'safe',
    ])
        ->assertOk()
        ->assertJsonPath('data.items.r01.safe', 2)
        ->assertJsonPath('data.items.r01.trapped', 0);

    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'r01',
        'outcome' => 'trapped',
    ])
        ->assertOk()
        ->assertJsonPath('data.items.r01.safe', 2)
        ->assertJsonPath('data.items.r01.trapped', 1);

    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'sim01',
        'outcome' => 'trapped',
    ])
        ->assertOk()
        ->assertJsonPath('data.items.sim01.safe', 0)
        ->assertJsonPath('data.items.sim01.trapped', 1);

    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'sim01',
        'outcome' => 'safe',
    ])
        ->assertOk()
        ->assertJsonPath('data.items.sim01.safe', 1)
        ->assertJsonPath('data.items.sim01.trapped', 1);

    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'unknown-id',
        'outcome' => 'safe',
    ])->assertStatus(422);

    $this->postJson('/api/v1/aman/answer', [
        'item_id' => 'r01',
        'outcome' => 'invalid-outcome',
    ])->assertStatus(422);
});

test('POST /api/v1/aman/result increments score bucket, computes total_runs and average_score, and rejects out-of-range scores', function () {
    $this->postJson('/api/v1/aman/result', ['score' => 0])
        ->assertOk()
        ->assertJsonMissingPath('ok')
        ->assertJsonPath('data.simulator_scores.0', 1)
        ->assertJsonPath('data.total_runs', 1)
        ->assertJsonPath('data.average_score', 0);

    $this->postJson('/api/v1/aman/result', ['score' => 8])
        ->assertOk()
        ->assertJsonPath('data.simulator_scores.8', 1)
        ->assertJsonPath('data.total_runs', 2)
        ->assertJsonPath('data.average_score', 4);

    $this->postJson('/api/v1/aman/result', ['score' => 7])
        ->assertOk()
        ->assertJsonPath('data.simulator_scores.7', 1)
        ->assertJsonPath('data.total_runs', 3)
        ->assertJsonPath('data.average_score', 5);

    $this->postJson('/api/v1/aman/result', ['score' => -1])->assertStatus(422);
    $this->postJson('/api/v1/aman/result', ['score' => 9])->assertStatus(422);
    $this->postJson('/api/v1/aman/result', ['score' => 5.5])->assertStatus(422);
    $this->postJson('/api/v1/aman/result', ['score' => 'invalid'])->assertStatus(422);
});

test('aman stats tables store no user_id or identifying columns even when actingAs a user', function () {
    expect(Schema::getColumnListing('aman_item_stats'))
        ->toBe(['item_id', 'safe_count', 'trapped_count']);

    expect(Schema::getColumnListing('aman_simulator_score_stats'))
        ->toBe(['score', 'runs_count']);

    $user = User::factory()->create();

    $this->actingAs($user)
        ->postJson('/api/v1/aman/answer', [
            'item_id' => 'r10',
            'outcome' => 'trapped',
        ])
        ->assertOk()
        ->assertJsonPath('data.items.r10.trapped', 1);

    $this->actingAs($user)
        ->postJson('/api/v1/aman/result', ['score' => 8])
        ->assertOk()
        ->assertJsonPath('data.simulator_scores.8', 1)
        ->assertJsonPath('data.total_runs', 1)
        ->assertJsonPath('data.average_score', 8);

    expect(DB::table('aman_item_stats')->get()->all())
        ->toHaveCount(1);
    expect(DB::table('aman_simulator_score_stats')->get()->all())
        ->toHaveCount(1);
});

test('the public aman stats read is rate limited on its own counter', function () {
    foreach (range(1, 60) as $i) {
        $this->getJson('/api/v1/aman/stats')->assertOk();
    }

    $this->getJson('/api/v1/aman/stats')->assertStatus(429);
    // Reading the stats does not use up a player's simulator result submission.
    $this->postJson('/api/v1/aman/result', ['score' => 3])->assertOk();
});

test('AmanController passes validated deep-link props for reels and checklists', function () {
    if (! file_exists(public_path('build/manifest.json'))) {
        $this->withoutVite();
    }

    $this->get('/aman/reels?track=post_sanctions&reel=r06')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Aman/Reels')
            ->where('initialTrack', 'post_sanctions')
            ->where('initialReelId', 'r06'));

    // When track and reel conflict, the requested reel wins and falls back to the full deck.
    $this->get('/aman/reels?track=fintech&reel=r06')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Aman/Reels')
            ->where('initialTrack', null)
            ->where('initialReelId', 'r06'));

    $this->get('/aman/reels?track=invalid&reel=nonexistent')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Aman/Reels')
            ->where('initialTrack', null)
            ->where('initialReelId', null));

    $this->get('/aman/checklist?list=wallet_card_safety')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Aman/Checklist')
            ->where('initialListId', 'wallet_card_safety'));
});

test('AmanPreview resolves dynamic OG cards and structured data for checklists, reels, and tracks', function () {
    $base = rtrim((string) config('seo.base_url'), '/');

    // Canonical pages emit ItemList + HowTo structured data
    $baseChecklistMeta = SeoMeta::resolve(Request::create('/aman/checklist', 'GET'));
    $baseChecklistGraph = json_decode($baseChecklistMeta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];
    $checklistList = collect($baseChecklistGraph)->firstWhere('@type', 'ItemList');
    $howTos = collect($baseChecklistGraph)->where('@type', 'HowTo')->values();

    expect($checklistList)->not->toBeNull()
        ->and($checklistList['numberOfItems'])->toBe(4)
        ->and($howTos)->toHaveCount(4);

    $baseReelsMeta = SeoMeta::resolve(Request::create('/aman/reels', 'GET'));
    $baseReelsGraph = json_decode($baseReelsMeta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];
    $reelsList = collect($baseReelsGraph)->firstWhere('@type', 'ItemList');
    expect($reelsList)->not->toBeNull()
        ->and($reelsList['numberOfItems'])->toBe(20);

    // Query-string deep links resolve per-record OG titles, share URLs, and dynamic RecordCard URLs
    $checklistMeta = SeoMeta::resolve(Request::create('/aman/checklist?list=wallet_card_safety', 'GET'));
    expect($checklistMeta['title'])->toContain('حماية شام كاش والبطاقات')
        ->and($checklistMeta['canonical'])->toBe($base.'/aman/checklist')
        ->and($checklistMeta['url'])->toBe($base.'/aman/checklist?list=wallet_card_safety')
        ->and($checklistMeta['image'])->toContain('/og/r/aman/checklist-wallet_card_safety.png');

    $reelMeta = SeoMeta::resolve(Request::create('/aman/reels?reel=r01', 'GET'));
    expect($reelMeta['title'])->toContain('مكالمة «دعم فني» تطلب مشاركة شاشتك')
        ->and($reelMeta['canonical'])->toBe($base.'/aman/reels')
        ->and($reelMeta['url'])->toBe($base.'/aman/reels?reel=r01')
        ->and($reelMeta['image'])->toContain('/og/r/aman/reel-r01.png');

    $trackMeta = SeoMeta::resolve(Request::create('/aman/reels?track=fintech', 'GET'));
    expect($trackMeta['title'])->toContain('المال والمحافظ والبطاقات')
        ->and($trackMeta['canonical'])->toBe($base.'/aman/reels')
        ->and($trackMeta['url'])->toBe($base.'/aman/reels?track=fintech')
        ->and($trackMeta['image'])->toContain('/og/r/aman/track-fintech.png');

    $source = Previews::cardSource('aman');
    expect($source)->not->toBeNull()
        ->and($source->card('checklist-wallet_card_safety'))->not->toBeNull()
        ->and($source->card('reel-r01'))->not->toBeNull()
        ->and($source->card('track-fintech'))->not->toBeNull()
        ->and($source->card('unknown-key'))->toBeNull();
});
