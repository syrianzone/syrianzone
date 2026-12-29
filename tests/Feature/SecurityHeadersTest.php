<?php

use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\PublicHtmlEdgeCache;
use App\Models\User;
use App\Support\Security\InlineScripts;
use Illuminate\Support\Facades\Vite;

/*
|--------------------------------------------------------------------------
| Report-only CSP + Permissions-Policy + Public Edge HTML Caching
|--------------------------------------------------------------------------
|
| Public anonymous HTML responses use deterministic SHA-256 CSP hashes, omit
| `Set-Cookie`, and emit edge `Cache-Control` + `Link` preload headers so
| Cloudflare can cache them cleanly across visitors. Authenticated, session-
| bearing, and error (404) responses keep a unique per-request nonce.
|
*/

beforeEach(function () {
    // Exercise built-document policies even when the local Vite server is running.
    Vite::useHotFile(storage_path('framework/testing/security-headers.hot'));
});

test('public anonymous html sends sha256 csp hashes, edge cache headers, no cookies, and early-hint preloads', function () {
    $response = $this->get('/games')->assertOk();

    $csp = $response->headers->get('Content-Security-Policy-Report-Only');

    expect($csp)->toBeString()
        ->and($csp)->toContain("script-src 'self'")
        ->and($csp)->toContain("object-src 'none'")
        ->and($csp)->toContain("base-uri 'none'")
        ->and($csp)->toContain("frame-ancestors 'self'")
        ->and($csp)->toContain("form-action 'self'")
        ->and($csp)->toContain("'report-sample'")
        ->and($csp)->not->toContain("'nonce-")
        ->and($csp)->not->toContain("'unsafe-inline'")
        ->and($csp)->not->toMatch('/\shttps:(?:\s|;|$)/')
        ->and($csp)->not->toContain('https://www.googletagmanager.com');

    foreach (InlineScripts::cspHashes() as $hash) {
        expect($csp)->toContain($hash);
    }

    expect($response->headers->has('Content-Security-Policy'))->toBeFalse()
        ->and($response->headers->get('Cache-Control'))->toBe(PublicHtmlEdgeCache::CACHE_CONTROL)
        ->and($response->headers->getCookies())->toBeEmpty()
        ->and($response->headers->has('Set-Cookie'))->toBeFalse()
        ->and($response->headers->get('Vary'))->toContain('X-Inertia')
        ->and($response->headers->get('Vary'))->toContain('CF-IPCountry')
        ->and($response->getContent())->not->toContain('nonce=')
        ->and($response->getContent())->not->toContain('name="csrf-token"')
        ->and($response->getContent())->toContain('id="sz-boot"');

    $link = $response->headers->get('Link');
    expect($link)->toBeString()
        ->and($link)->toContain('ibm-plex-sans-arabic-regular.woff2>; rel=preload; as=font');
});

test('syrian ip requests omit webfont preloads from early-hint link headers', function () {
    $response = $this->withHeaders(['CF-IPCountry' => 'SY'])->get('/games')->assertOk();

    $link = (string) $response->headers->get('Link', '');
    expect($link)->not->toContain('ibm-plex-sans-arabic-regular.woff2')
        ->and($link)->not->toContain('Beiruti-VariableFont_wght.woff2');
});

test('authenticated html pages bypass edge cache and carry a unique per-request nonce', function () {
    $user = User::factory()->create();

    $firstResponse = $this->actingAs($user)->get('/games')->assertOk();
    $secondResponse = $this->actingAs($user)->get('/games')->assertOk();

    $first = $firstResponse->headers->get('Content-Security-Policy-Report-Only');
    $second = $secondResponse->headers->get('Content-Security-Policy-Report-Only');

    expect($first)->toBeString()
        ->and($first)->toContain("'strict-dynamic'")
        ->and($firstResponse->headers->hasCacheControlDirective('public'))->toBeFalse();

    expect(preg_match("/'nonce-([^']+)'/", $first, $a))->toBe(1)
        ->and(preg_match("/'nonce-([^']+)'/", $second, $b))->toBe(1)
        ->and($a[1])->not->toBeEmpty()
        ->and($a[1])->not->toBe($b[1])
        ->and($firstResponse->getContent())->toContain('nonce="'.$a[1].'"')
        ->and($firstResponse->getContent())->toContain('name="csrf-token"');
});

test('public html edge caching can be disabled via config without a deploy', function () {
    config(['cache.public_html_enabled' => false]);

    $response = $this->get('/games')->assertOk();
    $csp = $response->headers->get('Content-Security-Policy-Report-Only');

    expect($response->headers->hasCacheControlDirective('public'))->toBeFalse()
        ->and(preg_match("/'nonce-([^']+)'/", (string) $csp, $m))->toBe(1)
        ->and($response->getContent())->toContain('nonce="'.$m[1].'"');
});

test('html pages also send a permissions policy and cross-origin-opener-policy', function () {
    $response = $this->get('/games')->assertOk();

    expect($response->headers->get('Permissions-Policy'))
        ->toBeString()
        ->toContain('geolocation=(self)')
        ->toContain('camera=()')
        ->and($response->headers->get('Cross-Origin-Opener-Policy'))
        ->toBe('same-origin-allow-popups');
});

test('only the qibla document permits the orientation sensors', function () {
    $direct = $this->get('/muslim/qibla')->assertOk();
    $other = $this->get('/muslim')->assertOk();
    foreach (['magnetometer', 'gyroscope', 'accelerometer'] as $sensor) {
        expect($direct->headers->get('Permissions-Policy'))->toContain($sensor.'=(self)')
            ->and($other->headers->get('Permissions-Policy'))->toContain($sensor.'=()');
    }
});

