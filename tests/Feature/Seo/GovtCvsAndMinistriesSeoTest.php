<?php

use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Support\Facts;
use App\Support\Seo\Preview\Resolvers\GovtOfficialPreview;
use App\Support\Seo\Preview\Resolvers\MinistryPreview;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

test('GovtOfficialPreview leads titles with السيرة الذاتية and official post across short, long, and absent roles', function () {
    $resolver = app(GovtOfficialPreview::class);

    $concise = GovtOfficial::create([
        'slug' => 'anas-khattab-seo-test',
        'full_name_ar' => 'أنس خطاب',
        'display_name_ar' => 'أنس خطاب',
        'bio_summary_ar' => 'تولى وزارة الداخلية في التشكيل الحكومي الانتقالي في آذار 2025 بعد رئاسة جهاز الاستخبارات العامة.',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'full_cv',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    GovtTenure::create([
        'official_id' => $concise->id,
        'role_title_ar' => 'وزير الداخلية',
        'institution_name_ar' => 'وزارة الداخلية',
        'tier' => 'minister',
        'status' => 'current',
        'started_at' => '2025-03-29',
    ]);

    $concisePreview = $resolver->resolve(
        Request::create('/govtcvs/'.$concise->slug, 'GET'),
        '/govtcvs/'.$concise->slug,
    );
    expect($concisePreview)->not->toBeNull()
        ->and($concisePreview->title)->toBe('أنس خطاب (وزير الداخلية): السيرة الذاتية والمناصب الرسمية | مسؤولون سوريون')
        ->and($concisePreview->description)->toContain('السيرة الذاتية')
        ->and($concisePreview->description)->toContain('وزير الداخلية')
        ->and($concisePreview->description)->not->toContain('·')
        ->and($concisePreview->description)->not->toContain('—')
        ->and(mb_strlen($concisePreview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($concisePreview->description))->toBeLessThanOrEqual(158);

    $longRole = GovtOfficial::create([
        'slug' => 'ahmad-al-sharaa-seo-test',
        'full_name_ar' => 'أحمد الشرع',
        'display_name_ar' => 'أحمد الشرع',
        'bio_summary_ar' => null,
        'office_status' => 'in_office',
        'highest_tier' => 'head_of_state',
        'cv_completeness' => 'full_cv',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    GovtTenure::create([
        'official_id' => $longRole->id,
        'role_title_ar' => 'رئيس الجمهورية العربية السورية',
        'institution_name_ar' => 'رئاسة الجمهورية العربية السورية',
        'tier' => 'head_of_state',
        'status' => 'current',
        'started_at' => '2025-01-29',
    ]);

    $longPreview = $resolver->resolve(
        Request::create('/govtcvs/'.$longRole->slug, 'GET'),
        '/govtcvs/'.$longRole->slug,
    );
    expect($longPreview)->not->toBeNull()
        ->and($longPreview->title)->toBe('أحمد الشرع: رئيس الجمهورية العربية السورية والسيرة الذاتية | مسؤولون سوريون')
        ->and($longPreview->description)->toContain('السيرة الذاتية')
        ->and($longPreview->description)->toContain('رئيس الجمهورية العربية السورية')
        ->and($longPreview->description)->not->toContain('·')
        ->and($longPreview->description)->not->toContain('—')
        ->and(mb_strlen($longPreview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($longPreview->description))->toBeLessThanOrEqual(158);

    $noRole = GovtOfficial::create([
        'slug' => 'no-role-official-seo-test',
        'full_name_ar' => 'سالم الأحمد',
        'display_name_ar' => 'سالم الأحمد',
        'bio_summary_ar' => 'مسؤول إداري سوري عمل في عدد من المؤسسات الحكومية.',
        'office_status' => 'former',
        'highest_tier' => 'director',
        'cv_completeness' => 'partial',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $noRolePreview = $resolver->resolve(
        Request::create('/govtcvs/'.$noRole->slug, 'GET'),
        '/govtcvs/'.$noRole->slug,
    );
    expect($noRolePreview)->not->toBeNull()
        ->and($noRolePreview->title)->toBe('سالم الأحمد: السيرة الذاتية والمناصب الرسمية | مسؤولون سوريون')
        ->and($noRolePreview->description)->toContain('السيرة الذاتية')
        ->and(mb_strlen($noRolePreview->description))->toBeGreaterThanOrEqual(110)
        ->and(mb_strlen($noRolePreview->description))->toBeLessThanOrEqual(158);

    // ProfilePage + Person JSON-LD remains valid
    $meta = SeoMeta::resolve(Request::create('/govtcvs/'.$concise->slug, 'GET'));
    $graph = json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];
    $profilePage = collect($graph)->firstWhere('@type', 'ProfilePage');
    expect($profilePage)->not->toBeNull()
        ->and($profilePage['mainEntity']['@type'])->toBe('Person')
        ->and($profilePage['mainEntity']['name'])->toBe('أنس خطاب')
        ->and($profilePage['mainEntity']['jobTitle'])->toBe('وزير الداخلية');
});

test('MinistryPreview produces high-CTR titles, clean Arabic descriptions, and valid JSON-LD across current, sovereign, and historical entries', function () {
    $resolver = app(MinistryPreview::class);

    $comms = $resolver->resolve(Request::create('/ministries/communications', 'GET'), '/ministries/communications');
    expect($comms)->not->toBeNull()
        ->and($comms->title)->toBe('وزارة الاتصالات وتقانة المعلومات السورية: الوزير الحالي (عبد السلام هيكل) والحسابات الرسمية | وزارات سوريا')
        ->and($comms->description)->toContain('عبد السلام هيكل')
        ->and($comms->description)->toContain('29 آذار 2025')
        ->and($comms->description)->toContain('الاتصالات وتقانة المعلومات')
        ->and($comms->description)->toContain('التسلسل الزمني للوزراء (2024–2026) والمراسيم والحسابات الرسمية الموثّقة.')
        ->and($comms->description)->not->toContain('—')
        ->and(mb_strlen($comms->description))->toBeLessThanOrEqual(160);

    $social = $resolver->resolve(Request::create('/ministries/social-affairs', 'GET'), '/ministries/social-affairs');
    expect($social)->not->toBeNull()
        ->and($social->title)->toContain('الوزيرة الحالية (هند قبوات)')
        ->and($social->description)->toContain('هند قبوات');

    $presidency = $resolver->resolve(Request::create('/ministries/presidency', 'GET'), '/ministries/presidency');
    expect($presidency)->not->toBeNull()
        ->and($presidency->title)->toBe('رئاسة الجمهورية العربية السورية: القيادة الحالية (أحمد الشرع) والحسابات الرسمية | وزارات سوريا')
        ->and($presidency->description)->toContain('أحمد الشرع')
        ->and($presidency->description)->toContain('29 كانون الثاني 2025');

    $electricity = $resolver->resolve(Request::create('/ministries/electricity', 'GET'), '/ministries/electricity');
    expect($electricity)->not->toBeNull()
        ->and($electricity->title)->toBe('وزارة الكهرباء السورية: تاريخ الوزراء ومسار الدمج والفصل | وزارات سوريا')
        ->and($electricity->description)->toContain('وزارة الطاقة')
        ->and($electricity->description)->toContain('29 آذار 2025');

    $meta = SeoMeta::resolve(Request::create('/ministries/communications', 'GET'));
    $graph = json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];
    $webPage = collect($graph)->firstWhere('@type', 'WebPage');
    $person = collect($graph)->firstWhere('@type', 'Person');

    expect($webPage['mainEntity']['@type'] ?? null)->toBe('GovernmentOrganization')
        ->and($webPage['mainEntity']['name'] ?? null)->toBe('وزارة الاتصالات وتقانة المعلومات')
        ->and($person)->not->toBeNull()
        ->and($person['name'])->toBe('عبد السلام هيكل');
});

test('ministries.json summaries and lineage summaries obey Arabic style rules and cover every ministry', function () {
    $data = Facts::ministries();

    foreach ($data['eras'] as $era) {
        expect($era['summary_ar'])->not->toBeEmpty()
            ->and($era['summary_ar'])->not->toContain('—')
            ->and($era['summary_ar'])->not->toContain('تم إحداث');
    }

    foreach ($data['restructurings'] as $item) {
        expect($item['summary_ar'])->not->toBeEmpty()
            ->and($item['summary_ar'])->not->toContain('—')
            ->and($item['summary_ar'])->not->toContain('تم إحداث');
    }

    foreach ($data['ministries'] as $ministry) {
        expect($ministry['summary_ar'] ?? '')->not->toBeEmpty("Missing summary_ar on {$ministry['slug']}")
            ->and($ministry['summary_ar'])->not->toContain('—')
            ->and($ministry['summary_ar'])->not->toContain('تم إحداث')
            ->and($ministry['summary_ar'])->not->toContain('بتاريخ');

        if (! empty($ministry['lineage_summary_ar'])) {
            expect($ministry['lineage_summary_ar'])->not->toContain('—')
                ->and($ministry['lineage_summary_ar'])->not->toContain('تم إحداث')
                ->and($ministry['lineage_summary_ar'])->not->toContain('بتاريخ');
        }
    }
});
