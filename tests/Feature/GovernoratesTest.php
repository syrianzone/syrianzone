<?php

use App\Models\City;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\Place;
use App\Models\Population\PopulationDemographic;
use App\Models\Route as TransitRoute;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Governorates\GovernorateDataService;
use App\Services\Sitemap\ImageSitemapBuilder;
use App\Services\Sitemap\SitemapBuilder;
use App\Support\Facts;
use App\Support\Seo\SeoMeta;
use Database\Seeders\CrossingSeeder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    Cache::flush();
    Http::preventStrayRequests();
});

/** The atlas fixture: a DTM round with Damascus (1,300 people) and Aleppo (4,135), January 2026. */
function importAtlasPopulation(): void
{
    (new AdminDivisionsImporter(DATASET_FIXTURE))->import();
    (new DtmImporter(DATASET_FIXTURE))->import();
}

function fakeAladhanSuccess(): void
{
    Http::fake([
        '*' => Http::response([
            'code' => 200,
            'data' => [
                'timings' => [
                    'Fajr' => '05:15',
                    'Sunrise' => '06:42',
                    'Dhuhr' => '12:20',
                    'Asr' => '15:25',
                    'Maghrib' => '17:58',
                    'Isha' => '19:20',
                ],
                'date' => [
                    'hijri' => [
                        'day' => '15',
                        'month' => ['ar' => 'جمادى الآخرة'],
                        'year' => '1448',
                    ],
                ],
            ],
        ], 200),
    ]);
}

function fakeAladhanFailure(): void
{
    Http::fake([
        '*' => Http::response([], 503),
    ]);
}

test('governorates hub renders 200 with all 14 governorates, svg map, and SEO metadata', function () {
    $response = $this->get('/governorates')->assertOk();

    $response->assertSee('محافظات سوريا الـ14', false)
        ->assertSee('rel="canonical" href="'.rtrim((string) config('seo.base_url'), '/').'/governorates"', false)
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Index')
            ->has('governorates', 14)
            ->has('svgMap.shapes', 14));
});

test('the governorates API sums the atlas population and cites the DTM round', function () {
    importAtlasPopulation();

    // Strings, not nulls: the OpenAPI spec once documented these as always
    // null, and clients generated from it rejected the response.
    $this->getJson('/api/v1/governorates')
        ->assertOk()
        ->assertJsonPath('data.populationMeta', [
            'year' => '2026',
            'as_of' => '2026-01',
            'period_ar' => 'كانون الثاني 2026',
            'source_ar' => 'مصفوفة تتبع النزوح في المنظمة الدولية للهجرة',
            'source_url' => 'https://example.org/dtm',
            'note' => 'تقديرات وليست تعداداً سكانياً، والمجموع الوطني أعلى من تقدير الأمم المتحدة لعدد السكان.',
            'total' => 5435,
        ])
        ->assertJsonPath('data.governorates.0.id', 'damascus')
        ->assertJsonPath('data.governorates.0.population.value', 1300)
        ->assertJsonPath('data.governorates.1.population.value', 4135)
        ->assertJsonPath('data.governorates.2.population', null);
});

test('the governorate pages read the current DTM round, not the old population table', function () {
    fakeAladhanSuccess();
    importAtlasPopulation();
    PopulationDemographic::create([
        'data_type' => 'population', 'source_id' => 4, 'note' => 'Governorate populations', 'date' => '2021-01-01',
        'source_url' => 'https://www.geo-ref.net/en/syr.htm', 'city_name' => 'Aleppo', 'value' => 4118000,
    ]);

    $this->get('/governorates/aleppo')->assertOk()
        ->assertInertia(fn ($page) => $page
            ->where('population.value', 4135)
            ->where('population.source_url', 'https://example.org/dtm'));
});

test('the governorates API has no population summary without population data', function () {
    $this->getJson('/api/v1/governorates')
        ->assertOk()
        ->assertJsonPath('data.populationMeta', null);
});

