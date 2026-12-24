<?php

use App\Models\SiteSetting;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(fn () => Cache::flush());

function runVegetationNavigationMigration(): void
{
    (require database_path('migrations/2026_12_24_120000_move_vegetation_under_atlas_in_site_navigation.php'))->up();
}

test('the vegetation observatory renders under the atlas without any stored data', function () {
    $this->get('/atlas/vegetation')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Atlas/Vegetation'));
});

test('its structured data carries the CC BY 4.0 licence of the FAO land cover dataset', function () {
    $meta = SeoMeta::resolve(Request::create('/atlas/vegetation', 'GET'));
    $page = collect(json_decode($meta['json_ld'], true)['@graph'])->first(fn (array $node) => isset($node['mainEntity']));

    expect($page['mainEntity']['@type'])->toBe('Dataset')
        ->and($page['mainEntity']['license'])->toBe('https://creativecommons.org/licenses/by/4.0/');
});

test('its breadcrumb goes through the atlas', function () {
    $meta = SeoMeta::resolve(Request::create('/atlas/vegetation', 'GET'));
    $crumbs = collect(json_decode($meta['json_ld'], true)['@graph'])->firstWhere('@type', 'BreadcrumbList');

    expect(collect($crumbs['itemListElement'])->pluck('item')->filter()->contains(fn (string $url) => str_ends_with($url, '/atlas')))->toBeTrue();
});

test('the legacy ghars vegetation route 301-redirects to atlas vegetation', function () {
    $this->get('/ghars/vegetation')
        ->assertStatus(301)
        ->assertRedirect('/atlas/vegetation');
});

test('vegetation cover is an atlas sub-entry in default navigation and not under ghars', function () {
    $items = collect($this->getJson('/api/v1/navigation')->assertOk()->json('data.items'));
    $atlasSubs = array_column($items->firstWhere('id', 'atlas')['subCategories'] ?? [], 'href');
    $gharsSubs = array_column($items->firstWhere('id', 'ghars')['subCategories'] ?? [], 'href');

    expect($atlasSubs)->toContain('/atlas/vegetation')
        ->and($gharsSubs)->not->toContain('/ghars/vegetation');
});

test('a saved menu moves vegetation from ghars to atlas idempotently without losing custom items', function () {
    SiteSetting::create([
        'key' => SiteSetting::SITE_NAVIGATION_KEY,
        'value' => [
            'items' => [
                [
                    'id' => 'atlas',
                    'title' => 'أطلسنا',
                    'href' => '/atlas',
                    'subCategories' => [
                        ['id' => 'atlas_telecom', 'title' => 'خريطة الاتصالات', 'href' => '/atlas/telecom'],
                    ],
                ],
                [
                    'id' => 'ghars',
                    'title' => 'غرس',
                    'href' => '/ghars',
                    'subCategories' => [
                        ['id' => 'ghars_advisor', 'title' => 'محرك الزراعة المنزلية', 'href' => '/ghars/advisor'],
                        ['id' => 'ghars_vegetation', 'title' => 'الغطاء النباتي في سوريا', 'href' => '/ghars/vegetation'],
                    ],
                ],
                ['id' => 'mine', 'title' => 'رابط خاص', 'href' => '/mine'],
            ],
        ],
    ]);

    runVegetationNavigationMigration();
    runVegetationNavigationMigration();

    $items = collect(SiteSetting::getNavigation()['items']);
    $atlas = $items->firstWhere('id', 'atlas');
    $ghars = $items->firstWhere('id', 'ghars');

    expect($items->pluck('id'))->toContain('mine')
        ->and($atlas['title'])->toBe('أطلسنا')
        ->and(array_column($atlas['subCategories'], 'href'))->toBe(['/atlas/telecom', '/atlas/vegetation'])
        ->and(array_column($ghars['subCategories'], 'href'))->toBe(['/ghars/advisor']);

    (require database_path('migrations/2026_12_24_120000_move_vegetation_under_atlas_in_site_navigation.php'))->down();

    $rolledBack = collect(SiteSetting::getNavigation()['items']);
    expect(array_column($rolledBack->firstWhere('id', 'atlas')['subCategories'], 'href'))->toBe(['/atlas/telecom'])
        ->and(array_column($rolledBack->firstWhere('id', 'ghars')['subCategories'], 'href'))->toBe(['/ghars/advisor', '/ghars/vegetation']);
});
