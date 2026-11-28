<?php

use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\PromiseSpeaker;
use App\Support\Seo\Preview\Resolvers\GovtOfficialPreview;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

test('GovtOfficialPreview broadens title and description with السيرة الذاتية والمناصب والوعود for promise-linked officials with concise roles', function () {
    $speaker = PromiseSpeaker::create([
        'name' => 'أنس خطاب',
        'title' => 'وزير الداخلية',
        'status' => 'approved',
    ]);

    $official = GovtOfficial::create([
        'slug' => 'anas-khattab-wave3-test',
        'full_name_ar' => 'أنس حسان خطاب',
        'display_name_ar' => 'أنس خطاب',
        'bio_summary_ar' => 'مسؤول أمني وإداري سوري من مواليد عام 1987، أسّس جهاز الأمن العام في شمال غرب سوريا، وكُلّف برئاسة جهاز الاستخبارات العامة في 26 كانون الأول 2024، ثم عُيّن وزيراً للداخلية في الحكومة الانتقالية في 29 آذار 2025.',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'full_cv',
        'promise_speaker_id' => $speaker->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $official->id,
        'role_title_ar' => 'وزير الداخلية',
        'institution_name_ar' => 'وزارة الداخلية السورية',
        'tier' => 'minister',
        'status' => 'current',
        'started_at' => '2025-03-29',
    ]);

    $preview = app(GovtOfficialPreview::class)->resolve(
        Request::create('/govtcvs/'.$official->slug, 'GET'),
        '/govtcvs/'.$official->slug,
    );

    expect($preview)->not->toBeNull()
        ->and($preview->title)->toBe('أنس خطاب (وزير الداخلية): السيرة الذاتية والمناصب والوعود | مسؤولون سوريون')
        ->and($preview->shareTitle)->toBe('أنس خطاب (وزير الداخلية): السيرة الذاتية والمناصب والوعود')
        ->and($preview->description)->toContain('السيرة الذاتية والمناصب والوعود')
        ->and($preview->description)->toContain('وزير الداخلية')
        ->and($preview->description)->toContain('1987')
        ->and($preview->description)->not->toContain('—')
        ->and($preview->description)->not->toContain('·')
        ->and(mb_strlen($preview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($preview->description))->toBeLessThanOrEqual(158);
});

test('GovtOfficialPreview broadens title and description for promise-linked officials with long roles like presidency', function () {
    $speaker = PromiseSpeaker::create([
        'name' => 'أحمد الشرع',
        'title' => 'رئيس الجمهورية العربية السورية',
        'status' => 'approved',
    ]);

    $official = GovtOfficial::create([
        'slug' => 'ahmad-al-sharaa-wave3-test',
        'full_name_ar' => 'أحمد حسين الشرع',
        'display_name_ar' => 'أحمد الشرع',
        'bio_summary_ar' => 'رئيس الجمهورية العربية السورية في المرحلة الانتقالية، قاد العمليات العسكرية والسياسية التي أفضت إلى سقوط النظام السابق في 8 كانون الأول 2024، ثم تولّى رئاسة الجمهورية في 29 كانون الثاني 2025.',
        'office_status' => 'in_office',
        'highest_tier' => 'presidency',
        'cv_completeness' => 'full_cv',
        'promise_speaker_id' => $speaker->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $official->id,
        'role_title_ar' => 'رئيس الجمهورية العربية السورية',
        'institution_name_ar' => 'رئاسة الجمهورية العربية السورية',
        'tier' => 'presidency',
        'status' => 'current',
        'started_at' => '2025-01-29',
    ]);

    $preview = app(GovtOfficialPreview::class)->resolve(
        Request::create('/govtcvs/'.$official->slug, 'GET'),
        '/govtcvs/'.$official->slug,
    );

    expect($preview)->not->toBeNull()
        ->and($preview->title)->toBe('أحمد الشرع: رئيس الجمهورية العربية السورية، السيرة الذاتية والوعود | مسؤولون سوريون')
        ->and($preview->shareTitle)->toBe('أحمد الشرع (رئيس الجمهورية العربية السورية): السيرة الذاتية والمناصب والوعود')
        ->and($preview->description)->toContain('السيرة الذاتية والمناصب والوعود')
        ->and($preview->description)->toContain('أحمد الشرع')
        ->and($preview->description)->toContain('رئيس الجمهورية العربية السورية')
        ->and($preview->description)->not->toContain('—')
        ->and(mb_strlen($preview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($preview->description))->toBeLessThanOrEqual(158);
});

test('GovtOfficialPreview handles promise-linked officials with empty bio, short bio, or absent role cleanly', function () {
    $speakerEmpty = PromiseSpeaker::create([
        'name' => 'طارق العلي',
        'title' => 'وزير الاقتصاد',
        'status' => 'approved',
    ]);

    $emptyBio = GovtOfficial::create([
        'slug' => 'empty-bio-promise-official',
        'full_name_ar' => 'طارق العلي',
        'display_name_ar' => 'طارق العلي',
        'bio_summary_ar' => null,
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'partial_bio',
        'promise_speaker_id' => $speakerEmpty->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $emptyPreview = app(GovtOfficialPreview::class)->resolve(
        Request::create('/govtcvs/'.$emptyBio->slug, 'GET'),
        '/govtcvs/'.$emptyBio->slug,
    );

    expect($emptyPreview)->not->toBeNull()
        ->and($emptyPreview->title)->toBe('طارق العلي: السيرة الذاتية والمناصب والوعود | مسؤولون سوريون')
        ->and($emptyPreview->shareTitle)->toBe('طارق العلي: السيرة الذاتية والمناصب والوعود')
        ->and($emptyPreview->description)->toContain('السيرة الذاتية والمناصب الرسمية والوعود')
        ->and(mb_strlen($emptyPreview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($emptyPreview->description))->toBeLessThanOrEqual(158);

    $speakerShort = PromiseSpeaker::create([
        'name' => 'سامر الحسن',
        'title' => 'وزير الطاقة',
        'status' => 'approved',
    ]);

    $shortBio = GovtOfficial::create([
        'slug' => 'short-bio-promise-official',
        'full_name_ar' => 'سامر الحسن',
        'display_name_ar' => 'سامر الحسن',
        'bio_summary_ar' => 'مهندس سوري — شغل مناصب إدارية.',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'partial_bio',
        'promise_speaker_id' => $speakerShort->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $shortPreview = app(GovtOfficialPreview::class)->resolve(
        Request::create('/govtcvs/'.$shortBio->slug, 'GET'),
        '/govtcvs/'.$shortBio->slug,
    );

    expect($shortPreview)->not->toBeNull()
        ->and($shortPreview->description)->toContain('السيرة الذاتية والمناصب والوعود')
        ->and($shortPreview->description)->toContain('المناصب الرسمية والوعود')
        ->and($shortPreview->description)->not->toContain('—')
        ->and(mb_strlen($shortPreview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($shortPreview->description))->toBeLessThanOrEqual(158);
});

test('GovtOfficialPreview omits الوعود when official has no linked promise speaker and preserves ProfilePage JSON-LD', function () {
    $official = GovtOfficial::create([
        'slug' => 'non-promise-official-wave3',
        'full_name_ar' => 'ماهر الشرع',
        'display_name_ar' => 'ماهر الشرع',
        'bio_summary_ar' => 'طبيب وإداري سوري، كُلّف بتسيير أعمال وزارة الصحة في كانون الأول 2024 ثم عُيّن أميناً عاماً لرئاسة الجمهورية.',
        'office_status' => 'in_office',
        'highest_tier' => 'presidency',
        'cv_completeness' => 'full_cv',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $official->id,
        'role_title_ar' => 'الأمين العام لرئاسة الجمهورية',
        'institution_name_ar' => 'رئاسة الجمهورية العربية السورية',
        'tier' => 'presidency',
        'status' => 'current',
        'started_at' => '2025-04-05',
    ]);

    $preview = app(GovtOfficialPreview::class)->resolve(
        Request::create('/govtcvs/'.$official->slug, 'GET'),
        '/govtcvs/'.$official->slug,
    );

    expect($preview)->not->toBeNull()
        ->and($preview->title)->toBe('ماهر الشرع (الأمين العام لرئاسة الجمهورية): السيرة الذاتية والمناصب الرسمية | مسؤولون سوريون')
        ->and($preview->title)->not->toContain('والوعود')
        ->and($preview->description)->not->toContain('والوعود');

    $speaker = PromiseSpeaker::create([
        'name' => 'أسعد الشيباني',
        'title' => 'وزير الخارجية والمغتربين',
        'status' => 'approved',
    ]);

    $promiseOfficial = GovtOfficial::create([
        'slug' => 'asaad-al-shaibani-wave3-test',
        'full_name_ar' => 'أسعد حسن الشيباني',
        'display_name_ar' => 'أسعد الشيباني',
        'bio_summary_ar' => 'دبلوماسي وسياسي سوري من مواليد عام 1987، أسّس إدارة الشؤون السياسية في حكومة الإنقاذ السورية عام 2017، وكُلّف بحقيبة الخارجية والمغتربين.',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'full_cv',
        'promise_speaker_id' => $speaker->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $promiseOfficial->id,
        'role_title_ar' => 'وزير الخارجية والمغتربين',
        'institution_name_ar' => 'وزارة الخارجية والمغتربين',
        'tier' => 'minister',
        'status' => 'current',
        'started_at' => '2024-12-21',
    ]);

    $meta = SeoMeta::resolve(Request::create('/govtcvs/'.$promiseOfficial->slug, 'GET'));
    $graph = json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];
    $profilePage = collect($graph)->firstWhere('@type', 'ProfilePage');

    expect($meta['title'])->toBe('أسعد الشيباني (وزير الخارجية والمغتربين): السيرة الذاتية والمناصب والوعود | مسؤولون سوريون')
        ->and($meta['description'])->toContain('السيرة الذاتية والمناصب والوعود')
        ->and($profilePage)->not->toBeNull()
        ->and($profilePage['mainEntity']['@type'])->toBe('Person')
        ->and($profilePage['mainEntity']['description'])->toBe($meta['description']);
});