test('every governorate id returns 200 with a unique title, canonical, and AdministrativeArea JSON-LD', function () {
    fakeAladhanFailure();

    $titles = [];
    $descriptions = [];
    $base = rtrim((string) config('seo.base_url'), '/');

    foreach (Facts::governorates() as $gov) {
        $id = (string) $gov['id'];
        $response = $this->get('/governorates/'.$id)->assertOk();
        $html = $response->getContent();

        expect(preg_match('#<title[^>]*>(.*?)</title>#s', $html, $titleMatch))->toBe(1);
        expect(preg_match('#<meta[^>]*name="description"[^>]*content="([^"]+)"#', $html, $descMatch))->toBe(1);

        $titles[] = $titleMatch[1];
        $descriptions[] = $descMatch[1];

        $decodedDesc = html_entity_decode($descMatch[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $descLen = mb_strlen($decodedDesc);
        expect($titleMatch[1])->toContain('محافظة '.$gov['name_ar'].': السكان والمحافظ وأرقام الطوارئ ومواقيت الصلاة')
            ->and($descLen)->toBeGreaterThanOrEqual(120, "{$id}: description length {$descLen}")
            ->and($descLen)->toBeLessThanOrEqual(158, "{$id}: description length {$descLen}")
            ->and($decodedDesc)->not->toContain('—');

        $response->assertSee('rel="canonical" href="'.$base.'/governorates/'.$id.'"', false)
            ->assertSee('AdministrativeArea', false)
            ->assertSee('BreadcrumbList', false)
            ->assertSee('ContactPoint', false)
            ->assertSee('FAQPage', false)
            ->assertSee('الجمهورية العربية السورية', false)
            ->assertInertia(fn ($page) => $page
                ->component('Governorates/Show')
                ->where('governorate.id', $id)
                ->has('nationalEmergency', 8)
                ->has('otherGovernorates', 13));
    }

    expect(count(array_unique($titles)))->toBe(14)
        ->and(count(array_unique($descriptions)))->toBe(14);
});

test('unknown governorate id returns 404', function () {
    $this->get('/governorates/unknown-city')->assertNotFound();
    $this->get('/governorates/not-a-governorate')->assertNotFound();
});

test('sitemap includes hub and all 14 governorate pages, and image sitemap includes all 14 governorate icons', function () {
    $sitemapPaths = array_map(fn ($u) => $u->path, app(SitemapBuilder::class)->build());

    expect($sitemapPaths)->toContain('/governorates');
    foreach (Facts::governorates() as $gov) {
        expect($sitemapPaths)->toContain('/governorates/'.$gov['id']);
    }

    $imageEntries = collect(app(ImageSitemapBuilder::class)->build())->keyBy('path');
    $icons = GovernorateDataService::allIconPaths();

    expect($icons)->toHaveCount(14)
        ->and($imageEntries->has('/governorates'))->toBeTrue()
        ->and($imageEntries['/governorates']->images)->toHaveCount(14);

    foreach ($icons as $id => $path) {
        expect($imageEntries->has('/governorates/'.$id))->toBeTrue()
            ->and($imageEntries['/governorates/'.$id]->images)->toContain($path);
    }
});

test('governorate page omits missing dynamic sections when data is absent', function () {
    fakeAladhanFailure();

    // Empty database: Damascus has no crossings, no transit rows, no places, no phonebook, no population rows, no live prayer timings.
    $this->get('/governorates/damascus')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Show')
            ->where('population', null)
            ->where('prayer', null)
            ->where('transit', null)
            ->where('crossings', [])
            ->where('places', null)
            ->where('phonebook', [])
            // Sourced governor fallback from resources/data/governorates/governors.json still populates officials
            ->where('officials.governor.name_ar', 'ماهر محمد مروان إدلبي')
            ->where('officials.jard_credit.name_ar', 'جَرد'));
});

test('governorate page populates all sections and Person JSON-LD when backed by data', function () {
    fakeAladhanSuccess();

    importAtlasPopulation();

    $official = GovtOfficial::create([
        'slug' => 'azzam-al-gharib',
        'full_name_ar' => 'عزام محمد الغريب',
        'display_name_ar' => 'عزام الغريب',
        'portrait_url' => '/images/govtcvs/azzam.webp',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $official->id,
        'institution_name_ar' => 'محافظة حلب',
        'role_title_ar' => 'محافظ حلب',
        'tier' => 'governor',
        'status' => 'current',
        'started_at' => '2024-12-21',
    ]);

    City::create([
        'id' => 'aleppo',
        'name_ar' => 'حلب',
        'name_en' => 'Aleppo',
        'center' => 'POINT(37.1343 36.2021)',
        'bounds' => 'POLYGON((37.0 36.1, 37.3 36.1, 37.3 36.3, 37.0 36.3, 37.0 36.1))',
        'zoom' => 12,
        'status' => 'active',
    ]);

    TransitRoute::create([
        'id' => 'aleppo-line-1',
        'city_id' => 'aleppo',
        'name_ar' => 'خط سيف الدولة — الجامعة',
        'status' => 'published',
    ]);

    $place = Place::factory()->approved()->create([
        'name' => 'قلعة حلب',
        'category' => 'historical',
        'lat' => 36.1992,
        'lng' => 37.1626,
    ]);

    PhonebookCategory::create([
        'id' => 'ministry_of_interior',
        'label_ar' => 'وزارة الداخلية',
        'label_en' => 'Ministry of Interior',
        'icon' => 'shield',
        'order_column' => 1,
        'is_active' => true,
    ]);

    PhonebookEntry::create([
        'id' => 'pb-aleppo-1',
        'category_id' => 'ministry_of_interior',
        'name_ar' => 'إدارة الأمن العام (عمليات حلب)',
        'name_en' => 'Aleppo Security Operations',
        'number' => '2241300',
        'is_whatsapp' => false,
        'order_column' => 1,
        'is_active' => true,
    ]);

    $response = $this->get('/governorates/aleppo')->assertOk();

    // Person JSON-LD emitted for well-sourced governor
    $response->assertSee('"@type":"Person"', false)
        ->assertSee('عزام محمد الغريب', false)
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Show')
            ->where('population.value', 4135)
            ->where('population.year', '2026')
            ->where('population.period_ar', 'كانون الثاني 2026')
            ->where('officials.governor.slug', 'azzam-al-gharib')
            ->where('prayer.timings.Fajr', '05:15')
            ->where('transit.routes_count', 1)
            ->where('transit.routes.0.name_ar', 'خط سيف الدولة — الجامعة')
            ->has('crossings', 3)
            ->where('places.total', 1)
            ->where('places.notable.0.name', 'قلعة حلب')
            ->where('places.notable.0.url', $place->publicPath())
            ->has('phonebook', 1)
            ->where('phonebook.0.number', '2241300'));
});