test('inertia navigation reloads the document across the qibla boundary', function () {
    $headers = [
        'X-Inertia' => 'true',
        'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(request()),
    ];

    $this->get('/muslim/qibla', $headers)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/muslim/qibla'));

    $fromQibla = [...$headers, 'X-Qibla-Document' => '1'];
    $this->get('/muslim', $fromQibla)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/muslim'));
    $this->get('/missing-after-qibla', $fromQibla)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/missing-after-qibla'));

    $this->get('/muslim/qibla', $fromQibla)->assertOk()->assertHeaderMissing('Permissions-Policy');
    $this->get('/muslim', $headers)->assertOk()->assertHeaderMissing('Permissions-Policy');
});

test('only the QR document allows the camera and it cannot be embedded', function () {
    config(['security.csp_enforce' => true]);
    $qr = $this->get('/aman/qr')->assertOk()->assertHeader('X-Frame-Options', 'DENY');
    $link = $this->get('/aman/links')->assertOk();
    $qibla = $this->get('/muslim/qibla')->assertOk();

    expect($qr->headers->get('Permissions-Policy'))->toContain('camera=(self)', 'microphone=()', 'gyroscope=()')
        ->and($qr->headers->get('Content-Security-Policy'))->toContain("frame-ancestors 'none'")
        ->and($link->headers->get('Permissions-Policy'))->toContain('camera=()')
        ->and($qibla->headers->get('Permissions-Policy'))->toContain('camera=()', 'gyroscope=(self)');
});

test('inertia navigation reloads the document in both directions across the camera boundary', function () {
    $headers = [
        'X-Inertia' => 'true',
        'X-Inertia-Version' => app(HandleInertiaRequests::class)->version(request()),
    ];
    $fromQr = [...$headers, 'X-Aman-Qr-Document' => '1'];
    $fromQibla = [...$headers, 'X-Qibla-Document' => '1'];

    $this->get('/aman/qr', $headers)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/aman/qr'));
    $this->get('/aman/qr', $fromQibla)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/aman/qr'));
    $this->get('/aman/links', $fromQr)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/aman/links'));
    $this->get('/muslim/qibla', $fromQr)
        ->assertStatus(409)->assertHeader('X-Inertia-Location', url('/muslim/qibla'));
    $this->get('/aman/qr', $fromQr)->assertOk()->assertHeaderMissing('Permissions-Policy');
});

test('hash csp includes googletagmanager only when google analytics is configured', function () {
    config(['services.google_analytics.id' => 'G-TEST12345']);

    $response = $this->get('/games')->assertOk();
    $csp = (string) $response->headers->get('Content-Security-Policy-Report-Only');

    expect($csp)->toContain('https://www.googletagmanager.com')
        ->and($csp)->not->toContain("'unsafe-inline'")
        ->and($csp)->not->toMatch('/\shttps:(?:\s|;|$)/');
});

test('enforcing csp sends Content-Security-Policy instead of report-only', function () {
    config(['security.csp_enforce' => true]);

    $response = $this->get('/games')->assertOk();

    expect($response->headers->has('Content-Security-Policy'))->toBeTrue()
        ->and($response->headers->has('Content-Security-Policy-Report-Only'))->toBeFalse()
        ->and($response->headers->get('Content-Security-Policy'))->toContain("form-action 'self'");
});

test('the report-only policy can be switched off without a code deploy', function () {
    config(['security.csp_report_only' => false]);

    $response = $this->get('/games')->assertOk();

    expect($response->headers->has('Content-Security-Policy-Report-Only'))->toBeFalse()
        ->and($response->headers->has('Content-Security-Policy'))->toBeFalse();
});

test('a configured report uri is appended to the policy', function () {
    config(['security.csp_report_uri' => 'https://sentry.example/api/1/security/?sentry_key=abc']);

    $response = $this->get('/games')->assertOk();

    expect($response->headers->get('Content-Security-Policy-Report-Only'))
        ->toContain('report-uri https://sentry.example/api/1/security/?sentry_key=abc');
});

test('non-html responses are left untouched', function () {
    $response = $this->get('/healthcheck')->assertOk();

    expect($response->headers->get('Content-Type'))->toContain('text/plain')
        ->and($response->headers->has('Content-Security-Policy-Report-Only'))->toBeFalse()
        ->and($response->headers->has('Permissions-Policy'))->toBeFalse();
});

test('an error page rendered by the exception handler carries the same headers and nonce', function () {
    // 404s are rendered from bootstrap/app.php after the middleware stack has
    // unwound, so they exercise the handler-side path rather than handle().
    $response = $this->get('/this-page-does-not-exist')->assertNotFound();

    $csp = $response->headers->get('Content-Security-Policy-Report-Only');

    expect($csp)->toBeString()
        ->and($csp)->toContain('object-src \'none\'');

    expect(preg_match("/'nonce-([^']+)'/", $csp, $matches))->toBe(1);

    $nonce = $matches[1];

    expect($nonce)->not->toBeEmpty()
        // The nonce had to be registered before the error view was rendered.
        ->and($response->getContent())->toContain('nonce="'.$nonce.'"');

    expect($response->headers->get('Permissions-Policy'))
        ->toBeString()
        ->toContain('geolocation=(self)')
        ->toContain('camera=()');

    expect($response->headers->has('Content-Security-Policy'))->toBeFalse();
});
