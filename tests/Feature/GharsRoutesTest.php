<?php

use App\Services\Ghars\GharsData;
use App\Support\Facts;
use App\Support\Seo\Pages;
use Inertia\Testing\AssertableInertia as Assert;

test('the ghars hub is public and sends compact cards, not full care records', function () {
    $count = count(Facts::json('ghars')['plants']);

    $this->get('/ghars')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Ghars/Index')
            ->has('plants', $count)
            ->where('stats.total', $count)
            ->has('sources')
            ->has('plants.0.image.author')
            ->has('plants.0.image.license')
            ->missing('plants.0.careTipsAr')
            ->missing('plants.0.sources'));
});

test('the home-planting advisor receives the scoring payload for every plant', function () {
    $count = count(Facts::json('ghars')['plants']);

    $this->get('/ghars/advisor')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Ghars/Advisor')
            ->has('plants', $count)
            ->has('plants.0.climate')
            ->has('plants.0.care.plantingMonths')
            ->where('month', (int) now()->format('n'))
            ->has('plants.0.image.author')
            ->has('plants.0.image.license')
            ->missing('plants.0.sources'));
});

test('a plant page receives its full record and three related cards', function () {
    $this->get('/ghars/syrian-oregano')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Ghars/Show')
            ->where('plant.slug', 'syrian-oregano')
            ->has('plant.careTipsAr')
            ->has('plant.sources')
            ->has('related', 3)
            ->missing('related.0.careTipsAr'));
});

test('related plants rotate through each category so every plant is linked from another page', function () {
    $data = app(GharsData::class);
    $linked = [];
    foreach ($data->all() as $plant) {
        foreach ($data->forPlant($plant['slug'])['related'] as $other) {
            expect($other['slug'])->not->toBe($plant['slug']);
            $linked[$other['slug']] = true;
        }
    }

    expect(array_keys($linked))->toEqualCanonicalizing(array_column($data->all(), 'slug'));
});

test('a governorate page lists plants suited to that governorate', function () {
    $listed = app(GharsData::class)->forGovernorate('damascus');

    expect($listed)->not->toBeEmpty();
    expect(array_column($listed, 'url'))->each->toStartWith('/ghars/');
});

test('an unknown plant slug returns 404', function () {
    $this->get('/ghars/not-a-plant')->assertNotFound();
});

test('a plant page carries its own Arabic title, description, canonical and share card', function () {
    $html = $this->get('/ghars/damask-rose')->assertOk()->getContent();

    expect($html)
        ->toContain('>الورد الجوري الدمشقي في سوريا | غرس</title>')
        ->toContain('<link rel="canonical" href="https://syrian.zone/ghars/damask-rose"')
        ->toContain('/og/r/ghars/damask-rose.png');
    preg_match('/<meta name="description" content="([^"]*)"/u', $html, $m);
    expect(mb_strlen(html_entity_decode($m[1])))->toBeLessThanOrEqual(160)->toBeGreaterThan(80);
});

test('the hub lists every plant as ItemList structured data and the sitemap includes ghars pages', function () {
    $html = $this->get('/ghars')->assertOk()->getContent();

    expect($html)
        ->toContain('"@type":"ItemList"')
        ->toContain('https://syrian.zone/ghars/syrian-oregano');

    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertSee('https://syrian.zone/ghars', escape: false)
        ->assertSee('https://syrian.zone/ghars/advisor', escape: false)
        ->assertSee('https://syrian.zone/ghars/campaigns', escape: false)
        ->assertSee('https://syrian.zone/ghars/vegetation', escape: false)
        ->assertSee('https://syrian.zone/ghars/damask-rose', escape: false);
});

test('the national planting campaigns page lists sourced campaigns and governorate links', function () {
    $campaigns = Facts::json('ghars-campaigns')['campaigns'];

    $this->get('/ghars/campaigns')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Ghars/Campaigns')
            ->has('campaigns', count($campaigns))
            ->where('stats.total', count($campaigns)));
});

test('the Syria vegetation cover page renders FAO land cover, current condition, and historical data', function () {
    $this->get('/ghars/vegetation')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Ghars/Vegetation')
            ->has('vegetation.landCover.classes', 11)
            ->has('svgMap.shapes', 14)
            ->where('vegetation.historical.treeCoverLoss.totalKm2', 430));
});

test('ghars child pages expose the ghars parent breadcrumb in SEO metadata', function () {
    foreach (['/ghars/advisor', '/ghars/campaigns', '/ghars/vegetation'] as $path) {
        expect(Pages::parent($path))->toBe(['/ghars', 'غرس']);
    }
});
