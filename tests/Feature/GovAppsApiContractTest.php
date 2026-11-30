<?php

use App\Models\GovApp;

/*
|--------------------------------------------------------------------------
| The public gov apps API answers exactly its documented shape
|--------------------------------------------------------------------------
*/

beforeEach(function () {
    GovApp::factory()->create([
        'id' => 'sham-cash',
        'name' => 'Sham Cash',
        'name_ar' => 'شام كاش',
        'description_ar' => 'محفظة إلكترونية',
        'images' => ['https://cdn.example/a.webp', '', null],
        'links' => ['android' => ' https://play.google.com/store/apps/details?id=sy.sham ', 'apple' => ''],
        'overview_ar' => 'نظرة عامة',
        'features' => ['تحويل', null, '  ', 'دفع', 'سحب'],
        'requirements' => ['هوية'],
        'faqs' => [['q' => 'سؤال', 'a' => 'جواب'], ['q' => 'بلا جواب'], 'junk'],
        'order_column' => 1,
    ]);
    GovApp::factory()->create(['id' => 'mofa', 'name' => 'MOFA', 'name_ar' => 'الخارجية', 'order_column' => 2]);
    GovApp::factory()->inactive()->create(['id' => 'hidden', 'name' => 'Hidden']);
});

it('lists the active apps in their documented shape', function () {
    $res = $this->getJson('/api/v1/govapps')->assertOk();

    expect(collect($res->json('data'))->pluck('id')->all())->toBe(['sham-cash', 'mofa']);
    expect($res->json('data.0.images'))->toBe(['https://cdn.example/a.webp']);
    expect($res->json('data.0.links'))->toBe([
        'official' => null,
        'android' => 'https://play.google.com/store/apps/details?id=sy.sham',
        'apple' => null,
    ]);
    assertMatchesContract($res, 'GET', '/v1/govapps');
});

it('finds an app by its English name as well as its Arabic one', function () {
    foreach (['sham cash', 'شام', 'sham-cash'] as $q) {
        $res = $this->getJson('/api/v1/govapps?q='.urlencode($q))->assertOk();

        expect(collect($res->json('data'))->pluck('id')->all())->toBe(['sham-cash'])
            ->and($res->json('meta.count'))->toBe(1);
    }

    $res = $this->getJson('/api/v1/govapps?q=nothing-matches')->assertOk();
    expect($res->json('data'))->toBe([]);
    assertMatchesContract($res, 'GET', '/v1/govapps');
});

it('sends a guide with only its non-blank features and complete faqs', function () {
    $res = $this->getJson('/api/v1/govapps/sham-cash')->assertOk();

    expect($res->json('data.features'))->toBe(['تحويل', 'دفع', 'سحب'])
        ->and($res->json('data.requirements'))->toBe(['هوية'])
        ->and($res->json('data.faqs'))->toBe([['q' => 'سؤال', 'a' => 'جواب']])
        ->and($res->json('data.store_identifiers.android_package'))->toBe('sy.sham')
        ->and(collect($res->json('meta.related'))->pluck('id')->all())->toBe(['mofa']);
    assertMatchesContract($res, 'GET', '/v1/govapps/{id}');
});
