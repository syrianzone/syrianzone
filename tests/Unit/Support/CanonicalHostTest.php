<?php

use App\Support\CanonicalHost;

test('normalizeHttpUrl accepts valid http and https URLs and trims whitespace', function () {
    expect(CanonicalHost::normalizeHttpUrl('https://www.gaca.gov.sy/ar'))->toBe('https://www.gaca.gov.sy/ar')
        ->and(CanonicalHost::normalizeHttpUrl('  http://example.sy/path?a=1&b=2  '))->toBe('http://example.sy/path?a=1&b=2')
        ->and(CanonicalHost::normalizeHttpUrl('HTTPS://MOHE.GOV.SY/ar'))->toBe('https://MOHE.GOV.SY/ar');
});

test('normalizeHttpUrl rejects non-http schemes, blank values, and malformed URLs', function () {
    expect(CanonicalHost::normalizeHttpUrl(null))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl(''))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('   '))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('ftp://files.gov.sy/pub'))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('javascript:alert(1)'))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('gaca.gov.sy'))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('http://'))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('https://exa mple.sy'))->toBeNull()
        ->and(CanonicalHost::normalizeHttpUrl('not a url'))->toBeNull();
});

test('extract normalizes full URLs and bare hosts to canonical host', function () {
    expect(CanonicalHost::extract('https://www.gaca.gov.sy/ar'))->toBe('gaca.gov.sy')
        ->and(CanonicalHost::extract('https://WWW.GACA.GOV.SY:8443/ar?x=1#top'))->toBe('gaca.gov.sy')
        ->and(CanonicalHost::extract('http://mofaex.gov.sy.'))->toBe('mofaex.gov.sy')
        ->and(CanonicalHost::extract('www.gaca.gov.sy'))->toBe('gaca.gov.sy')
        ->and(CanonicalHost::extract('WWW.DSE.SY:8080/index.php'))->toBe('dse.sy')
        ->and(CanonicalHost::extract('gaca.gov.sy.'))->toBe('gaca.gov.sy')
        ->and(CanonicalHost::extract('  moct.gov.sy  '))->toBe('moct.gov.sy');
});

test('extract canonicalizes internationalized domains to identical lowercased ASCII punycode keys', function () {
    if (! function_exists('idn_to_ascii')) {
        $this->markTestSkipped('ext-intl idn_to_ascii is not installed.');
    }

    $punycode = CanonicalHost::extract('https://xn--mgbh0fb.sy/ar');
    $upperPunycode = CanonicalHost::extract('https://WWW.XN--MGBH0FB.SY/path');
    $unicodeBare = CanonicalHost::extract('مثال.sy');
    $unicodeUrl = CanonicalHost::extract('https://www.مثال.sy/services');

    expect($punycode)->toBe('xn--mgbh0fb.sy')
        ->and($upperPunycode)->toBe('xn--mgbh0fb.sy')
        ->and($unicodeBare)->toBe('xn--mgbh0fb.sy')
        ->and($unicodeUrl)->toBe('xn--mgbh0fb.sy');
});

test('extract returns empty string for invalid or empty input', function () {
    expect(CanonicalHost::extract(null))->toBe('')
        ->and(CanonicalHost::extract(''))->toBe('')
        ->and(CanonicalHost::extract('   '))->toBe('')
        ->and(CanonicalHost::extract('javascript:alert(1)'))->toBe('')
        ->and(CanonicalHost::extract('mailto:info@gov.sy'))->toBe('')
        ->and(CanonicalHost::extract('ftp://files.gov.sy'))->toBe('')
        ->and(CanonicalHost::extract('/relative/path'))->toBe('')
        ->and(CanonicalHost::extract('http://'))->toBe('')
        ->and(CanonicalHost::extract('not a valid host'))->toBe('')
        ->and(CanonicalHost::extract('not-a-host'))->toBe('')
        ->and(CanonicalHost::extract('www.'))->toBe('');
});

test('isGovSyHost identifies official gov.sy domains without false positives', function () {
    expect(CanonicalHost::isGovSyHost('gaca.gov.sy'))->toBeTrue()
        ->and(CanonicalHost::isGovSyHost('gov.sy'))->toBeTrue()
        ->and(CanonicalHost::isGovSyHost('MOHE.GOV.SY.'))->toBeTrue()
        ->and(CanonicalHost::isGovSyHost('fakegov.sy'))->toBeFalse()
        ->and(CanonicalHost::isGovSyHost('dse.sy'))->toBeFalse()
        ->and(CanonicalHost::isGovSyHost(''))->toBeFalse();
});

test('deterministicProjectedId returns stable positive integers in expected range and separates sources', function () {
    $samples = [
        ['official_entity', 'min-foreign-affairs'],
        ['official_entity', 'gov-damascus'],
        ['gov_app', 'min-foreign-affairs'],
        ['gov_app', 'sham-cash'],
        ['syrian_site', '1'],
    ];

    foreach ($samples as [$source, $sourceId]) {
        $first = CanonicalHost::deterministicProjectedId($source, $sourceId);
        $second = CanonicalHost::deterministicProjectedId($source, $sourceId);

        expect($first)->toBeInt()
            ->toBe($second)
            ->toBeGreaterThanOrEqual(1_000_000_000)
            ->toBeLessThanOrEqual(1_999_999_999);
    }

    expect(CanonicalHost::deterministicProjectedId('official_entity', 'shared-id'))
        ->not->toBe(CanonicalHost::deterministicProjectedId('gov_app', 'shared-id'));
});
