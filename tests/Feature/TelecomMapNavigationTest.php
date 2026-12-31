<?php

use App\Models\SiteSetting;
use Illuminate\Support\Facades\Cache;

beforeEach(fn () => Cache::flush());

function runTelecomNavigationMigration(): void
{
    (require database_path('migrations/2026_12_23_120000_move_telecom_map_under_atlas_in_site_navigation.php'))->up();
}

function saveNavigation(array $value): void
{
    SiteSetting::create(['key' => SiteSetting::SITE_NAVIGATION_KEY, 'value' => $value]);
}

test('the telecom map is an atlas sub-entry, not a menu entry', function () {
    $items = collect($this->getJson('/api/v1/navigation')->assertOk()->json('data.items'));

    expect($items->pluck('href'))->not->toContain('/atlas/telecom')
        ->and(array_column($items->firstWhere('id', 'atlas')['subCategories'], 'href'))->toContain('/atlas/telecom');
});

test('a saved menu loses its telecom entry and keeps everything else', function () {
    saveNavigation([
        'navbarTopCount' => 4,
        'useSeparateNavbarOrder' => true,
        'navbarOrder' => ['telecom_map', 'atlas', 'transit'],
        'items' => [
            ['id' => 'telecom_map', 'title' => 'خريطة الاتصالات', 'href' => '/telecom-map'],
            ['id' => 'atlas', 'title' => 'أطلسنا', 'href' => '/atlas', 'subCategories' => []],
            ['id' => 'mine', 'title' => 'رابط خاص', 'href' => '/mine'],
        ],
    ]);

    runTelecomNavigationMigration();
    runTelecomNavigationMigration();

    $navigation = SiteSetting::getNavigation();
    $items = collect($navigation['items']);
    $atlas = $items->firstWhere('id', 'atlas');

    expect($items->pluck('id'))->not->toContain('telecom_map')->toContain('mine')
        ->and($atlas['title'])->toBe('أطلسنا')
        ->and(array_column($atlas['subCategories'], 'href'))->toBe(['/atlas/telecom'])
        ->and($navigation['navbarTopCount'])->toBe(4)
        ->and(array_slice($navigation['navbarOrder'], 0, 2))->toBe(['atlas', 'transit']);
});

test('a saved menu without the entry is left untouched', function () {
    $value = ['items' => [['id' => 'atlas', 'title' => 'أطلس', 'href' => '/atlas', 'subCategories' => []]]];
    saveNavigation($value);

    runTelecomNavigationMigration();

    expect(SiteSetting::where('key', SiteSetting::SITE_NAVIGATION_KEY)->first()->value)->toBe($value);
});
