<?php

use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Services\Ministries\MinistryDirectoryService;
use App\Support\Facts;

function ministryHolderOfficial(string $slug, string $name): GovtOfficial
{
    return GovtOfficial::updateOrCreate(['slug' => $slug], [
        'full_name_ar' => $name,
        'display_name_ar' => $name,
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'partial_bio',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
}

/** @param array<string, mixed> $attributes */
function ministryHolderTenure(GovtOfficial $official, string $entityId, string $title, array $attributes): GovtTenure
{
    return GovtTenure::create($attributes + [
        'official_id' => $official->id,
        'institution_id' => $entityId,
        'role_title_ar' => $title,
        'tier' => 'minister',
        'government_phase' => 'reshuffle_2026',
        'status' => 'current',
    ]);
}

beforeEach(function () {
    // The migrations import the real records; these tests set their own.
    GovtTenure::query()->delete();

    $category = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    foreach (['other-presidency', 'min-social-affairs'] as $id) {
        OfficialEntity::factory()->inCategory($category)->create(['id' => $id]);
    }
});

it('keeps the President as head when a newer presidency post is recorded in the same institution', function () {
    ministryHolderTenure(ministryHolderOfficial('ahmad-al-sharaa', 'أحمد الشرع'), 'other-presidency', 'رئيس الجمهورية العربية السورية', [
        'tier' => 'presidency', 'government_phase' => 'transitional_2025', 'started_at' => '2024-12-08',
    ]);
    ministryHolderTenure(ministryHolderOfficial('abdul-rahman-al-aama', 'عبد الرحمن الأعمى'), 'other-presidency', 'الأمين العام لرئاسة الجمهورية', [
        'tier' => 'presidency', 'started_at' => '2026-05-09',
    ]);

    $service = app(MinistryDirectoryService::class);
    $ministry = $service->showPayload('presidency')['ministry'];
    $indexRow = collect($service->indexPayload()['all_ministries'])->firstWhere('slug', 'presidency');

    expect($ministry['current_holder']['govtcvs_slug'])->toBe('ahmad-al-sharaa')
        ->and($ministry['current_holder']['is_current'])->toBeTrue()
        ->and($ministry['current_holder']['start_date'])->toBe('2025-01-29')
        ->and(array_column($ministry['holders'], 'govtcvs_slug'))->toBe(['ahmad-al-sharaa'])
        ->and($indexRow['current_holder']['govtcvs_slug'])->toBe('ahmad-al-sharaa');
});

it('takes a replaced minister\'s end date from the ended record', function () {
    ministryHolderTenure(ministryHolderOfficial('hind-kabawat', 'هند قبوات'), 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'government_phase' => 'transitional_2025', 'status' => 'ended', 'started_at' => '2025-03-29', 'ended_at' => '2026-12-10', 'end_date_precision' => 'exact',
    ]);
    ministryHolderTenure(ministryHolderOfficial('nada-aswad', 'ندى أسود'), 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'started_at' => '2026-12-12',
    ]);

    $holders = collect(app(MinistryDirectoryService::class)->showPayload('social-affairs')['ministry']['holders'])->keyBy('govtcvs_slug');

    expect($holders['hind-kabawat']['is_current'])->toBeFalse()
        ->and($holders['hind-kabawat']['end_date'])->toBe('2026-12-10')
        ->and($holders['nada-aswad']['is_current'])->toBeTrue()
        ->and($holders['nada-aswad']['end_date'])->toBeNull();
});

it('keeps the President as head when someone of minister rank is recorded in the Presidency', function () {
    ministryHolderOfficial('ahmad-al-sharaa', 'أحمد الشرع');
    ministryHolderTenure(ministryHolderOfficial('abdul-rahman-al-aama', 'عبد الرحمن الأعمى'), 'other-presidency', 'وزير شؤون رئاسة الجمهورية', [
        'started_at' => '2026-05-09',
    ]);

    $ministry = app(MinistryDirectoryService::class)->showPayload('presidency')['ministry'];

    expect($ministry['current_holder']['govtcvs_slug'])->toBe('ahmad-al-sharaa');
});

