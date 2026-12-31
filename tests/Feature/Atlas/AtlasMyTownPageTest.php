<?php

use App\Support\Seo\Preview\Previews;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia as Assert;

test('the town page renders under the atlas without any stored data', function () {
    $this->get('/atlas/my-town')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Atlas/MyTown'));
    $this->get('/atlas/my-town?t=C3985')->assertOk();
});

test('its breadcrumb goes through the atlas', function () {
    $meta = SeoMeta::resolve(Request::create('/atlas/my-town', 'GET'));
    $crumbs = collect(json_decode($meta['json_ld'], true)['@graph'])->firstWhere('@type', 'BreadcrumbList');

    expect(collect($crumbs['itemListElement'])->pluck('item')->filter()->contains(fn (string $url) => str_ends_with($url, '/atlas')))->toBeTrue();
});

test('a shared town previews as itself', function () {
    $preview = fn (string $query) => SeoMeta::resolve(Request::create("/atlas/my-town{$query}", 'GET'));
    $town = $preview('?t=C3985');

    expect($town['og_title'])->toStartWith('معرة النعمان اليوم')
        ->and($town['description'])->toContain('عاد إليها 44,061 شخصاً منذ كانون الأول 2024')
        ->and($town['description'])->toContain('عاد الضوء في أيار 2025 بعد 12 سنة من العتمة')
        ->and($town['url'])->toEndWith('/atlas/my-town?t=C3985')
        ->and($town['canonical'])->toEndWith('/atlas/my-town')
        ->and($town['image'])->toContain('/og/r/town/C3985.png?v=');

    // Not a town, not a code, not a string: the page's own card.
    foreach (['', '?t=C0000', '?t=../x', '?t[]=C3985'] as $query) {
        expect($preview($query)['image'])->toContain('/og/atlas-my-town.png');
    }
});

test('a town\'s card says what the page says', function () {
    $source = Previews::cardSource('town');
    $relit = $source->card('C3985')->model;
    $aleppo = $source->card('C1007')->model;

    expect($relit['subtitle'])->toBe('عاد الضوء في أيار 2025 بعد 12 سنة من العتمة')
        ->and($relit['art'])->toBe(['type' => 'map', 'highlight' => 'idlib', 'point' => [35.6478, 36.6766]])
        ->and($aleppo['subtitle'])->toBe('عاد إليها 273,346 شخصاً منذ كانون الأول 2024')
        ->and($source->card('C2420')->model['subtitle'])->toContain('بعد سنتين من العتمة')
        ->and($source->card('C0000'))->toBeNull();
});

test('the menu offers it under the atlas', function () {
    $items = collect($this->getJson('/api/v1/navigation')->assertOk()->json('data.items'));

    expect(array_column($items->firstWhere('id', 'atlas')['subCategories'], 'href'))->toContain('/atlas/my-town');
});
