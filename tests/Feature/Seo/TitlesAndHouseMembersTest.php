<?php

use App\Models\HouseMember2026;
use App\Services\Sitemap\SitemapBuilder;
use App\Services\Stats\PlatformStatsService;
use App\Support\Facts;
use App\Support\HouseMembers;
use App\Support\Seo\Preview\Previews;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

test('roznama resolves a dynamic current-year title and passes server today and ramadan props', function () {
    Carbon::setTestNow(Carbon::parse('2026-11-26 10:00:00', Facts::syria()['timezone']));
    $meta2026 = seoMetaFor('/roznama');

    expect($meta2026['title'])->toBe('الروزنامة السورية 2026 — التاريخ اليوم، العطل الرسمية، كم باقي على رمضان | Syrian Zone')
        ->and($meta2026['og_title'])->toBe('الروزنامة السورية 2026 — التاريخ اليوم، العطل الرسمية، كم باقي على رمضان')
        ->and($meta2026['description'])->toContain('2026');

    Carbon::setTestNow(Carbon::parse('2027-01-15 10:00:00', Facts::syria()['timezone']));
    $meta2027 = seoMetaFor('/roznama');
    expect($meta2027['title'])->toBe('الروزنامة السورية 2027 — التاريخ اليوم، العطل الرسمية، كم باقي على رمضان | Syrian Zone');

    Carbon::setTestNow(Carbon::parse('2026-11-26 10:00:00', Facts::syria()['timezone']));
    $this->get('/roznama')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Roznama/Index')
            ->where('serverYear', 2026)
            ->where('serverToday.iso', '2026-11-26')
            ->where('ramadan.hijriYear', 1448)
            ->where('ramadan.expectedStartDate', '2027-02-08')
            ->where('ramadan.daysLeft', 74));

    Carbon::setTestNow();
});

test('transit city pages use the updated title pattern and unique descriptions with route count', function () {
    if (DB::connection()->getDriverName() === 'sqlite') {
        DB::connection()->getPdo()->sqliteCreateFunction('ST_AsGeoJSON', fn ($value) => $value, 1);
    }

    seedCity('damascus', ['name_ar' => 'دمشق', 'name_en' => 'Damascus']);
    seedCity('rif-dimashq', ['name_ar' => 'ريف دمشق', 'name_en' => 'Rif Dimashq']);
    transitRoute('dam-1', 'damascus', ['name_ar' => 'خط المزة']);
    transitRoute('dam-2', 'damascus', ['name_ar' => 'خط برزة']);
    transitRoute('rif-1', 'rif-dimashq', ['name_ar' => 'خط جرمانا']);

    $damascusMeta = seoMetaFor('/transit/city/damascus');
    $rifMeta = seoMetaFor('/transit/city/rif-dimashq');

    expect($damascusMeta['title'])->toBe('مواصلات دمشق وخطوط السرافيس والباصات | ترانزيت سوريا')
        ->and($damascusMeta['description'])->toContain('دمشق')->toContain('2')
        ->and($rifMeta['title'])->toBe('مواصلات ريف دمشق وخطوط السرافيس والباصات | ترانزيت سوريا')
        ->and($rifMeta['description'])->toContain('ريف دمشق')->toContain('1')
        ->and($damascusMeta['description'])->not->toBe($rifMeta['description']);

    $this->get('/transit/city/damascus')
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Transit/city/[id]/Index')
            ->has('lastUpdated'));
});

test('house page is retitled and member pages return 200 or 404 with Person JSON-LD and OG card', function () {
    $houseMeta = seoMetaFor('/house');
    expect($houseMeta['title'])->toBe('أعضاء مجلس الشعب السوري 2026 — الأسماء حسب المحافظة | Syrian Zone');

    $this->get('/house/members/73')
        ->assertOk()
        ->assertSee('مصطفى عبدالوهاب موسى', false)
        ->assertSee('GovernmentOrganization', false)
        ->assertSee('مجلس الشعب السوري', false)
        ->assertSee('BreadcrumbList', false)
        ->assertInertia(fn ($page) => $page
            ->component('House/Show')
            ->where('member.member_number', '73')
            ->where('member.name_ar', 'مصطفى عبدالوهاب موسى')
            ->has('sameGovernorateMembers'));

    $memberMeta = seoMetaFor('/house/members/73');
    $card = Previews::cardSource('house-member')->card('73');
    expect($memberMeta['title'])->toContain('مصطفى عبدالوهاب موسى')
        ->and($memberMeta['title'])->toContain('عضو مجلس الشعب السوري عن محافظة إدلب')
        ->and($memberMeta['image'])->toBe('https://syrian.zone/og/r/house-member/73.png?v='.$card->version());

    $femaleMeta = seoMetaFor('/house/members/176');
    expect($femaleMeta['title'])->toContain('عضوة مجلس الشعب السوري عن محافظة إدلب');

    // The source writes this district «ادلب»; readers see the governorate's own spelling.
    expect(seoMetaFor('/house/members/78')['description'])->toContain('الدائرة: إدلب')->not->toContain('ادلب');

    $this->get('/house/members/999999')->assertNotFound();
    $this->get('/house/members/not-a-number')->assertNotFound();
    expect(Previews::cardSource('house-member')->card('999999'))->toBeNull();
});

