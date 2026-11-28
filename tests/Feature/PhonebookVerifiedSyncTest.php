<?php

use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Services\Governorates\GovernorateDataService;
use App\Services\Phonebook\PhonebookCache;
use App\Support\Facts;
use Database\Seeders\PhonebookSeeder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
});

test('phonebook seeder populates verified dataset offline and covers all 14 governorates with primary-source URLs', function () {
    (new PhonebookSeeder)->run();

    $entries = PhonebookEntry::query()->where('is_active', true)->get();
    $categories = PhonebookCategory::query()->where('is_active', true)->get();

    expect($categories->count())->toBe(30)
        ->and($entries->count())->toBeGreaterThanOrEqual(240);

    foreach ($entries as $entry) {
        expect($entry->source_url)->not->toBeNull("Entry {$entry->id} must have a verified source_url")
            ->and((string) $entry->source_url)->toStartWith('http')
            ->and($entry->name_ar)->not->toContain('—')
            ->and($entry->number)->toMatch('/^\d+$/');
    }

    $service = app(GovernorateDataService::class);
    $national = $service->nationalEmergencyFor();
    expect(array_column($national, 'number'))->toBe(['110', '112', '113', '115', '130', '133', '188', '119']);

    foreach (Facts::governorates() as $gov) {
        $govId = (string) $gov['id'];
        $payload = $service->forGovernorate($govId);

        expect($payload)->not->toBeNull()
            ->and($payload['nationalEmergency'])->toHaveCount(8)
            ->and(count($payload['phonebook']))->toBeGreaterThanOrEqual(3, "Governorate {$govId} should have at least 3 verified local phonebook entries");
    }
});

test('syncVerifiedPhonebook fixes broken legacy numbers, quarantines stale entries, preserves custom admin numbers, and flushes cache', function () {
    PhonebookCategory::create([
        'id' => 'ministry_of_emergency_disaster_management',
        'label_ar' => 'وزارة الطوارئ وإدارة الكوارث',
        'label_en' => 'Emergency Ministry',
        'order_column' => 4,
        'is_active' => true,
    ]);

    PhonebookCategory::create([
        'id' => 'ministry_of_transport',
        'label_ar' => 'وزارة النقل',
        'label_en' => 'Ministry of Transport',
        'order_column' => 8,
        'is_active' => true,
    ]);

    PhonebookCategory::create([
        'id' => 'central_authority_for_supervision_inspection',
        'label_ar' => 'الهيئة المركزية للرقابة والتفتيش',
        'label_en' => 'CASI',
        'order_column' => 16,
        'is_active' => true,
    ]);

    // Legacy #38 had wrong Southern Region duplicate number 00963969909067 instead of Tartus 0965970370
    PhonebookEntry::create([
        'id' => '38',
        'category_id' => 'ministry_of_emergency_disaster_management',
        'name_ar' => 'الدفاع المدني (واتساب طرطوس)',
        'number' => '00963969909067',
        'is_whatsapp' => true,
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Legacy #52 had truncated 9-digit landline 011333680
    PhonebookEntry::create([
        'id' => '52',
        'category_id' => 'ministry_of_transport',
        'name_ar' => 'إجازات السوق والمشاريع الكبرى (هاتف)',
        'number' => '011333680',
        'is_whatsapp' => false,
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Legacy #93 was misfiled under CASI with typo واستقبل
    PhonebookEntry::create([
        'id' => '93',
        'category_id' => 'central_authority_for_supervision_inspection',
        'name_ar' => 'مكتب الشكاوى واستقبل البلاغات (واتساب)',
        'number' => '00963982397000',
        'is_whatsapp' => true,
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Legacy #39 was bogus vehicle decal scrape 80011212 -> should be quarantined
    PhonebookEntry::create([
        'id' => '39',
        'category_id' => 'ministry_of_emergency_disaster_management',
        'name_ar' => 'الدفاع المدني السوري (الرقم المجاني)',
        'number' => '80011212',
        'is_whatsapp' => false,
        'order_column' => 2,
        'is_active' => true,
    ]);

    // Legacy #20 was modified by an admin to a new custom number -> must NOT be deactivated
    PhonebookEntry::create([
        'id' => '20',
        'category_id' => 'ministry_of_emergency_disaster_management',
        'name_ar' => 'خط مخصص معدل يدوياً',
        'number' => '0999888777',
        'is_whatsapp' => false,
        'order_column' => 3,
        'is_active' => true,
    ]);

    Cache::put(PhonebookCache::CATEGORIES_KEY, ['stale'], 600);
    Cache::put(PhonebookCache::ENTRIES_KEY, ['stale'], 600);

    PhonebookSeeder::syncVerifiedPhonebook();

    expect(Cache::has(PhonebookCache::CATEGORIES_KEY))->toBeFalse()
        ->and(Cache::has(PhonebookCache::ENTRIES_KEY))->toBeFalse();

    $tartusCd = PhonebookEntry::findOrFail('38');
    expect($tartusCd->number)->toBe('0965970370')
        ->and($tartusCd->is_active)->toBeTrue();

    $transport = PhonebookEntry::findOrFail('52');
    expect($transport->number)->toBe('0113336801')
        ->and($transport->is_active)->toBeTrue();

    $cofc = PhonebookEntry::findOrFail('93');
    expect($cofc->category_id)->toBe('central_organization_for_financial_control')
        ->and($cofc->name_ar)->toContain('واستقبال');

    expect(PhonebookCategory::findOrFail('central_authority_for_supervision_inspection')->is_active)->toBeFalse()
        ->and(PhonebookEntry::findOrFail('39')->is_active)->toBeFalse()
        ->and(PhonebookEntry::findOrFail('20')->is_active)->toBeTrue()
        ->and(PhonebookEntry::findOrFail('20')->number)->toBe('0999888777');
});
