<?php

use App\Support\Facts;
use App\Support\Seo\SeoMeta;
use Illuminate\Http\Request;

/**
 * Extract and decode the JSON-LD `@graph` from an HTML page response.
 *
 * @return list<array<string, mixed>>
 */
function syidJsonLdGraph(string $html): array
{
    preg_match('#<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>#s', $html, $matches);
    expect($matches)->toHaveCount(2, 'Expected a JSON-LD <script> block in the page head.');

    $decoded = json_decode($matches[1], true, flags: JSON_THROW_ON_ERROR);
    expect($decoded)->toHaveKey('@graph');

    return $decoded['@graph'];
}

test('syid hub, logo, and flag pages return 200 with expected Inertia components and titles', function () {
    $this->get('/syid')
        ->assertOk()
        ->assertSee('<title data-inertia>الهوية البصرية السورية: الألوان والخطوط والشعار والعلم | Syrian Zone</title>', false)
        ->assertInertia(fn ($page) => $page
            ->component('SyId/Index')
            ->has('syid.palettes')
            ->has('syid.logo')
            ->has('syid.flag')
            ->has('syid.meayar.platforms', 4)
            ->has('syid.meayar.volunteers', 7)
            ->has('syid.faq', 3));

    $this->get('/syid/logo')
        ->assertOk()
        ->assertSee('<title data-inertia>شعار سوريا الجديد: تحميل SVG وPNG وPDF بدقة 4K | Syrian Zone</title>', false)
        ->assertInertia(fn ($page) => $page
            ->component('SyId/Logo')
            ->has('syid.logo.variants', 3)
            ->has('syid.logo.faq', 3));

    $this->get('/syid/flag')
        ->assertOk()
        ->assertSee('<title data-inertia>صور وخلفيات علم سوريا الجديد 4K — تحميل PNG وSVG والألوان | Syrian Zone</title>', false)
        ->assertInertia(fn ($page) => $page
            ->component('SyId/Flag')
            ->has('syid.flag.downloads', 5));
});

test('/syid emits emblem and flag ImageObject plus FAQPage JSON-LD while preserving fixed page metadata', function () {
    $base = rtrim((string) config('seo.base_url'), '/');
    $fixed = SeoMeta::fixedPage('/syid');
    $meta = SeoMeta::resolve(Request::create('/syid', 'GET'));

    expect($fixed)->not->toBeNull()
        ->and($meta['canonical'])->toBe($base.'/syid')
        ->and($meta['title'])->toBe($fixed->title)
        ->and($meta['description'])->toBe($fixed->description)
        ->and($meta['image'])->toBe($base.$fixed->image);

    $html = $this->get('/syid')->assertOk()->getContent();
    $graph = syidJsonLdGraph($html);

    $webpage = collect($graph)->firstWhere('@id', $base.'/syid#webpage');
    expect($webpage)->not->toBeNull()
        ->and($webpage['@type'])->toBe('CollectionPage');

    $images = collect($graph)->where('@type', 'ImageObject')->keyBy('@id');
    expect($images)->toHaveCount(2);

    $emblem = $images->get($base.'/syid#emblem');
    expect($emblem)->not->toBeNull()
        ->and($emblem['contentUrl'])->toEndWith('/syid-assets/downloads/syrian-arab-republic-eagle-emblem-4k.png')
        ->and($emblem['width'])->toBe(3840)
        ->and($emblem['height'])->toBe(3840)
        ->and($emblem['name'])->not->toBeEmpty()
        ->and($emblem['caption'])->not->toBeEmpty();

    $flag = $images->get($base.'/syid#flag');
    expect($flag)->not->toBeNull()
        ->and($flag['contentUrl'])->toEndWith('/syid-assets/downloads/syrian-flag-3840.png')
        ->and($flag['width'])->toBe(3840)
        ->and($flag['height'])->toBe(2560)
        ->and($flag['name'])->not->toBeEmpty()
        ->and($flag['caption'])->not->toBeEmpty();

    $faq = collect($graph)->firstWhere('@type', 'FAQPage');
    expect($faq)->not->toBeNull()
        ->and($faq['@id'])->toBe($base.'/syid#faq')
        ->and($faq['mainEntity'])->toHaveCount(3);

    $faqAnswers = collect($faq['mainEntity'])->pluck('acceptedAnswer.text')->implode(' ');
    expect($faqAnswers)
        ->toContain('/govapps/civic')
        ->toContain('/promises/40')
        ->toContain('4K')
        ->toContain('SVG')
        ->toContain('قمرة')
        ->toContain('حيّاكم الله');
});

test('syid hub UI routes civil-ID seekers to /govapps/civic and uses descriptive non-prefixed image alt text', function () {
    $clientSource = file_get_contents(resource_path('js/Pages/SyId/SyidClient.tsx'));
    expect($clientSource)
        ->toContain('href="/govapps/civic"')
        ->toContain('تطبيق الشؤون المدنية الرسمي لحجز المواعيد والوثائق')
        ->toContain('href="/promises/40"')
        ->toContain('خط قمرة الرسمي المعتمد في الهوية البصرية السورية');

    $facts = Facts::syid();
    $altTexts = array_merge(
        [$facts['logo']['hero_image']['alt_ar'], $facts['flag']['hero_image']['alt_ar'], $facts['flag']['guide']['alt_ar']],
        array_column($facts['logo']['variants'], 'alt_ar'),
        array_column($facts['flag']['wallpapers'], 'alt_ar'),
    );

    foreach ($altTexts as $alt) {
        expect($alt)->not->toBeEmpty()
            ->and(preg_match('/^صورة\s/u', $alt))->toBe(0, "Alt text should not start with 'صورة': {$alt}")
            ->and($alt)->not->toContain('—');
    }
});

