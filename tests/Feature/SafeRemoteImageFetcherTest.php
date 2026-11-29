<?php

use App\Support\Security\SafeRemoteImageFetcher;
use GuzzleHttp\Promise\PromiseInterface;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/*
|--------------------------------------------------------------------------
| SafeRemoteImageFetcher
|--------------------------------------------------------------------------
|
| Server-side image ingestion for GovApps icons, SyOfficial images and poll
| candidates takes admin- or agent-supplied URLs. These tests drive the
| fetcher directly (the callers mock it) so its SSRF guarantees are pinned:
| what it refuses, and that an allowed request connects only to the address
| that passed the check.
|
*/

/** A fetcher whose DNS answers are fixed by the test. */
function fetcherResolving(array $ips): SafeRemoteImageFetcher
{
    return new class($ips) extends SafeRemoteImageFetcher
    {
        public function __construct(private readonly array $ips) {}

        protected function resolveHostIps(string $host): array
        {
            return $this->ips;
        }
    };
}

function tinyPng(): string
{
    $image = imagecreatetruecolor(2, 2);
    ob_start();
    imagepng($image);

    return (string) ob_get_clean();
}

beforeEach(function () {
    Http::preventStrayRequests();
});

it('refuses every non-public address', function (string $ip) {
    expect(fetcherResolving([$ip])->isSafeUrl('https://images.example.org/a.png'))->toBeFalse();
})->with([
    'loopback' => '127.0.0.1',
    'private 10/8' => '10.0.0.1',
    'private 172.16/12' => '172.16.5.4',
    'private 192.168/16' => '192.168.1.1',
    'link-local / cloud metadata' => '169.254.169.254',
    'this network' => '0.0.0.0',
    'CGNAT / Tailscale' => '100.64.0.1',
    'CGNAT upper edge' => '100.127.255.254',
    'IETF protocol assignments' => '192.0.0.8',
    'TEST-NET-1' => '192.0.2.1',
    'benchmarking' => '198.18.0.1',
    'TEST-NET-2' => '198.51.100.7',
    'TEST-NET-3' => '203.0.113.9',
    'multicast' => '224.0.0.1',
    'reserved' => '240.0.0.1',
    'broadcast' => '255.255.255.255',
    'IPv6 loopback' => '::1',
    'IPv6 unspecified' => '::',
    'IPv6 unique local' => 'fd00::1',
    'IPv6 link-local' => 'fe80::1',
    'IPv4-mapped private' => '::ffff:10.0.0.1',
    'IPv4-compatible private' => '::a00:1',
    'NAT64 well-known prefix' => '64:ff9b::a00:1',
    'NAT64 local-use prefix' => '64:ff9b:1::1',
    'IPv6 discard' => '100::1',
    'Teredo' => '2001::1',
    'IPv6 documentation' => '2001:db8::1',
    '6to4' => '2002:a00:1::1',
    'IPv6 multicast' => 'ff02::1',
]);

it('refuses a host when any of its addresses is not public', function () {
    expect(fetcherResolving(['93.184.215.14', '10.0.0.1'])->isSafeUrl('https://images.example.org/a.png'))
        ->toBeFalse();
});

it('accepts public addresses', function (string $ip) {
    expect(fetcherResolving([$ip])->isSafeUrl('https://images.example.org/a.png'))->toBeTrue();
})->with([
    'IPv4 just outside CGNAT' => '100.128.0.1',
    'IPv4 public' => '93.184.215.14',
    'IPv6 public' => '2606:4700:4700::1111',
]);

it('refuses URLs that are not plain HTTPS on 443', function (string $url) {
    expect(fetcherResolving(['93.184.215.14'])->isSafeUrl($url))->toBeFalse();
})->with([
    'http' => 'http://images.example.org/a.png',
    'other port' => 'https://images.example.org:8443/a.png',
    'credentials' => 'https://user:pass@images.example.org/a.png',
    'not a URL' => 'images.example.org/a.png',
    'empty' => '',
]);

it('refuses IP-literal URLs that point inside the network without any DNS', function (string $url) {
    expect((new SafeRemoteImageFetcher)->isSafeUrl($url))->toBeFalse();
})->with([
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.1/a.png',
    'https://127.0.0.1/a.png',
    'https://[::1]/a.png',
    'https://100.64.0.1/a.png',
]);

it('pins the request to the addresses that passed the check', function () {
    $seen = null;

    Http::fake(function (Request $request, array $options) use (&$seen): PromiseInterface {
        $seen = $options['curl'][CURLOPT_RESOLVE] ?? null;

        return Http::response(tinyPng(), 200, ['Content-Type' => 'image/png']);
    });

    $bytes = fetcherResolving(['93.184.215.14', '2606:4700:4700::1111'])
        ->fetch('https://images.example.org/a.png');

    expect($bytes)->not->toBeNull()
        ->and($seen)->toBe(['images.example.org:443:93.184.215.14,[2606:4700:4700::1111]']);

    Http::assertSent(fn (Request $request) => $request->url() === 'https://images.example.org/a.png');
});

it('fetches a public IP-literal URL without a DNS pin', function (string $url) {
    $seen = 'unset';

    Http::fake(function (Request $request, array $options) use (&$seen): PromiseInterface {
        $seen = $options['curl'][CURLOPT_RESOLVE] ?? null;

        return Http::response(tinyPng(), 200, ['Content-Type' => 'image/png']);
    });

    expect((new SafeRemoteImageFetcher)->fetch($url))->not->toBeNull()
        ->and($seen)->toBeNull();
})->with([
    'IPv4' => 'https://93.184.215.14/a.png',
    'IPv6' => 'https://[2606:4700:4700::1111]/a.png',
]);

it('sends nothing for a refused URL', function () {
    Http::fake();

    expect(fetcherResolving(['10.0.0.1'])->fetch('https://images.example.org/a.png'))->toBeNull();

    Http::assertNothingSent();
});

it('does not follow redirects', function () {
    Http::fake([
        'images.example.org/*' => Http::response('', 302, ['Location' => 'https://169.254.169.254/']),
    ]);

    expect(fetcherResolving(['93.184.215.14'])->fetch('https://images.example.org/a.png'))->toBeNull();

    Http::assertSentCount(1);
});

it('refuses a response that is not a raster image', function () {
    Http::fake(['images.example.org/*' => Http::response('<svg/>', 200, ['Content-Type' => 'image/svg+xml'])]);

    expect(fetcherResolving(['93.184.215.14'])->fetch('https://images.example.org/a.svg'))->toBeNull();
});
