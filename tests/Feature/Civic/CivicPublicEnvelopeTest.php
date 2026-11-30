<?php

use App\Models\Crossing;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| The public civic API answers {data, meta} and matches its contract
|--------------------------------------------------------------------------
|
| Crossings and House members each read the table and fall back to a
| snapshot (crossings.json, the House CSV) while the table is empty. Both
| sources must give the same documented shape.
|
*/

beforeEach(fn () => Cache::flush());

it('answers the crossings list and detail from the JSON snapshot', function () {
    $list = $this->getJson('/api/v1/crossings')->assertOk();
    assertMatchesContract($list, 'GET', '/v1/crossings');
    expect($list->json('meta.total'))->toBe(count($list->json('data')))->toBeGreaterThan(0)
        ->and($list->json('meta.source_url'))->toBeString();

    $slug = $list->json('data.0.slug');
    $one = $this->getJson("/api/v1/crossings/{$slug}")->assertOk()->assertJsonPath('data.slug', $slug);
    assertMatchesContract($one, 'GET', '/v1/crossings/{slug}');
});

it('answers the crossings list and detail from the table in the same shape', function () {
    Crossing::create(['slug' => 'nassib', 'name_ar' => 'نصيب', 'type' => 'crossing', 'status' => 'open', 'sort_order' => 1, 'is_active' => true, 'lat' => 32.5, 'lng' => 36.2]);
    Crossing::create(['slug' => 'hidden', 'name_ar' => 'مخفي', 'type' => 'port', 'status' => 'closed', 'sort_order' => 2, 'is_active' => false]);

    $list = $this->getJson('/api/v1/crossings')->assertOk()->assertJsonPath('meta.total', 1);
    assertMatchesContract($list, 'GET', '/v1/crossings');
    expect($list->json('data.0'))->not->toHaveKeys(['meta', 'n', 'intl', 'lon'])->toHaveKey('operation_type');

    assertMatchesContract($this->getJson('/api/v1/crossings/nassib')->assertOk()->assertJsonPath('data.lat', 32.5), 'GET', '/v1/crossings/{slug}');
    $this->getJson('/api/v1/crossings/hidden')->assertNotFound();
    $this->getJson('/api/v1/crossings?type=port')->assertOk()->assertJsonPath('meta.total', 0);
});

it('passes on only the documented keys of a crossing\'s windows and override', function () {
    Crossing::create([
        'slug' => 'jaber', 'name_ar' => 'جابر', 'type' => 'crossing', 'status' => 'closed', 'sort_order' => 1, 'is_active' => true,
        'meta' => [
            'direction' => 'south',
            'opType' => 'مسافرين',
            'windows' => [
                ['h24' => false, 'start' => '08:00', 'end' => '16:00', 'label' => 'صيفي', 'internal_note' => 'x'],
                ['h24' => true],
            ],
            'override' => ['status' => 'closed', 'message' => 'مغلق مؤقتاً', 'set_by' => 'editor@example.org'],
            'editor_only' => 'secret',
        ],
    ]);

    $res = $this->getJson('/api/v1/crossings/jaber')->assertOk();
    assertMatchesContract($res, 'GET', '/v1/crossings/{slug}');

    expect($res->json('data.windows'))->toBe([
        ['h24' => false, 'start' => '08:00', 'end' => '16:00', 'label' => 'صيفي'],
        ['h24' => true],
    ])
        ->and($res->json('data.override'))->toBe(['status' => 'closed', 'message' => 'مغلق مؤقتاً'])
        ->and($res->json('data.direction'))->toBe('south')
        ->and($res->json('data.operation_type'))->toBe('مسافرين')
        ->and($res->getContent())->not->toContain('secret')->not->toContain('internal_note')->not->toContain('editor@example.org');
});

it('answers the sites list and detail', function () {
    SyrianSite::create(['slug' => 'site-a', 'name' => 'موقع', 'url' => 'https://a.example', 'category' => 'gov', 'tags' => ['x'], 'sort_order' => 1, 'is_active' => true]);

    $list = $this->getJson('/api/v1/sites')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.tags', ['x']);
    assertMatchesContract($list, 'GET', '/v1/sites');

    assertMatchesContract($this->getJson('/api/v1/sites/site-a')->assertOk()->assertJsonPath('data.slug', 'site-a'), 'GET', '/v1/sites/{slug}');
    $this->getJson('/api/v1/sites/nope')->assertNotFound();
});

it('answers House members from the CSV snapshot with typed fields', function () {
    $list = $this->getJson('/api/v1/house/members')->assertOk();
    assertMatchesContract($list, 'GET', '/v1/house/members');
    expect($list->json('meta.total'))->toBeGreaterThan(0);

    $number = $list->json('data.0.member_number');
    $one = $this->getJson("/api/v1/house/members/{$number}")->assertOk()->assertJsonPath('data.member_number', $number);
    assertMatchesContract($one, 'GET', '/v1/house/members/{memberNumber}');
});

it('answers House members from the table in the same shape', function () {
    HouseMember2026::create(['name_ar' => 'عضو', 'governorate_ar' => 'دمشق', 'gender' => 'F', 'birth_year' => 1980, 'status' => 'active', 'member_number' => '42']);

    $list = $this->getJson('/api/v1/house/members')->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.birth_year', 1980)->assertJsonPath('data.0.district', null);
    assertMatchesContract($list, 'GET', '/v1/house/members');
    expect($list->json('data.0'))->not->toHaveKeys(['created_at', 'updated_at']);

    assertMatchesContract($this->getJson('/api/v1/house/members/42')->assertOk(), 'GET', '/v1/house/members/{memberNumber}');
});
