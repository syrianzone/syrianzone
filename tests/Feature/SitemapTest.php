<?php

use App\Models\Poll;
use App\Support\Seo\Pages;

/**
 * Pull every <loc> out of a sitemap document as a plain array of strings.
 */
function sitemapLocs(string $body): array
{
    $xml = simplexml_load_string($body);

    $locs = [];
    foreach ($xml->url as $url) {
        $locs[] = (string) $url->loc;
    }

    return $locs;
}

test('sitemap is served as xml', function () {
    $this->get('/sitemap.xml')
        ->assertOk()
        ->assertHeader('Content-Type', 'application/xml; charset=UTF-8');
});

test('sitemap sets no cookie, so a shared cache may keep it', function () {
    $response = $this->get('/sitemap.xml')->assertOk();

    expect($response->headers->getCookies())->toBe([])
        ->and($response->headers->get('Cache-Control'))->toContain('public');
});

test('sitemap is well-formed with a urlset root', function () {
    $xml = simplexml_load_string($this->get('/sitemap.xml')->getContent());

    expect($xml)->not->toBeFalse()
        ->and($xml->getName())->toBe('urlset')
        ->and(count($xml->url))->toBeGreaterThan(20);
});

test('sitemap lists the public pages including games and compass stats', function () {
    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    foreach ([
        '/',
        '/tierlist',
        '/mishwar',
        '/transit',
        '/syofficial',
        '/compass/stats',
        '/games',
        '/games/2048',
        '/games/solitaire',
        '/games/tarneeb',
        '/games/trix',
        '/about',
    ] as $path) {
        expect($locs)->toContain('https://syrian.zone'.$path);
    }
});

test('sitemap lists every page in the SEO table', function () {
    // The sitemap has no page list of its own: resources/data/seo.json is the
    // one table, so a page with a record there is listed. If this fails, a page
    // was added with `"sitemap": false` or the two lists have diverged again.
    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    foreach (array_column(Pages::sitemapPages(), 0) as $path) {
        expect($locs)->toContain('https://syrian.zone'.$path);
    }
    expect($locs)->not->toContain('https://syrian.zone/party');
});

test('sitemap uses the canonical host configuration every other SEO surface reads', function () {
    config(['seo.base_url' => 'https://staging.example.test']);

    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    expect($locs)->not->toBeEmpty();

    foreach ($locs as $loc) {
        expect($loc)->toStartWith('https://staging.example.test/');
    }
});

test('every url uses the canonical host', function () {
    foreach (sitemapLocs($this->get('/sitemap.xml')->getContent()) as $loc) {
        expect($loc)->toStartWith('https://syrian.zone/');
    }
});

test('sitemap contains no duplicate urls', function () {
    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    expect($locs)->toHaveCount(count(array_unique($locs)));
});

test('sitemap omits gated, ephemeral and redirect urls', function () {
    $body = $this->get('/sitemap.xml')->getContent();
    $paths = array_map(fn (string $loc) => (string) parse_url($loc, PHP_URL_PATH), sitemapLocs($body));

    // /places, /party and /transit/city/{id}/map are 301 shims; the rest are gated or ephemeral.
    foreach (['/admin', '/transit/admin', '/dashboard', '/auth/', '/guesswho/room', '/healthcheck', '/dev/', '/compass/s/'] as $prefix) {
        foreach ($paths as $path) {
            expect($path === rtrim($prefix, '/') || str_starts_with($path, rtrim($prefix, '/').'/'))->toBeFalse(
                "Sitemap leaked gated/ephemeral path {$path} (matched {$prefix}).",
            );
        }
    }

    expect(sitemapLocs($body))->not->toContain('https://syrian.zone/places')
        ->and(sitemapLocs($body))->not->toContain('https://syrian.zone/party');
});

test('sitemap leaves out pages nothing on the site links to yet', function () {
    // Guess Who is "coming soon" and unlinked from the UI (docs/modules/games.md),
    // so it should not be advertised to crawlers until a page links to it again.
    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    expect($locs)->not->toContain('https://syrian.zone/guesswho')
        ->and($locs)->not->toContain('https://syrian.zone/party');
});

test('sitemap includes active polls and skips inactive ones', function () {
    Poll::factory()->create(['slug' => 'live-poll', 'is_active' => true]);
    Poll::factory()->create(['slug' => 'retired-poll', 'is_active' => false]);

    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    expect($locs)->toContain('https://syrian.zone/polls/live-poll')
        ->and($locs)->toContain('https://syrian.zone/polls/live-poll/leaderboard')
        ->and($locs)->not->toContain('https://syrian.zone/polls/retired-poll');
});

test('the tier list poll is not listed twice', function () {
    // /tierlist and /polls/best-ministers render the same poll from the same
    // records, so only the /tierlist pair belongs in the sitemap.
    Poll::factory()->create(['slug' => 'best-ministers', 'is_active' => true]);

    $locs = sitemapLocs($this->get('/sitemap.xml')->getContent());

    expect($locs)->toContain('https://syrian.zone/tierlist')
        ->and($locs)->toContain('https://syrian.zone/tierlist/leaderboard')
        ->and($locs)->not->toContain('https://syrian.zone/polls/best-ministers')
        ->and($locs)->not->toContain('https://syrian.zone/polls/best-ministers/leaderboard');
});
