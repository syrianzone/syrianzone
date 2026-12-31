<?php

use App\Models\Crossing;
use App\Services\Sitemap\SitemapBuilder;
use Database\Seeders\CrossingSeeder;
use Inertia\Testing\AssertableInertia as Assert;

/** Changes a crossing the way the admin console does: the row, then the public cache. */
function editCrossing(string $slug, array $attributes): void
{
    $crossing = Crossing::firstWhere('slug', $slug);
    test()->travel(1)->minutes();
    $crossing->update($attributes);
    Crossing::forgetPublicCache();
}

function publicCrossing(string $slug): array
{
    return collect(Crossing::publicDataset()['crossings'])->firstWhere('slug', $slug);
}

test('the crossings page is public and renders its inertia component', function () {
    $this->get('/crossings')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Crossings/Index'));
});

test('the crossings page is listed in the sitemap', function () {
    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://syrian.zone/crossings', escape: false);
});

test('the status an admin saves decides what the public row says', function () {
    $this->seed(CrossingSeeder::class);
    expect(publicCrossing('qamishli')['openingSoon'])->toBeTrue();

    editCrossing('qamishli', ['status' => 'open']);
    editCrossing('nassib', ['status' => 'opening_soon']);
    editCrossing('al-rai', ['status' => 'closed']);

    expect(publicCrossing('qamishli')['openingSoon'])->toBeFalse()
        ->and(publicCrossing('nassib')['openingSoon'])->toBeTrue()
        ->and(publicCrossing('al-rai')['status'])->toBe('closed');
});

test('a row is dated by its last edit, and by the snapshot until then', function () {
    $this->seed(CrossingSeeder::class);
    $snapshot = Crossing::publicDataset()['meta']['asOf'];

    $this->travelTo('2027-01-05 23:30:00');
    editCrossing('nassib', ['hours_ar' => 'على مدار الساعة طوال الأسبوع']);
    Crossing::create(['slug' => 'new-gate', 'name_ar' => 'منفذ جديد', 'type' => 'crossing', 'status' => 'open', 'sort_order' => 30, 'is_active' => true]);
    Crossing::forgetPublicCache();

    expect(publicCrossing('bab-al-hawa')['asOf'])->toBe($snapshot)
        // 23:31 UTC is already the next day in Damascus.
        ->and(publicCrossing('nassib')['asOf'])->toBe('2027-01-06')
        ->and(publicCrossing('new-gate')['asOf'])->toBe('2027-01-06');
});

test('a row still holding older facts does not take the date of newer ones', function () {
    $this->seed(CrossingSeeder::class);
    Crossing::where('slug', 'jdaydet-yabous')->toBase()->update(['hours_ar' => 'على مدار الساعة']);
    Crossing::forgetPublicCache();

    expect(publicCrossing('jdaydet-yabous')['asOf'])->toBe('2026-08-29')
        ->and(publicCrossing('dabbousieh')['asOf'])->toBe('2026-12-24');
});

test('a crossing page carries its own row and its neighbours on the same border', function () {
    $this->seed(CrossingSeeder::class);
    editCrossing('nassib', ['name_ar' => 'منفذ نصيب المعدّل']);

    $this->get('/crossings/nassib')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Crossings/Show')
            ->where('crossing.name', 'منفذ نصيب المعدّل')
            ->where('crossingsMeta.source', 'الهيئة العامة للمنافذ البرية والبحرية')
            ->has('related', 6));

    $this->get('/crossings/arida')
        ->assertInertia(fn (Assert $page) => $page
            ->has('related', 4)
            ->where('related', fn ($related) => collect($related)->every(
                fn ($other) => $other['direction'] === 'west' && $other['slug'] !== 'arida',
            )));
});

test('the share preview, the sitemap and the governorate page follow the table, not the bundled file', function () {
    $this->seed(CrossingSeeder::class);
    editCrossing('nassib', ['status' => 'closed', 'name_ar' => 'منفذ نصيب المعدّل']);
    editCrossing('bab-al-hawa', ['is_active' => false]);

    $meta = seoMetaFor('/crossings/nassib');
    expect($meta['title'])->toStartWith('منفذ نصيب المعدّل')
        ->and($meta['description'])->toContain('مغلق')->not->toContain('على مدار الساعة')
        ->and(seoMetaFor('/crossings?c=1')['title'])->toBe(seoMetaFor('/crossings')['title']);

    $paths = array_map(fn ($url) => $url->path, app(SitemapBuilder::class)->build());
    expect($paths)->toContain('/crossings/nassib')->not->toContain('/crossings/bab-al-hawa');

    $this->get('/governorates/idlib')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where(
            'crossings',
            fn ($crossings) => ! collect($crossings)->contains('slug', 'bab-al-hawa'),
        ));
});

