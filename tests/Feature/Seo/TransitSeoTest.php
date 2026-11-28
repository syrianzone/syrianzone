<?php

use App\Support\Seo\Preview\Previews;

test('transit city preview uses upgraded Arabic title without em-dash and enriched description with route count', function () {
    seedCity('homs', ['name_ar' => 'حمص', 'name_en' => 'Homs']);
    transitRoute('homs-1', 'homs', ['name_ar' => 'خط الوعر', 'status' => 'published']);
    transitRoute('homs-2', 'homs', ['name_ar' => 'خط الزهراء', 'status' => 'published']);
    transitRoute('homs-3', 'homs', ['name_ar' => 'خط عكرمة', 'status' => 'published']);
    transitRoute('homs-draft', 'homs', ['name_ar' => 'خط مسودة', 'status' => 'draft']);

    $meta = seoMetaFor('/transit/city/homs');
    $card = Previews::cardSource('city')->card('homs');

    expect($meta['title'])->toBe('مواصلات حمص وخطوط السرافيس والباصات | ترانزيت سوريا')
        ->and($meta['og_title'])->toBe('مواصلات حمص وخطوط السرافيس والباصات')
        ->and($meta['title'])->not->toContain('—')
        ->and(mb_strlen($meta['title']))->toBeGreaterThanOrEqual(45)->toBeLessThanOrEqual(68)
        ->and($meta['description'])->toContain('حمص')
        ->and($meta['description'])->toContain('3 خطوط')
        ->and($meta['description'])->toContain('خطوط السرافيس والباصات والمواقف على الخريطة')
        ->and($meta['description'])->not->toContain('—')
        ->and($meta['canonical'])->toBe('https://syrian.zone/transit/city/homs')
        ->and($meta['image'])->toBe('https://syrian.zone/og/r/city/homs.png?v='.$card->version());
});

test('transit city preview emits CollectionPage with ItemList JSON-LD listing only published routes', function () {
    seedCity('aleppo', ['name_ar' => 'حلب', 'name_en' => 'Aleppo']);
    transitRoute('aleppo-b', 'aleppo', ['name_ar' => 'خط الحمدانية', 'status' => 'published']);
    transitRoute('aleppo-a', 'aleppo', ['name_ar' => 'خط الجامعة', 'status' => 'published']);
    transitRoute('aleppo-draft', 'aleppo', ['name_ar' => 'خط غير منشور', 'status' => 'draft']);

    $meta = seoMetaFor('/transit/city/aleppo');
    $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);

    $page = $graph->firstWhere('@type', 'CollectionPage');
    $breadcrumbs = $graph->firstWhere('@type', 'BreadcrumbList');

    expect($page)->not->toBeNull()
        ->and($page['mainEntity'])->toBeArray()
        ->and($page['mainEntity']['@type'])->toBe('ItemList')
        ->and($page['mainEntity']['@id'])->toBe('https://syrian.zone/transit/city/aleppo#itemlist')
        ->and($page['mainEntity']['name'])->toBe('خطوط المواصلات في حلب')
        ->and($page['mainEntity']['numberOfItems'])->toBe(2)
        ->and($page['mainEntity']['itemListElement'])->toBe([
            [
                '@type' => 'ListItem',
                'position' => 1,
                'name' => 'خط الجامعة',
                'url' => 'https://syrian.zone/transit/city/aleppo?route=aleppo-a',
            ],
            [
                '@type' => 'ListItem',
                'position' => 2,
                'name' => 'خط الحمدانية',
                'url' => 'https://syrian.zone/transit/city/aleppo?route=aleppo-b',
            ],
        ])
        ->and($breadcrumbs['itemListElement'][1])->toBe([
            '@type' => 'ListItem',
            'position' => 2,
            'name' => 'ترانزيت سوريا',
            'item' => 'https://syrian.zone/transit',
        ])
        ->and($breadcrumbs['itemListElement'][2])->toBe([
            '@type' => 'ListItem',
            'position' => 3,
            'name' => 'مواصلات حلب',
            'item' => 'https://syrian.zone/transit/city/aleppo',
        ]);
});

test('transit city with no published routes omits ItemList and uses fallback description', function () {
    seedCity('idlib', ['name_ar' => 'إدلب', 'name_en' => 'Idlib']);
    transitRoute('idlib-draft', 'idlib', ['name_ar' => 'خط تجريبي', 'status' => 'draft']);

    $meta = seoMetaFor('/transit/city/idlib');
    $graph = collect(json_decode($meta['json_ld'], true, flags: JSON_THROW_ON_ERROR)['@graph']);
    $page = $graph->firstWhere('@type', 'CollectionPage');

    expect($meta['title'])->toBe('مواصلات إدلب وخطوط السرافيس والباصات | ترانزيت سوريا')
        ->and($meta['description'])->toContain('مواصلات إدلب')
        ->and($meta['description'])->toContain('خطوط السرافيس والباصات والمواقف على الخريطة')
        ->and($meta['description'])->not->toContain('0')
        ->and($page)->not->toBeNull()
        ->and($page)->not->toHaveKey('mainEntity');
});

test('transit city preview returns site defaults for unknown city id', function () {
    expect(seoMetaFor('/transit/city/unknown-city')['title'])->toBe(config('seo.default_title'))
        ->and(Previews::cardSource('city')->card('unknown-city'))->toBeNull();
});
