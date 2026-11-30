<?php

use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| The public SyOfficial API answers exactly its documented shape
|--------------------------------------------------------------------------
*/

beforeEach(function () {
    OfficialCategory::create(['id' => 'zz-ministries', 'label_ar' => 'وزارات', 'label_en' => 'Ministries', 'order_column' => 1, 'is_active' => true]);
    OfficialCategory::create(['id' => 'zz-hidden', 'label_ar' => 'مخفية', 'label_en' => 'Hidden', 'order_column' => 2, 'is_active' => false]);

    OfficialEntity::create([
        'id' => 'zz-health', 'category_id' => 'zz-ministries', 'name' => 'Ministry of Health', 'name_ar' => 'وزارة الصحة',
        'socials' => ['facebook' => ' https://facebook.com/moh ', 'twitter' => null, 'website' => ''],
        'order_column' => 1, 'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'zz-energy', 'category_id' => 'zz-ministries', 'name' => 'Ministry of Energy', 'name_ar' => 'وزارة الطاقة',
        'description_ar' => 'الكهرباء والنفط', 'socials' => null, 'order_column' => 2, 'is_active' => true,
    ]);
    OfficialEntity::create(['id' => 'zz-off', 'category_id' => 'zz-ministries', 'name' => 'Off', 'name_ar' => 'معطلة', 'order_column' => 3, 'is_active' => false]);
    OfficialEntity::create(['id' => 'zz-unlisted', 'category_id' => 'zz-hidden', 'name' => 'Unlisted', 'name_ar' => 'غير ظاهرة', 'order_column' => 1, 'is_active' => true]);

    Cache::forget(SyOfficialDirectoryService::CATEGORIES_CACHE_KEY);
    Cache::forget(SyOfficialDirectoryService::ENTITIES_CACHE_KEY);
});

it('lists one category in its documented shape, with only the socials that carry a link', function () {
    $res = $this->getJson('/api/v1/syofficial?category_id=zz-ministries')->assertOk();

    expect(collect($res->json('data.entities'))->pluck('id')->all())->toBe(['zz-health', 'zz-energy'])
        ->and($res->json('data.entities.0.socials'))->toBe(['facebook' => 'https://facebook.com/moh'])
        ->and($res->json('data.entities.1.description'))->toBe('')
        ->and(collect($res->json('data.categories'))->pluck('id')->all())->not->toContain('zz-hidden');
    // An entity with no links still sends an object, never a list.
    expect($res->getContent())->toContain('"socials":{}');
    assertMatchesContract($res, 'GET', '/v1/syofficial');
});

it('searches names and descriptions, and a miss returns none', function () {
    foreach (['health' => ['zz-health'], 'الكهرباء' => ['zz-energy'], 'وزاره' => ['zz-health', 'zz-energy']] as $q => $ids) {
        $res = $this->getJson('/api/v1/syofficial?category_id=zz-ministries&q='.urlencode($q))->assertOk();
        expect(collect($res->json('data.entities'))->pluck('id')->all())->toBe($ids);
    }

    $res = $this->getJson('/api/v1/syofficial?q=zz-no-such-entity')->assertOk();
    expect($res->json('data.entities'))->toBe([])
        ->and($res->json('meta.entities_count'))->toBe(0);
    assertMatchesContract($res, 'GET', '/v1/syofficial');
});
