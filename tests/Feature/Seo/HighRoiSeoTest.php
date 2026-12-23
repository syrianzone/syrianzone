<?php

use App\Models\GovApp;
use App\Services\Sitemap\SitemapBuilder;
use App\Support\Facts;
use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\Pages;
use Database\Seeders\CrossingSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

test('crossing detail page renders with CivicStructure JSON-LD, self-canonical, and sitemap entry', function () {
    $this->seed(CrossingSeeder::class);

    $response = $this->get('/crossings/bab-al-hawa')->assertOk();

    $response->assertSee('rel="canonical" href="'.rtrim((string) config('seo.base_url'), '/').'/crossings/bab-al-hawa"', false);
    $response->assertSee('CivicStructure', false);
    $response->assertInertia(fn ($page) => $page
        ->component('Crossings/Show')
        ->where('slug', 'bab-al-hawa'));

    $sitemapPaths = array_map(fn ($u) => $u->path, app(SitemapBuilder::class)->build());
    $crossings = Facts::json('crossings')['crossings'] ?? [];

    expect($crossings)->toHaveCount(20);
    foreach ($crossings as $crossing) {
        expect($sitemapPaths)->toContain('/crossings/'.$crossing['slug']);
    }
});

test('crossings query link canonicalizes to the dedicated crossing slug page and unknown slugs 404', function () {
    $this->seed(CrossingSeeder::class);

    $this->get('/crossings?c=1')
        ->assertOk()
        ->assertSee('rel="canonical" href="'.rtrim((string) config('seo.base_url'), '/').'/crossings/bab-al-hawa"', false);

    $this->get('/crossings/does-not-exist')->assertNotFound();
});

test('governorate prayer pages render with city metadata, live Fajr/Maghrib description, and sitemap entry', function () {
    Carbon::setTestNow(Carbon::parse('2026-11-26 12:00:00', 'Asia/Damascus'));
    Cache::flush();

    Http::fake([
        '*/timings/*' => Http::response([
            'code' => 200,
            'data' => [
                'timings' => [
                    'Fajr' => '05:18 (+03)',
                    'Sunrise' => '06:48 (+03)',
                    'Dhuhr' => '12:15 (+03)',
                    'Asr' => '15:02 (+03)',
                    'Maghrib' => '16:35 (+03)',
                    'Isha' => '17:58 (+03)',
                ],
                'date' => [
                    'hijri' => ['day' => '16', 'month' => ['ar' => 'جُمادى الآخرة'], 'year' => '1448'],
                ],
            ],
        ], 200),
        '*/calendar/*' => Http::response(['code' => 500], 500),
    ]);

    try {
        $response = $this->get('/muslim/prayer/aleppo')->assertOk();

        $response->assertSee('rel="canonical" href="'.rtrim((string) config('seo.base_url'), '/').'/muslim/prayer/aleppo"', false);
        $response->assertSee('مواقيت الصلاة في حلب اليوم: أوقات الأذان وعدّاد الفجر والمغرب (تشرين الثاني 2026)', false);
        $response->assertSee('الفجر 05:18 والمغرب 16:35 بتوقيت سوريا', false);
        $response->assertSee('الفجر والشروق والظهر والعصر والمغرب والعشاء', false);
        $response->assertSee('FAQPage', false);
        $response->assertInertia(fn ($page) => $page
            ->component('Muslim/Prayer/Index')
            ->where('initialCity', 'aleppo')
            ->where('initialCityName', 'حلب'));
    } finally {
        Carbon::setTestNow();
    }

    $this->get('/muslim/prayer/unknown-city')->assertNotFound();

    $sitemapPaths = array_map(fn ($u) => $u->path, app(SitemapBuilder::class)->build());
    foreach (Facts::governorates() as $gov) {
        expect($sitemapPaths)->toContain('/muslim/prayer/'.$gov['id']);
    }
});

