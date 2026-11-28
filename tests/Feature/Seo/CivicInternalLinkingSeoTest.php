<?php

use App\Models\GovtOfficial;
use App\Models\HouseMember2026;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\Promise;
use App\Models\PromiseCoSpeaker;
use App\Models\PromiseSpeaker;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Seo\Preview\Resolvers\SyOfficialPreview;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

test('promise detail exposes published official slugs for speaker and co-speaker plus ministry slug for institution', function () {
    OfficialCategory::create([
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'order_column' => 1,
        'is_active' => true,
    ]);

    OfficialEntity::create([
        'id' => 'min-energy',
        'category_id' => 'ministries',
        'name' => 'Ministry of Energy',
        'name_ar' => 'وزارة الطاقة',
        'order_column' => 1,
        'is_active' => true,
    ]);

    $primarySpeaker = PromiseSpeaker::create([
        'name' => 'محمد البشير',
        'title' => 'وزير الطاقة',
        'institution_id' => 'min-energy',
        'status' => 'approved',
    ]);

    $coSpeaker = PromiseSpeaker::create([
        'name' => 'معاون الوزير',
        'title' => 'معاون وزير الطاقة',
        'status' => 'approved',
    ]);

    $draftSpeaker = PromiseSpeaker::create([
        'name' => 'متحدث مسودة',
        'title' => 'مسؤول',
        'status' => 'approved',
    ]);

    GovtOfficial::create([
        'slug' => 'mohammed-al-bashir-link-test',
        'full_name_ar' => 'محمد البشير',
        'display_name_ar' => 'محمد البشير',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'full_cv',
        'promise_speaker_id' => $primarySpeaker->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtOfficial::create([
        'slug' => 'deputy-energy-link-test',
        'full_name_ar' => 'معاون الوزير',
        'display_name_ar' => 'معاون الوزير',
        'office_status' => 'in_office',
        'highest_tier' => 'deputy',
        'cv_completeness' => 'partial',
        'promise_speaker_id' => $coSpeaker->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtOfficial::create([
        'slug' => 'draft-official-should-not-link',
        'full_name_ar' => 'متحدث مسودة',
        'display_name_ar' => 'متحدث مسودة',
        'office_status' => 'in_office',
        'highest_tier' => 'director',
        'cv_completeness' => 'stub',
        'promise_speaker_id' => $draftSpeaker->id,
        'publish_status' => 'draft',
    ]);

    $promise = Promise::create([
        'number' => 701,
        'title' => 'زيادة ساعات التغذية الكهربائية',
        'quote' => 'سنرفع ساعات التغذية الكهربائية في الصيف المقبل',
        'quote_is_verbatim' => true,
        'speaker_id' => $primarySpeaker->id,
        'institution_id' => 'min-energy',
        'is_national' => true,
        'statement_date' => '2025-04-01',
        'statement_venue' => 'official_statement',
        'status' => 'in_progress',
        'review_status' => 'published',
        'origin' => 'editor',
        'published_at' => now(),
    ]);

    PromiseCoSpeaker::create([
        'promise_id' => $promise->id,
        'speaker_id' => $coSpeaker->id,
        'sort' => 1,
    ]);

    PromiseCoSpeaker::create([
        'promise_id' => $promise->id,
        'speaker_id' => $draftSpeaker->id,
        'sort' => 2,
    ]);

    $this->get('/promises/701')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Promises/Show')
            ->where('promise.speaker.officialSlug', 'mohammed-al-bashir-link-test')
            ->where('promise.institution.ministrySlug', 'energy')
            ->where('promise.coSpeakers.0.officialSlug', 'deputy-energy-link-test')
            ->where('promise.coSpeakers.1.officialSlug', null));
});

test('house member page exposes canonical governorate_id and published official_slug when linked', function () {
    $member = HouseMember2026::create([
        'name_ar' => 'مصطفى عبدالوهاب موسى',
        'governorate_ar' => 'إدلب',
        'district' => 'إدلب',
        'gender' => 'M',
        'status' => 'active',
        'member_number' => '7301',
    ]);

    GovtOfficial::create([
        'slug' => 'mustafa-mousa-house-test',
        'full_name_ar' => 'مصطفى عبدالوهاب موسى',
        'display_name_ar' => 'مصطفى عبدالوهاب موسى',
        'office_status' => 'in_office',
        'highest_tier' => 'parliament',
        'cv_completeness' => 'partial',
        'house_member_id' => $member->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $this->get('/house/members/7301')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('House/Show')
            ->where('member.governorate_id', 'idlib')
            ->where('member.official_slug', 'mustafa-mousa-house-test'));

    // Unpublished official must not be linked
    $draftMember = HouseMember2026::create([
        'name_ar' => 'عضو بدون سيرة منشورة',
        'governorate_ar' => 'حلب',
        'district' => 'حلب',
        'gender' => 'M',
        'status' => 'active',
        'member_number' => '7302',
    ]);

    GovtOfficial::create([
        'slug' => 'unpublished-house-official',
        'full_name_ar' => 'عضو بدون سيرة منشورة',
        'display_name_ar' => 'عضو بدون سيرة منشورة',
        'office_status' => 'in_office',
        'highest_tier' => 'parliament',
        'cv_completeness' => 'stub',
        'house_member_id' => $draftMember->id,
        'publish_status' => 'draft',
    ]);

    $this->get('/house/members/7302')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('House/Show')
            ->where('member.governorate_id', 'aleppo')
            ->where('member.official_slug', null));
});

test('syofficial attaches ministry_slug preferring current ministries and SyOfficialPreview builds ItemList JSON-LD', function () {
    Cache::forget(SyOfficialDirectoryService::CATEGORIES_CACHE_KEY);
    Cache::forget(SyOfficialDirectoryService::ENTITIES_CACHE_KEY);

    OfficialCategory::create([
        'id' => 'ministries',
        'label_ar' => 'الوزارات',
        'label_en' => 'Ministries',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialCategory::create([
        'id' => 'presidency',
        'label_ar' => 'الرئاسة',
        'label_en' => 'Presidency',
        'order_column' => 2,
        'is_active' => true,
    ]);

    OfficialEntity::create([
        'id' => 'min-economy',
        'category_id' => 'ministries',
        'name' => 'Ministry of Economy',
        'name_ar' => 'وزارة الاقتصاد والتجارة الخارجية',
        'order_column' => 1,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'other-presidency',
        'category_id' => 'presidency',
        'name' => 'Presidency of the Syrian Arab Republic',
        'name_ar' => 'رئاسة الجمهورية العربية السورية',
        'order_column' => 2,
        'is_active' => true,
    ]);
    OfficialEntity::create([
        'id' => 'other-unmapped-agency',
        'category_id' => 'presidency',
        'name' => 'Unmapped Agency',
        'name_ar' => 'جهة غير مربوطة',
        'order_column' => 3,
        'is_active' => true,
    ]);

    $response = $this->get('/syofficial')->assertOk();

    $response->assertInertia(fn ($page) => $page
        ->component('SyOfficial/Index')
        ->where('initialData.0.id', 'min-economy')
        ->where('initialData.0.ministry_slug', 'economy')
        ->where('initialData.1.id', 'other-presidency')
        ->where('initialData.1.ministry_slug', 'presidency')
        ->where('initialData.2.id', 'other-unmapped-agency')
        ->where('initialData.2.ministry_slug', null));

    $preview = app(SyOfficialPreview::class)->resolve(Request::create('/syofficial', 'GET'), '/syofficial');

    expect($preview)->not->toBeNull()
        ->and($preview->canonicalPath)->toBe('/syofficial')
        ->and($preview->schema)->toBe('CollectionPage')
        ->and($preview->mainEntity['@type'] ?? null)->toBe('ItemList')
        ->and($preview->mainEntity['numberOfItems'] ?? null)->toBe(3)
        ->and($preview->mainEntity['itemListElement'][0]['name'])->toBe('وزارة الاقتصاد والتجارة الخارجية')
        ->and($preview->mainEntity['itemListElement'][0]['url'])->toEndWith('/ministries/economy')
        ->and($preview->mainEntity['itemListElement'][1]['url'])->toEndWith('/ministries/presidency')
        ->and($preview->mainEntity['itemListElement'][2]['url'])->toContain('/syofficial?q=');

    expect(app(SyOfficialPreview::class)->resolve(Request::create('/other', 'GET'), '/other'))->toBeNull();
});
