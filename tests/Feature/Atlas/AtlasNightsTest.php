<?php

use App\Support\Seo\Og\StaticCards;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

test('renders Atlas/Nights with the generated Black Marble manifest', function () {
    $manifest = json_decode(file_get_contents(resource_path('data/atlas-nights.json')), true, 512, JSON_THROW_ON_ERROR);

    $this->get('/atlas/nights')->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Atlas/Nights')
            ->where('nights.title_ar', 'سوريا في الليل')
            ->where('nights.series', 'vnp46a3')
            ->where('nights.source.satellite', 'Suomi NPP')
            ->where('nights.skipped_months.0.reason', 'incomplete_observation_period')
            ->where('nights.count', $manifest['count'])
            ->has('nights.months', $manifest['count'])
            ->where('nights.months.0.ym', '2012-01')
            ->where('nights.months.'.($manifest['count'] - 1).'.ym', '2026-10')
            ->where('nights.source.doi', '10.5067/VIIRS/VNP46A3.002')
            ->where('nights.grid.bytes_per_month', 278 * 189)
            ->has('nights.lut.values', 256)
        );
});

test('the nights page has its own SEO record and share card', function () {
    $meta = SeoMeta::resolve(Request::create('/atlas/nights', 'GET'));

    expect($meta['title'])->toContain('سوريا في الليل')
        ->and($meta['canonical'])->toBe('https://syrian.zone/atlas/nights')
        ->and($meta['robots'])->not->toContain('noindex')
        ->and(StaticCards::forPath('/atlas/nights'))->not->toBeNull();
});

test('a shared comparison uses the same component, source and public preview', function () {
    $shared = '/atlas/nights?month=2026-10&base=2012-10&view=swipe&split=40&gov=aleppo';

    $this->get($shared)->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Atlas/Nights')
            ->where('nights.source.doi', '10.5067/VIIRS/VNP46A3.002')
            ->where('nights.series', 'vnp46a3')
            ->where('nights.months.0.ym', '2012-01')
        );

    $canonical = SeoMeta::resolve(Request::create('/atlas/nights', 'GET'));
    $meta = SeoMeta::resolve(Request::create($shared, 'GET'));
    expect($meta['canonical'])->toBe($canonical['canonical'])
        ->and($meta['image'])->toBe($canonical['image'])
        ->and($meta['image'])->toContain('/og/atlas-nights.png');
});

test('serves the optional detail catalog and all five verified pilot assets', function () {
    $dates = ['2012-10', '2016-01', '2025-06', '2026-01', '2026-10'];
    $response = $this->get('/atlas/nights')->assertOk();
    $page = $response->viewData('page');
    $detail = $page['props']['detail'];

    expect($detail['overview_sha256'])->toBe($page['props']['nights']['grid']['packed_sha256'])
        ->and(array_column($detail['months'], 'ym'))->toContain(...$dates);

    $grid = $detail['grid'];
    $cells = $grid['rows'] * $grid['cols'];
    foreach ($detail['months'] as $month) {
        expect($month['asset'])->toBe("/assets/atlas/nights/detail/{$month['ym']}-{$month['sha256']}.bin");
        $packed = file_get_contents(public_path(ltrim($month['asset'], '/')));
        expect(strlen($packed))->toBe($month['bytes'])->toBeLessThanOrEqual(600 * 1024)
            ->and(hash('sha256', $packed))->toBe($month['sha256'])
            ->and(strlen(zlib_decode($packed)))->toBe($cells + intdiv($cells + 7, 8));
    }
});

test('a series outside the released catalog falls back to the historical archive', function () {
    $this->get('/atlas/nights?series=unreleased&month=2026-10')->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('Atlas/Nights')
            ->where('nights.series', 'vnp46a3')
            ->where('unavailableSeries', true)
        );
});

test('the frozen archive keeps its digest-addressed grid and legacy grid readable', function () {
    $manifest = json_decode(file_get_contents(resource_path('data/atlas-nights.json')), true, 512, JSON_THROW_ON_ERROR);
    $grid = $manifest['grid'];
    $report = $manifest['report'];

    expect(hash_file('sha256', public_path(ltrim($grid['packed_asset'], '/'))))->toBe($grid['sha256'])
        ->and(hash_file('sha256', public_path('assets/atlas/nights/grid.bin')))->toBe($grid['sha256'])
        ->and(hash_file('sha256', public_path(ltrim($report['asset'], '/'))))->toBe($report['sha256']);
});