test('sitemap includes every house member matching the seeder csv count', function () {
    $csvRows = array_map('str_getcsv', file(database_path('seeders/data/house_members_2026.csv')));
    array_shift($csvRows);
    $csvNumbers = array_values(array_filter(array_map(fn ($r) => trim((string) ($r[11] ?? '')), $csvRows)));

    $sitemapPaths = array_map(fn ($u) => $u->path, app(SitemapBuilder::class)->build());
    $memberPaths = array_values(array_filter($sitemapPaths, fn (string $p) => str_starts_with($p, '/house/members/')));

    expect($csvNumbers)->toHaveCount(count(HouseMembers::all()))
        ->and($memberPaths)->toHaveCount(count($csvNumbers));

    foreach ($csvNumbers as $number) {
        expect($memberPaths)->toContain('/house/members/'.$number);
    }
});

test('a member who left the Assembly is shown as a former member, not among the sitting ones', function () {
    // The Assembly accepted Mudar Hamdan's resignation on 13 September 2026.
    $member = HouseMembers::find('197');
    expect($member['status'])->toBe('resigned')
        ->and(collect(HouseMembers::all())->where('status', 'active'))->toHaveCount(206)
        ->and(array_column(HouseMembers::sameGovernorate('178', $member['governorate_ar']), 'member_number'))
        ->not->toContain('197');

    $meta = seoMetaFor('/house/members/197');
    expect($meta['title'])->toContain('عضو سابق في مجلس الشعب السوري عن محافظة اللاذقية');
    $this->get('/house/members/197')->assertOk()->assertDontSee('"memberOf"', false);

    // The statistics count the snapshot too while the table is empty, as /house does.
    $house = fn () => app(PlatformStatsService::class)->compute()['civic']['representation']['house'];
    expect($house()['total'])->toBe(206)
        ->and($house()['top_governorates'])->toHaveCount(6)
        ->and($house()['top_governorates'][0])->toBe(['name' => 'حلب', 'count' => 47])
        ->and($house()['top_governorates'][1])->toBe(['name' => 'حمص', 'count' => 18]);
    expect(collect(app(PlatformStatsService::class)->compute()['community']['directories'])->firstWhere('key', 'house')['count'])->toBe(206);

    // The same, when the page reads the table.
    foreach ([['901', 'active'], ['902', 'active'], ['903', 'resigned']] as [$number, $status]) {
        HouseMember2026::create(['name_ar' => "عضو {$number}", 'member_number' => $number, 'governorate_ar' => 'حمص', 'status' => $status]);
    }
    $this->get('/house/members/901')->assertInertia(fn ($page) => $page
        ->has('sameGovernorateMembers', 1)
        ->where('sameGovernorateMembers.0.member_number', '902'));
    expect($house())->toBe([
        'total' => 2,
        'top_governorates' => [['name' => 'حمص', 'count' => 2]],
    ]);
});

test('the resignation reaches a table that was already filled', function () {
    $hamdan = HouseMember2026::create(['name_ar' => 'مضر وفيق حمدان', 'member_number' => '197', 'governorate_ar' => 'اللاذقية', 'status' => 'active']);
    $peer = HouseMember2026::create(['name_ar' => 'عضو', 'member_number' => '198', 'governorate_ar' => 'اللاذقية', 'status' => 'active']);

    (require database_path('migrations/2026_12_25_100000_mark_mudar_hamdan_resigned_in_house_members_2026.php'))->up();

    expect($hamdan->fresh()->status)->toBe('resigned')
        ->and($peer->fresh()->status)->toBe('active');
});

test('the known accounts and a corrected birth year reach a table that was already filled', function () {
    $row = fn (string $number, string $name, array $rest = []) => HouseMember2026::create([
        'name_ar' => $name, 'member_number' => $number, 'governorate_ar' => 'حلب', 'status' => 'active', ...$rest,
    ]);
    $both = $row('149', 'حسن محمد سليم صوفان');
    $edited = $row('18', 'مؤيد محمد حبيب', ['facebook_url' => 'https://www.facebook.com/set-in-the-admin']);
    $someoneElse = $row('182', 'عضو آخر');
    $born = $row('133', 'محمود ماضي العلي', ['birth_year' => 1986, 'age' => 40]);

    (require database_path('migrations/2026_12_25_110000_add_known_accounts_to_house_members_2026.php'))->up();

    expect($both->fresh()->only(['facebook_url', 'twitter_url']))->toBe([
        'facebook_url' => 'https://www.facebook.com/HasanMSoufan/', 'twitter_url' => 'https://x.com/hasan0soufan',
    ])
        ->and($edited->fresh()->facebook_url)->toBe('https://www.facebook.com/set-in-the-admin')
        ->and($someoneElse->fresh()->twitter_url)->toBeNull()
        ->and((int) $born->fresh()->birth_year)->toBe(1966)
        ->and((int) $born->fresh()->age)->toBe(60);
});

test('the migration and the file a new table is filled from give the same accounts', function () {
    $migration = require database_path('migrations/2026_12_25_110000_add_known_accounts_to_house_members_2026.php');
    foreach ((new ReflectionClassConstant($migration, 'ACCOUNTS'))->getValue() as [$number, $name, $facebook, $x]) {
        $member = HouseMembers::find($number);
        expect($member['name_ar'])->toBe($name);
        if ($facebook !== null) {
            expect($member['facebook_url'])->toBe($facebook);
        }
        if ($x !== null) {
            expect($member['twitter_url'])->toBe($x);
        }
    }
});