test('the reopened Arida crossing is corrected once and never over an admin\'s edit', function () {
    $this->seed(CrossingSeeder::class);
    $stale = 'عودة السوريين من لبنان فقط';
    $arida = Crossing::firstWhere('slug', 'arida');
    $arida->update(['notes_ar' => $stale, 'meta' => [...$arida->meta, 'opType' => $stale]]);

    $migration = require database_path('migrations/2026_12_24_100000_correct_reopened_arida_crossing.php');
    $migration->up();

    expect(publicCrossing('arida')['opType'])->toBe('مسافرين وتجاري')
        ->and(publicCrossing('arida')['windows'])->toEqual([['start' => '06:00', 'end' => '19:00']]);

    editCrossing('arida', ['notes_ar' => 'مسافرين فقط']);
    $migration->up();
    expect(publicCrossing('arida')['opType'])->toBe('مسافرين فقط');
});

test('hours and traffic typed in the admin form reach the page', function () {
    $this->seed(CrossingSeeder::class);

    editCrossing('al-rai', ['hours_ar' => '08:00 - 14:00', 'notes_ar' => 'مسافرين فقط']);
    editCrossing('semalka', ['hours_ar' => 'مسافرين: 09:00 - 15:00 | تجاري: على مدار الساعة']);
    editCrossing('nassib', ['hours_ar' => 'من الصباح حتى المغيب']);
    // The form's own example.
    editCrossing('kasab', ['hours_ar' => 'يومياً 08:00 - 18:00']);
    editCrossing('jarablus', ['name_en' => 'Jarablus']);

    expect(publicCrossing('al-rai'))->toMatchArray([
        'windows' => [['start' => '08:00', 'end' => '14:00']],
        'opType' => 'مسافرين فقط',
    ])
        ->and(publicCrossing('semalka')['windows'])->toBe([
            ['label' => 'مسافرين', 'start' => '09:00', 'end' => '15:00'],
            ['label' => 'تجاري', 'h24' => true],
        ])
        ->and(publicCrossing('kasab')['windows'])->toBe([['start' => '08:00', 'end' => '18:00']])
        // Words that are not times leave no window to work a status out from.
        ->and(publicCrossing('nassib'))->toMatchArray(['windows' => [], 'hours_ar' => 'من الصباح حتى المغيب'])
        ->and(publicCrossing('jarablus')['windows'])->toEqual([['start' => '08:30', 'end' => '20:00']]);
});

test('hours in words keep the windows saved with them', function () {
    $this->seed(CrossingSeeder::class);
    $meta = Crossing::firstWhere('slug', 'jdaydet-yabous')->meta;

    editCrossing('jdaydet-yabous', [
        'hours_ar' => 'يومياً حتى الواحدة ليلاً',
        'meta' => [...$meta, 'windows' => [['start' => '07:00', 'end' => '01:00']]],
    ]);

    expect(publicCrossing('jdaydet-yabous')['windows'])->toEqual([['start' => '07:00', 'end' => '01:00']]);
});

test('a row saved with unusable details never breaks the public list', function () {
    $this->seed(CrossingSeeder::class);
    editCrossing('nassib', ['meta' => ['windows' => [['h24' => true], ['start' => '08:00']], 'direction' => 'North', 'override' => ['status' => 'مغلق']]]);
    editCrossing('al-rai', ['meta' => ['windows' => '08:00-17:00', 'override' => 'closed']]);
    editCrossing('kasab', ['notes_ar' => 'مسافرين', 'meta' => ['opType' => ['ar' => 'تجاري'], 'windows' => [['h24' => 'false', 'start' => '08:00', 'end' => '17:00']]]]);

    // One bad window drops them all: half the hours could claim a wrong status.
    expect(publicCrossing('nassib'))->toMatchArray(['windows' => [], 'direction' => null, 'override' => null])
        ->and(publicCrossing('al-rai'))->toMatchArray(['windows' => [], 'override' => null])
        ->and(publicCrossing('kasab'))->toMatchArray(['windows' => [], 'opType' => 'مسافرين']);
});

test('a crossing added in the admin gets its own number and a dialable phone', function () {
    $this->seed(CrossingSeeder::class);
    foreach (['+963 989 860 267', '0989860267', '00963989860267'] as $i => $phone) {
        Crossing::create(['slug' => "new-{$i}", 'name_ar' => 'منفذ جديد', 'type' => 'crossing', 'status' => 'open', 'sort_order' => 8, 'phone' => $phone, 'is_active' => true]);
    }
    Crossing::forgetPublicCache();

    $rows = collect(Crossing::publicDataset()['crossings']);
    expect($rows->pluck('n')->duplicates())->toBeEmpty()
        ->and($rows->whereIn('slug', ['new-0', 'new-1', 'new-2'])->pluck('intl')->unique()->values()->all())->toBe(['963989860267']);
});

test('the share preview gives no hours for a crossing an override closes', function () {
    $this->seed(CrossingSeeder::class);
    $meta = Crossing::firstWhere('slug', 'nassib')->meta;
    editCrossing('nassib', ['meta' => [...$meta, 'override' => ['status' => 'closed', 'message' => 'مغلق للصيانة']]]);

    expect(seoMetaFor('/crossings/nassib')['description'])->toContain('مغلق')->not->toContain('على مدار الساعة');
});