test('crossing detail page receives its parent governorate prop for cross-linking', function () {
    $this->seed(CrossingSeeder::class);

    $this->get('/crossings/bab-al-hawa')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Crossings/Show')
            ->where('slug', 'bab-al-hawa')
            ->where('governorate.id', 'idlib')
            ->where('governorate.nameAr', 'إدلب'));
});

test('governorates hub and detail pages expose verified 01-14 national ID prefixes and FAQ schema', function () {
    $this->get('/governorates')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Index')
            ->has('governorates', 14)
            ->where('governorates.0.national_id_prefix', '01')
        );

    $this->get('/governorates/aleppo')
        ->assertOk()
        ->assertSee('ما هو رمز محافظة حلب في الرقم الوطني السوري؟', false)
        ->assertSee('رمز محافظة حلب في الرقم الوطني السوري هو 02', false)
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Show')
            ->where('governorate.id', 'aleppo')
            ->where('governorate.national_id_prefix', '02')
        );

    $this->get('/governorates/rural-damascus')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Governorates/Show')
            ->where('governorate.id', 'rural-damascus')
            ->where('governorate.national_id_prefix', '03')
        );
});

test('phonebook matching maps district cities and regional entries without confusing Damascus and Rural Damascus', function () {
    fakeAladhanFailure();

    PhonebookCategory::create([
        'id' => 'three_digit_emergency',
        'label_ar' => 'أرقام الطوارئ الثلاثية',
        'label_en' => '3-Digit Emergency',
        'icon' => 'phone',
        'order_column' => 1,
        'is_active' => true,
    ]);

    PhonebookCategory::create([
        'id' => 'ministry_of_interior',
        'label_ar' => 'وزارة الداخلية',
        'label_en' => 'Ministry of Interior',
        'icon' => 'shield',
        'order_column' => 2,
        'is_active' => true,
    ]);

    $seed = [
        ['id' => 'em-110', 'category_id' => 'three_digit_emergency', 'name_ar' => 'الإسعاف السريع', 'name_en' => 'Ambulance', 'number' => '110'],
        ['id' => 'em-112', 'category_id' => 'three_digit_emergency', 'name_ar' => 'شرطة النجدة', 'name_en' => 'Police Rescue', 'number' => '112'],
        ['id' => 'em-113', 'category_id' => 'three_digit_emergency', 'name_ar' => 'فوج الإطفاء', 'name_en' => 'Fire', 'number' => '113'],
        ['id' => 'pb-qamishli', 'category_id' => 'ministry_of_interior', 'name_ar' => 'الأمن العام في القامشلي', 'name_en' => 'Qamishli Security', 'number' => '052-422000'],
        ['id' => 'pb-douma', 'category_id' => 'ministry_of_interior', 'name_ar' => 'شرطة منطقة دوما', 'name_en' => 'Douma Police', 'number' => '011-5751111'],
        ['id' => 'pb-al-tall', 'category_id' => 'ministry_of_interior', 'name_ar' => 'مخفر التل', 'name_en' => 'Al-Tall Station', 'number' => '011-5952222'],
        ['id' => 'pb-tv-false-pos', 'category_id' => 'ministry_of_interior', 'name_ar' => 'استعلامات التلفزيون السوري', 'name_en' => 'Syrian TV Info', 'number' => '011-2234567'],
        ['id' => 'pb-secondary-false-pos', 'category_id' => 'ministry_of_interior', 'name_ar' => 'مديرية التعليم الثانوي', 'name_en' => 'Secondary Education', 'number' => '011-3344556'],
        ['id' => 'pb-nawa', 'category_id' => 'ministry_of_interior', 'name_ar' => 'مركز شرطة نوى', 'name_en' => 'Nawa Police', 'number' => '015-7112233'],
        ['id' => 'pb-southern-pair', 'category_id' => 'ministry_of_interior', 'name_ar' => 'المنطقة الجنوبية - درعا والقنيطرة', 'name_en' => 'Southern Region Daraa Quneitra', 'number' => '015-221100'],
        ['id' => 'pb-coast', 'category_id' => 'ministry_of_interior', 'name_ar' => 'غرفة عمليات الساحل', 'name_en' => 'Coast Operations', 'number' => '041-220011'],
        ['id' => 'pb-manbij', 'category_id' => 'ministry_of_interior', 'name_ar' => 'الدفاع المدني في منبج', 'name_en' => 'Manbij Civil Defense', 'number' => '021-771122'],
        ['id' => 'pb-tadmur', 'category_id' => 'ministry_of_interior', 'name_ar' => 'شرطة تدمر', 'name_en' => 'Palmyra Police', 'number' => '031-591000'],
        ['id' => 'pb-khan-arnabah', 'category_id' => 'ministry_of_interior', 'name_ar' => 'أمن خان أرنبة', 'name_en' => 'Khan Arnabah Security', 'number' => '014-311000'],
    ];

    foreach ($seed as $idx => $row) {
        PhonebookEntry::create([
            ...$row,
            'is_whatsapp' => false,
            'order_column' => $idx + 1,
            'is_active' => true,
        ]);
    }

    $service = app(GovernorateDataService::class);

    $hasakah = $service->forGovernorate('hasakah');
    expect(array_column($hasakah['nationalEmergency'], 'number'))->toBe(['110', '112', '113'])
        ->and(array_column($hasakah['phonebook'], 'id'))->toBe(['pb-qamishli']);

    $rural = $service->forGovernorate('rural-damascus');
    expect(array_column($rural['phonebook'], 'id'))->toBe(['pb-douma', 'pb-al-tall']);

    // Damascus must not pick up Rural Damascus towns or false-positive substrings like التلفزيون
    $damascus = $service->forGovernorate('damascus');
    expect(array_column($damascus['phonebook'], 'id'))->toBe([]);

    // Daraa matches نوى and المنطقة الجنوبية - درعا والقنيطرة, not التعليم الثانوي
    $daraa = $service->forGovernorate('daraa');
    expect(array_column($daraa['phonebook'], 'id'))->toBe(['pb-nawa', 'pb-southern-pair']);

    // Quneitra matches both المنطقة الجنوبية - درعا والقنيطرة and خان أرنبة
    $quneitra = $service->forGovernorate('quneitra');
    expect(array_column($quneitra['phonebook'], 'id'))->toBe(['pb-southern-pair', 'pb-khan-arnabah']);

    // Sweida must NOT match المنطقة الجنوبية - درعا والقنيطرة when Daraa and Quneitra are explicitly named
    $sweida = $service->forGovernorate('sweida');
    expect(array_column($sweida['phonebook'], 'id'))->toBe([]);

    // Coast matches both Latakia and Tartus
    expect(array_column($service->forGovernorate('latakia')['phonebook'], 'id'))->toBe(['pb-coast'])
        ->and(array_column($service->forGovernorate('tartus')['phonebook'], 'id'))->toBe(['pb-coast']);

    // Aleppo & Homs district matches
    expect(array_column($service->forGovernorate('aleppo')['phonebook'], 'id'))->toBe(['pb-manbij'])
        ->and(array_column($service->forGovernorate('homs')['phonebook'], 'id'))->toBe(['pb-tadmur']);
});

