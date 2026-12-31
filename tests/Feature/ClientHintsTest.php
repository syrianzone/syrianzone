<?php

use App\Http\Middleware\PublicHtmlEdgeCache;
use App\Models\User;
use App\Support\ClientHints;
use App\Support\Facts;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;

// The `client` prop is what the SSR render uses for the platform, theme, font
// and viewport guess (resources/js/Lib/clientHints.tsx). A wrong value here is
// a visible blink when React hydrates: "Ctrl K" turning into "⌘ K", the default
// theme swatch turning into the visitor's.

const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function hintsFor(array $headers = [], array $cookies = [], bool $edgeCacheable = false): array
{
    $server = [];
    foreach ($headers as $name => $value) {
        $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
    }

    if (! $edgeCacheable) {
        // Carry a session cookie so the request represents a non-cacheable
        // visitor whose personal UA and cookie hints are honored.
        $cookies[(string) config('session.cookie', 'laravel_session')] ??= 'session-id';
    }

    return ClientHints::fromRequest(Request::create('/', 'GET', [], $cookies, [], $server));
}

test('the platform follows the client hint, then the user agent', function () {
    expect(hintsFor(['User-Agent' => MAC_SAFARI])['platform'])->toBe('mac')
        ->and(hintsFor(['User-Agent' => WINDOWS_CHROME])['platform'])->toBe('other')
        // "like Mac OS X" is an iPhone, whose navigator.platform is not "Mac"
        ->and(hintsFor(['User-Agent' => IPHONE_SAFARI])['platform'])->toBe('other')
        ->and(hintsFor(['User-Agent' => WINDOWS_CHROME, 'Sec-CH-UA-Platform' => '"macOS"'])['platform'])->toBe('mac')
        ->and(hintsFor(['User-Agent' => MAC_SAFARI, 'Sec-CH-UA-Platform' => '"Windows"'])['platform'])->toBe('other');
});

test('a phone is the narrow guess', function () {
    expect(hintsFor(['User-Agent' => IPHONE_SAFARI])['mobile'])->toBeTrue()
        ->and(hintsFor(['User-Agent' => MAC_SAFARI])['mobile'])->toBeFalse()
        ->and(hintsFor(['User-Agent' => WINDOWS_CHROME, 'Sec-CH-UA-Mobile' => '?1'])['mobile'])->toBeTrue()
        ->and(hintsFor(['User-Agent' => IPHONE_SAFARI, 'Sec-CH-UA-Mobile' => '?0'])['mobile'])->toBeFalse();
});

test('the theme and font come from their cookies, validated against the registry', function () {
    $facts = Facts::themes();
    $theme = $facts['theme']['cookie'];
    $font = $facts['font']['cookie'];

    expect(hintsFor(cookies: [$theme => 'basalt', $font => 'system']))
        ->toMatchArray(['theme' => 'basalt', 'font' => 'system']);

    expect(hintsFor(cookies: [$theme => 'not-a-theme', $font => 'comic-sans']))
        ->toMatchArray(['theme' => 'system', 'font' => $facts['font']['defaults']['other']]);

    // a cookie the browser could not decode either is the default, not an error
    expect(hintsFor(cookies: [$theme => '%', $font => '%']))
        ->toMatchArray(['theme' => 'system', 'font' => $facts['font']['defaults']['other']]);

    expect(hintsFor(['CF-IPCountry' => 'SY']))
        ->toMatchArray(['theme' => 'system', 'font' => $facts['font']['defaults']['syrian'], 'syrianIp' => true]);
});

test('the preference cookies are left unencrypted, since the browser writes them', function () {
    Cache::flush();
    Http::fake(['api.github.com/*' => Http::response([], 200)]);
    $facts = Facts::themes();
    $user = User::factory()->create();

    $this->actingAs($user)
        ->withUnencryptedCookies([
            $facts['theme']['cookie'] => 'qashani',
            $facts['font']['cookie'] => 'system',
        ])
        ->withHeader('User-Agent', MAC_SAFARI)
        ->get('/about')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('client.platform', 'mac')
            ->where('client.theme', 'qashani')
            ->where('client.font', 'system'));
});

test('edge-cacheable anonymous public html neutralizes visitor cookies, client hints, and user agent', function () {
    Cache::flush();
    Http::fake(['api.github.com/*' => Http::response([], 200)]);
    $facts = Facts::themes();

    $response = $this->withUnencryptedCookies([
        $facts['theme']['cookie'] => 'qashani',
        $facts['font']['cookie'] => 'system',
    ])
        ->withHeaders([
            'User-Agent' => IPHONE_SAFARI,
            'Sec-CH-UA-Platform' => '"macOS"',
            'Sec-CH-UA-Mobile' => '?1',
        ])
        ->get('/about')
        ->assertOk();

    expect($response->headers->get('Cache-Control'))->toBe(PublicHtmlEdgeCache::CACHE_CONTROL);

    $response->assertInertia(fn (Assert $page) => $page
        ->where('client.platform', 'other')
        ->where('client.mobile', false)
        ->where('client.theme', $facts['theme']['system'])
        ->where('client.font', $facts['font']['defaults']['other'])
        ->where('client.syrianIp', false));

    // Syrian IP cohort still selects the Syrian default font (CF-IPCountry is in Vary)
    // while ignoring the visitor's sz_font cookie.
    $syrian = $this->withUnencryptedCookies([
        $facts['theme']['cookie'] => 'basalt',
        $facts['font']['cookie'] => $facts['font']['defaults']['other'],
    ])
        ->withHeaders([
            'CF-IPCountry' => 'SY',
            'User-Agent' => MAC_SAFARI,
            'Sec-CH-UA-Mobile' => '?1',
        ])
        ->get('/about')
        ->assertOk();

    $syrian->assertInertia(fn (Assert $page) => $page
        ->where('client.platform', 'other')
        ->where('client.mobile', false)
        ->where('client.theme', $facts['theme']['system'])
        ->where('client.font', $facts['font']['defaults']['syrian'])
        ->where('client.syrianIp', true));
});
