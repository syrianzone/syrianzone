<?php

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Services\Phonebook\PhonebookCache;

/*
|--------------------------------------------------------------------------
| The public phonebook API answers exactly its documented shape
|--------------------------------------------------------------------------
*/

beforeEach(function () {
    PhonebookCategory::create(['id' => 'zz_emergency', 'label_ar' => 'طوارئ', 'label_en' => 'Emergency', 'order_column' => 1, 'is_active' => true]);
    PhonebookCategory::create(['id' => 'zz_hidden', 'label_ar' => 'مخفية', 'label_en' => 'Hidden', 'order_column' => 2, 'is_active' => false]);

    PhonebookEntry::create(['id' => 'zz_police', 'category_id' => 'zz_emergency', 'name_ar' => 'الشرطة', 'name_en' => 'Police', 'number' => '112', 'order_column' => 1, 'is_active' => true]);
    PhonebookEntry::create(['id' => 'zz_fire', 'category_id' => 'zz_emergency', 'name_ar' => 'الإطفاء', 'number' => '113', 'is_whatsapp' => true, 'order_column' => 2, 'is_active' => true]);
    PhonebookEntry::create(['id' => 'zz_off', 'category_id' => 'zz_emergency', 'name_ar' => 'معطل', 'number' => '999', 'order_column' => 3, 'is_active' => false]);
    PhonebookEntry::create(['id' => 'zz_unlisted', 'category_id' => 'zz_hidden', 'name_ar' => 'غير ظاهر', 'number' => '998', 'order_column' => 1, 'is_active' => true]);

    PhonebookCache::forget();
});

it('lists one category in its documented shape, active entries only', function () {
    $res = $this->getJson('/api/v1/phonebook?category_id=zz_emergency')->assertOk();

    expect(collect($res->json('data.entries'))->pluck('id')->all())->toBe(['zz_police', 'zz_fire'])
        ->and($res->json('data.entries.1'))->toBe([
            'id' => 'zz_fire',
            'category_id' => 'zz_emergency',
            'category_ar' => 'طوارئ',
            'category_en' => 'Emergency',
            'name_ar' => 'الإطفاء',
            'name_en' => '',
            'number' => '113',
            'is_whatsapp' => true,
            'source_url' => '',
            'governorate_id' => null,
            'official_entity_id' => null,
        ])
        ->and(collect($res->json('data.categories'))->pluck('id')->all())->not->toContain('zz_hidden')
        ->and($res->json('meta.entries_count'))->toBe(2);
    assertMatchesContract($res, 'GET', '/v1/phonebook');
});

it('searches names, numbers and category labels, and a miss returns none', function () {
    foreach ([
        'police' => ['zz_police'],
        'الاطفاء' => ['zz_fire'],
        '113' => ['zz_fire'],
        'طوارئ' => ['zz_police', 'zz_fire'],
        'Emergency' => ['zz_police', 'zz_fire'],
    ] as $q => $ids) {
        $res = $this->getJson('/api/v1/phonebook?category_id=zz_emergency&q='.urlencode($q))->assertOk();
        expect(collect($res->json('data.entries'))->pluck('id')->all())->toBe($ids);
    }

    $res = $this->getJson('/api/v1/phonebook?q=zz-no-such-entry')->assertOk();
    expect($res->json('data.entries'))->toBe([]);
    assertMatchesContract($res, 'GET', '/v1/phonebook');
});

it('lists every category in its own order, so emergency numbers stay ahead of a later category', function () {
    PhonebookCategory::create(['id' => 'zz_city', 'label_ar' => 'محافظة', 'label_en' => 'City', 'order_column' => 3, 'is_active' => true]);
    PhonebookEntry::create(['id' => 'zz_roads', 'category_id' => 'zz_city', 'name_ar' => 'طوارئ الطرق', 'number' => '164', 'order_column' => 0, 'is_active' => true]);
    PhonebookCache::forget();

    $ids = collect(PhonebookCache::entries())->pluck('id')
        ->filter(fn (string $id) => str_starts_with($id, 'zz_'))->values()->all();

    expect($ids)->toBe(['zz_police', 'zz_fire', 'zz_roads']);
});