it('leaves a replaced minister\'s end date empty when the records do not say it exactly', function (array $records) {
    $replaced = ministryHolderOfficial('hind-kabawat', 'هند قبوات');
    foreach ($records as $record) {
        ministryHolderTenure($replaced, 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', $record);
    }
    ministryHolderTenure(ministryHolderOfficial('nada-aswad', 'ندى أسود'), 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'started_at' => '2026-12-12',
    ]);

    $holders = collect(app(MinistryDirectoryService::class)->showPayload('social-affairs')['ministry']['holders'])->keyBy('govtcvs_slug');

    expect($holders['hind-kabawat']['is_current'])->toBeFalse()
        ->and($holders['hind-kabawat']['end_date'])->toBeNull();
})->with([
    'no record' => [[]],
    'only an earlier term ended' => [[
        ['status' => 'ended', 'started_at' => '2024-12-10', 'ended_at' => '2025-03-29', 'end_date_precision' => 'exact'],
    ]],
    'the last term is still open' => [[
        ['status' => 'ended', 'started_at' => '2025-03-29', 'ended_at' => '2026-05-09', 'end_date_precision' => 'exact'],
        ['started_at' => '2026-05-09'],
    ]],
    'the date is only an estimate' => [[
        ['status' => 'ended', 'started_at' => '2025-03-29', 'ended_at' => '2026-12-12', 'end_date_precision' => 'inferred_successor'],
    ]],
]);

it('shows no end date for a minister unpublished while the page loads', function () {
    $replaced = ministryHolderOfficial('hind-kabawat', 'هند قبوات');
    ministryHolderTenure($replaced, 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'status' => 'ended', 'started_at' => '2025-03-29', 'ended_at' => '2026-12-10', 'end_date_precision' => 'exact',
    ]);
    ministryHolderTenure(ministryHolderOfficial('nada-aswad', 'ندى أسود'), 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'started_at' => '2026-12-12',
    ]);
    GovtOfficial::retrieved(fn () => GovtOfficial::query()->whereKey($replaced->id)->update(['publish_status' => 'draft']));

    $holders = collect(app(MinistryDirectoryService::class)->showPayload('social-affairs')['ministry']['holders'])->keyBy('govtcvs_slug');

    expect($holders['hind-kabawat']['is_current'])->toBeFalse()
        ->and($holders['hind-kabawat']['end_date'])->toBeNull();
});

it('names a period the page knows for every recorded government phase', function (string $phase, string $era) {
    ministryHolderTenure(ministryHolderOfficial('nada-aswad', 'ندى أسود'), 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'government_phase' => $phase, 'started_at' => '2026-12-10',
    ]);

    $holder = app(MinistryDirectoryService::class)->showPayload('social-affairs')['ministry']['current_holder'];

    expect($holder['era'])->toBe($era)
        ->and(array_column(Facts::ministries()['eras'], 'id'))->toContain($holder['era']);
})->with([
    ['caretaker_2024', 'al_bashir'],
    ['transitional_2025', 'transitional_2025'],
    ['reshuffle_2026', 'current_2026'],
]);

it('names no period when the record does not say which', function (string $slug, string $name) {
    ministryHolderTenure(ministryHolderOfficial($slug, $name), 'min-social-affairs', 'وزيرة الشؤون الاجتماعية والعمل', [
        'government_phase' => 'other', 'started_at' => '2026-12-10',
    ]);

    expect(app(MinistryDirectoryService::class)->showPayload('social-affairs')['ministry']['current_holder']['era'])->toBe('');
})->with([
    'a minister ministries.json does not list' => ['nada-aswad', 'ندى أسود'],
    'a minister it lists in an earlier period' => ['hind-kabawat', 'هند قبوات'],
]);