test('governorate prayer pages fall back cleanly when upstream prayer timings are unavailable', function () {
    Carbon::setTestNow(Carbon::parse('2026-11-26 12:00:00', 'Asia/Damascus'));
    Cache::flush();
    Http::fake(['*' => Http::response(['code' => 500], 500)]);

    try {
        $fallbackResponse = $this->get('/muslim/prayer/homs')->assertOk();
        $fallbackResponse->assertSee('مواقيت الصلاة في حمص اليوم: أوقات الأذان وعدّاد الفجر والمغرب (تشرين الثاني 2026)', false);
        $fallbackResponse->assertSee('جدول أوقات الفجر والشروق والظهر والعصر والمغرب والعشاء بتوقيت سوريا', false);
    } finally {
        Carbon::setTestNow();
    }
});

test('ramadan hub and governorate pages render upgraded 1448/2027 metadata and FAQPage JSON-LD', function () {
    $base = rtrim((string) config('seo.base_url'), '/');

    $hubResponse = $this->get('/muslim/ramadan')->assertOk();
    $hubResponse->assertSee('rel="canonical" href="'.$base.'/muslim/ramadan"', false);
    $hubResponse->assertSee('إمساكية رمضان 1448 هـ / 2027 م في سوريا: الإمساك والإفطار', false);
    $hubResponse->assertSee('FAQPage', false);
    $hubResponse->assertSee($base.'/muslim/ramadan#faq', false);

    $cityResponse = $this->get('/muslim/ramadan/latakia')->assertOk();
    $cityResponse->assertSee('rel="canonical" href="'.$base.'/muslim/ramadan/latakia"', false);
    $cityResponse->assertSee('إمساكية رمضان 1448 / 2027 في اللاذقية: مواعيد الإمساك والإفطار والفجر والمغرب', false);
    $cityResponse->assertSee('غرة الشهر المتوقعة 8 شباط 2027', false);
    $cityResponse->assertSee('FAQPage', false);
    $cityResponse->assertSee($base.'/muslim/ramadan/latakia#faq', false);
});

test('rich govapp page emits FAQPage JSON-LD alongside SoftwareApplication', function () {
    GovApp::create([
        'id' => 'faq-test-app',
        'name' => 'FAQ Test App',
        'name_ar' => 'تطبيق اختبار الأسئلة',
        'description' => 'Test',
        'description_ar' => 'وصف تجريبي',
        'overview_ar' => 'نظرة عامة تفصيلية عن التطبيق الحكومي الرسمي في سوريا.',
        'features' => ['ميزة 1', 'ميزة 2', 'ميزة 3'],
        'faqs' => [
            ['q' => 'هل التطبيق مجاني؟', 'a' => 'نعم، مجاني بالكامل.'],
        ],
        'links' => ['official' => 'https://example.gov.sy'],
        'order_column' => 1,
        'is_active' => true,
    ]);

    $this->get('/govapps/faq-test-app')
        ->assertOk()
        ->assertSee('SoftwareApplication', false)
        ->assertSee('FAQPage', false)
        ->assertSee('هل التطبيق مجاني؟', false);
});

test('phased-out /party redirects 301 to / and is excluded from page table, static cards, sitemap, and llms.txt', function () {
    $this->get('/party')
        ->assertMovedPermanently()
        ->assertRedirect('/');

    expect(Pages::paths())->not->toContain('/party')
        ->and(StaticCards::forPath('/party'))->toBeNull();

    $sitemapPaths = array_map(fn ($u) => $u->path, app(SitemapBuilder::class)->build());
    expect($sitemapPaths)->not->toContain('/party');

    $llms = $this->get('/llms.txt')->assertOk()->getContent();
    expect($llms)->not->toContain('/party')
        ->and($llms)->toContain('/govapps/{id}')
        ->and($llms)->toContain('/crossings/{slug}')
        ->and($llms)->toContain('/muslim/prayer/{city}');
});