test('/syid/logo emits valid ImageObject and BreadcrumbList JSON-LD without invented license', function () {
    $html = $this->get('/syid/logo')->assertOk()->getContent();
    $graph = syidJsonLdGraph($html);

    $image = collect($graph)->firstWhere('@type', 'ImageObject');
    expect($image)->not->toBeNull()
        ->and($image['contentUrl'])->toEndWith('/syid-assets/downloads/syrian-arab-republic-eagle-emblem-4k.png')
        ->and($image['name'])->not->toBeEmpty()
        ->and($image['caption'])->not->toBeEmpty()
        ->and($image['creditText'])->not->toBeEmpty()
        ->and($image['width'])->toBe(3840)
        ->and($image['height'])->toBe(3840)
        ->and($image)->not->toHaveKey('license')
        ->and($image)->not->toHaveKey('copyrightNotice');

    $faq = collect($graph)->firstWhere('@type', 'FAQPage');
    expect($faq)->not->toBeNull()
        ->and($faq['mainEntity'])->toHaveCount(3);

    $breadcrumb = collect($graph)->firstWhere('@type', 'BreadcrumbList');
    expect($breadcrumb)->not->toBeNull()
        ->and(array_column($breadcrumb['itemListElement'], 'name'))
        ->toBe(['الرئيسية', 'الهوية البصرية السورية', 'الشعار']);
});

test('/syid/flag emits valid ImageObject, FAQPage, and BreadcrumbList JSON-LD', function () {
    $html = $this->get('/syid/flag')->assertOk()->getContent();
    $graph = syidJsonLdGraph($html);

    $image = collect($graph)->firstWhere('@type', 'ImageObject');
    expect($image)->not->toBeNull()
        ->and($image['contentUrl'])->toEndWith('/syid-assets/downloads/syrian-flag-3840.png')
        ->and($image['width'])->toBe(3840)
        ->and($image['height'])->toBe(2560)
        ->and($image['name'])->not->toBeEmpty()
        ->and($image['caption'])->not->toBeEmpty()
        ->and($image['creditText'])->not->toBeEmpty();

    $faq = collect($graph)->firstWhere('@type', 'FAQPage');
    expect($faq)->not->toBeNull()
        ->and($faq['mainEntity'])->not->toBeEmpty()
        ->and($faq['mainEntity'][0]['@type'])->toBe('Question')
        ->and($faq['mainEntity'][0]['acceptedAnswer']['@type'])->toBe('Answer');

    $breadcrumb = collect($graph)->firstWhere('@type', 'BreadcrumbList');
    expect($breadcrumb)->not->toBeNull()
        ->and(array_column($breadcrumb['itemListElement'], 'name'))
        ->toBe(['الرئيسية', 'الهوية البصرية السورية', 'العلم السوري']);
});

test('every syid download and preview asset in Facts::syid() exists on disk with matching byte size', function () {
    $facts = Facts::syid();
    $filesToCheck = [];

    $filesToCheck[] = ['path' => $facts['logo']['hero_image']['path']];
    $filesToCheck[] = ['path' => $facts['logo']['hero_image']['full_path'], 'max_bytes' => 2_000_000];
    foreach ($facts['logo']['variants'] as $variant) {
        $filesToCheck[] = ['path' => $variant['preview_path']];
        foreach ($variant['downloads'] as $dl) {
            $filesToCheck[] = ['path' => $dl['path'], 'size_bytes' => $dl['size_bytes'], 'max_bytes' => 2_000_000];
        }
    }

    $filesToCheck[] = ['path' => $facts['flag']['hero_image']['path']];
    $filesToCheck[] = ['path' => $facts['flag']['hero_image']['full_path'], 'max_bytes' => 2_000_000];
    foreach ($facts['flag']['downloads'] as $dl) {
        $filesToCheck[] = ['path' => $dl['path'], 'size_bytes' => $dl['size_bytes'], 'max_bytes' => 2_000_000];
    }
    foreach ($facts['flag']['proportion_downloads'] as $dl) {
        $filesToCheck[] = ['path' => $dl['path'], 'size_bytes' => $dl['size_bytes']];
    }
    foreach ($facts['flag']['wallpapers'] as $wp) {
        $filesToCheck[] = ['path' => $wp['preview_path']];
        foreach ($wp['downloads'] as $dl) {
            $filesToCheck[] = ['path' => $dl['path'], 'size_bytes' => $dl['size_bytes']];
        }
    }
    $filesToCheck[] = ['path' => $facts['flag']['guide']['preview_path']];

    expect($filesToCheck)->not->toBeEmpty();

    foreach ($filesToCheck as $entry) {
        $diskPath = public_path(ltrim((string) $entry['path'], '/'));
        expect(is_file($diskPath), "Missing asset on disk: {$entry['path']}")->toBeTrue();

        $actualSize = filesize($diskPath);
        if (isset($entry['size_bytes'])) {
            expect($actualSize, "Byte size mismatch for {$entry['path']}")->toBe($entry['size_bytes']);
        }
        if (isset($entry['max_bytes'])) {
            expect($actualSize, "Asset exceeds max size: {$entry['path']}")->toBeLessThan($entry['max_bytes']);
        }
    }
});