test('governorate SEO emits FAQPage and ContactPoint JSON-LD with verified emergency and local phonebook data', function () {
    fakeAladhanFailure();

    PhonebookCategory::create([
        'id' => 'ministry_of_interior',
        'label_ar' => 'وزارة الداخلية',
        'label_en' => 'Ministry of Interior',
        'icon' => 'shield',
        'order_column' => 1,
        'is_active' => true,
    ]);

    PhonebookEntry::create([
        'id' => 'pb-homs-sec',
        'category_id' => 'ministry_of_interior',
        'name_ar' => 'الأمن العام في حمص',
        'name_en' => 'Homs General Security',
        'number' => '031-224466',
        'is_whatsapp' => false,
        'order_column' => 1,
        'is_active' => true,
    ]);

    $base = rtrim((string) config('seo.base_url'), '/');
    $meta = SeoMeta::resolve(Request::create('/governorates/homs', 'GET'));
    $graph = json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph'];

    $faq = collect($graph)->firstWhere('@type', 'FAQPage');
    $org = collect($graph)->firstWhere('@type', 'GovernmentOrganization');

    expect($meta['title'])->toBe('محافظة حمص: السكان والمحافظ وأرقام الطوارئ ومواقيت الصلاة | محافظات سوريا')
        ->and($faq)->not->toBeNull()
        ->and($faq['@id'])->toBe($base.'/governorates/homs#faq')
        ->and(count($faq['mainEntity']))->toBeGreaterThanOrEqual(3)
        ->and($faq['mainEntity'][0]['name'])->toContain('أرقام الطوارئ والأمن العام والدفاع المدني في محافظة حمص')
        ->and($faq['mainEntity'][0]['acceptedAnswer']['text'])->toContain('110')
        ->and($faq['mainEntity'][0]['acceptedAnswer']['text'])->toContain('112')
        ->and($faq['mainEntity'][0]['acceptedAnswer']['text'])->toContain('113')
        ->and($faq['mainEntity'][0]['acceptedAnswer']['text'])->toContain('الأمن العام في حمص')
        ->and($faq['mainEntity'][0]['acceptedAnswer']['text'])->toContain('031-224466')
        ->and($org)->not->toBeNull()
        ->and(collect($org['contactPoint'])->pluck('telephone')->all())->toContain('110', '112', '113', '031-224466');
});
