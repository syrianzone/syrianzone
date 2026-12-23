<?php

use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;
use Inertia\Testing\AssertableInertia as Assert;

test('the telecom map renders under the atlas without any stored data', function () {
    $this->get('/atlas/telecom')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Atlas/Telecom'));
});

test('its structured data carries the licence of the speed tests it is derived from', function () {
    $meta = SeoMeta::resolve(Request::create('/atlas/telecom', 'GET'));
    $page = collect(json_decode($meta['json_ld'], true)['@graph'])->first(fn (array $node) => isset($node['mainEntity']));

    expect($page['mainEntity']['@type'])->toBe('Dataset')
        ->and($page['mainEntity']['license'])->toBe('https://creativecommons.org/licenses/by-nc-sa/4.0/');
});

test('its breadcrumb goes through the atlas', function () {
    $meta = SeoMeta::resolve(Request::create('/atlas/telecom', 'GET'));
    $crumbs = collect(json_decode($meta['json_ld'], true)['@graph'])->firstWhere('@type', 'BreadcrumbList');

    expect(collect($crumbs['itemListElement'])->pluck('item')->filter()->contains(fn (string $url) => str_ends_with($url, '/atlas')))->toBeTrue();
});

test('the old telecom map address redirects for good', function () {
    $this->get('/telecom-map')->assertStatus(301)->assertRedirect('/atlas/telecom');
    $this->get('/telecom-map?gov=sweida')->assertStatus(301)->assertRedirect('/atlas/telecom?u=gov:sweida');
    $this->get('/telecom-map?gov=nowhere')->assertRedirect('/atlas/telecom');
    $this->get('/telecom-map?gov[]=sweida')->assertRedirect('/atlas/telecom');
});
