<?php

namespace App\Http\Middleware;

use App\Support\ClientHints;
use App\Support\Security\InlineScripts;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Vite;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * Sends the Content-Security-Policy (report-only or enforcing),
 * Permissions-Policy, and HTTP `Link` preload headers (103 Early Hints).
 *
 * Public edge-cacheable guest HTML uses deterministic SHA-256 hashes for the
 * static inline scripts in `app.blade.php` (plus `'self'` for Vite modules) so
 * Cloudflare can cache the HTML across visitors without reusing a per-request
 * nonce. Private, authenticated, and error responses keep a fresh per-request
 * nonce + `'strict-dynamic'`.
 *
 * HSTS is not set here: the production TLS edge already sends it.
 * X-Content-Type-Options, Referrer-Policy, and X-Frame-Options are applied as
 * defaults whenever an upstream layer has not already set them.
 */
class SecurityHeaders
{
    /**
     * Browser features this app actually uses are allowed for `self`; features
     * nothing calls are switched off. Unlisted features stay at the browser
     * default rather than being guessed at (see the audit in the PR that added
     * this middleware): geolocation drives the transit/board maps and the
     * prayer-time location, clipboard-write copies colour values.
     *
     * `web-share` and `bluetooth` are deliberately absent: Chrome does not
     * recognise either token and logs "Unrecognized feature" on every page.
     */
    private const PERMISSIONS_POLICY = 'geolocation=(self), clipboard-write=(self), '
        .'microphone=(), payment=(), usb=(), serial=(), midi=(), display-capture=()';

    /** @var array<string, array{mtime: int, links: list<string>}> */
    private static array $earlyHintCache = [];

    public function handle(Request $request, Closure $next): Response
    {
        // Public edge-cacheable guest HTML renders without a per-request nonce
        // so the HTML is deterministic across visitors and uses SHA-256 CSP
        // hashes. Every other response (signed-in, session cookie, admin, dev
        // hot) gets a fresh per-request nonce before rendering.
        if (PublicHtmlEdgeCache::isCandidate($request)) {
            $this->beginStatelessResponse();
        } else {
            $this->beginResponse();
        }

        return $this->applyHeaders($request, $next($request));
    }

    /**
     * Start a response's per-request nonce.
     *
     * Called by `handle()` for non-cacheable responses and by the 404 renderer
     * (`NotFoundPage`) because 404s render after the middleware stack unwinds.
     */
    public function beginResponse(): void
    {
        Vite::useCspNonce(base64_encode(random_bytes(16)));
    }

    /**
     * Clear any prior nonce so `@vite` and `app.blade.php` emit deterministic,
     * nonce-free markup for edge-cacheable public HTML.
     */
    public function beginStatelessResponse(): void
    {
        // `false` (not `null` or `''`) makes Laravel's Vite omit the `nonce`
        // attribute instead of generating a random one or emitting `nonce=""`.
        Vite::useCspNonce(false);
    }

    /**
     * Adds the security and Early Hints headers to a rendered HTML response.
     */
    public function applyHeaders(Request $request, Response $response): Response
    {
        $qiblaDocument = $request->routeIs('muslim.qibla') && $response->isSuccessful();
        $qrDocument = $request->routeIs('aman.qr') && $response->isSuccessful();
        $isInertia = $response->headers->has('X-Inertia');

        // An Inertia visit keeps the permissions of the original document.
        if ($isInertia && (
            $qiblaDocument !== ($request->header('X-Qibla-Document') === '1')
            || $qrDocument !== ($request->header('X-Aman-Qr-Document') === '1')
        )) {
            if ($request->hasSession()) {
                $request->session()->reflash();
            }

            $location = Inertia::location($request->fullUrl());
            $location->headers->set('Cache-Control', 'no-store, private');
            $location->setVary(['X-Inertia', 'X-Qibla-Document', 'X-Aman-Qr-Document']);

            return $location;
        }

        if ($isInertia && ($qiblaDocument || $qrDocument)) {
            $response->setVary(['X-Qibla-Document', 'X-Aman-Qr-Document'], false);
        }

        if (! $response->headers->has('X-Content-Type-Options')) {
            $response->headers->set('X-Content-Type-Options', 'nosniff');
        }
        if (! $response->headers->has('Referrer-Policy')) {
            $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        }
        if ($qrDocument) {
            $response->headers->set('X-Frame-Options', 'DENY');
        } elseif (! $response->headers->has('X-Frame-Options')) {
            $response->headers->set('X-Frame-Options', 'SAMEORIGIN');
        }

        // Only HTML documents: Inertia XHR payloads are JSON, and streamed or
        // binary responses (downloads, share cards, sitemap) must be left alone.
        if (! $this->isHtmlDocument($response)) {
            return $response;
        }

        if (! $response->headers->has('Content-Language')) {
            $response->headers->set('Content-Language', str_replace('_', '-', app()->getLocale()));
        }

        if (! $response->headers->has('Cross-Origin-Opener-Policy')) {
            $response->headers->set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
        }

        $orientation = $qiblaDocument ? 'self' : '';
        $camera = $qrDocument ? 'self' : '';
        $response->headers->set('Permissions-Policy', self::PERMISSIONS_POLICY
            .", camera=({$camera}), magnetometer=({$orientation}), gyroscope=({$orientation}), accelerometer=({$orientation})");

        $this->appendEarlyHintLinks($request, $response);

        // Someone else already owns the CSP on this response; do not fight it.
        if ($response->headers->has('Content-Security-Policy')
            || $response->headers->has('Content-Security-Policy-Report-Only')) {
            return $response;
        }

        $nonce = Vite::cspNonce();
        $policy = is_string($nonce) && $nonce !== ''
            ? $this->noncePolicy($nonce, $qrDocument)
            : $this->hashPolicy($qrDocument);

        if (config('security.csp_enforce', false)) {
            $response->headers->set('Content-Security-Policy', $policy);
        } elseif (config('security.csp_report_only', true)) {
            $response->headers->set('Content-Security-Policy-Report-Only', $policy);
        }

        return $response;
    }

    /**
     * `https:` and `'unsafe-inline'` are the guide's backwards-compatibility
     * ladder: browsers that understand the nonce and `'strict-dynamic'` ignore
     * them, old ones fall back to scheme, ancient ones to inline.
     */
    private function noncePolicy(string $nonce, bool $frameDenied): string
    {
        return $this->formatPolicy(
            "script-src 'nonce-{$nonce}' 'strict-dynamic' 'report-sample' https: 'unsafe-inline'",
            $frameDenied,
        );
    }

    /**
     * Deterministic CSP for edge-cacheable public HTML: allows Vite external
     * modules from `'self'`, Google Analytics only when configured, and the
     * exact SHA-256 hashes of `app.blade.php`'s static inline scripts.
     */
    private function hashPolicy(bool $frameDenied): string
    {
        $sources = ["'self'", ...InlineScripts::cspHashes()];

        $gaId = config('services.google_analytics.id');
        if (is_string($gaId) && trim($gaId) !== '') {
            $sources[] = 'https://www.googletagmanager.com';
        }

        $sources[] = "'report-sample'";

        return $this->formatPolicy('script-src '.implode(' ', $sources), $frameDenied);
    }

    private function formatPolicy(string $scriptSrc, bool $frameDenied): string
    {
        $directives = [
            $scriptSrc,
            "object-src 'none'",
            "base-uri 'none'",
            $frameDenied ? "frame-ancestors 'none'" : "frame-ancestors 'self'",
            "form-action 'self'",
        ];

        $reportUri = config('security.csp_report_uri');

        if (is_string($reportUri) && $reportUri !== '') {
            $directives[] = 'report-uri '.$reportUri;
        }

        return implode('; ', $directives).';';
    }

    /**
     * Emit standard HTTP `Link: <...>; rel=preload` headers so Cloudflare
     * Early Hints (103) can start fetching critical CSS, entry JS, and fonts
     * while the origin is still computing the HTML.
     */
    private function appendEarlyHintLinks(Request $request, Response $response): void
    {
        if ($response->getStatusCode() !== 200 || $response->headers->has('Link')) {
            return;
        }

        $links = $this->entryPreloadLinks();
        if (! ClientHints::isSyrianIp($request)) {
            $links[] = '</fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-regular.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin';
            $links[] = '</fonts/beiruti/Beiruti-VariableFont_wght.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin';
        }

        if ($links !== []) {
            $response->headers->set('Link', implode(', ', $links));
        }
    }

    /**
     * @return list<string>
     */
    private function entryPreloadLinks(): array
    {
        $manifestPath = public_path('build/manifest.json');
        if (! is_file($manifestPath)) {
            return [];
        }

        $mtime = (int) @filemtime($manifestPath);
        if (isset(self::$earlyHintCache[$manifestPath]) && self::$earlyHintCache[$manifestPath]['mtime'] === $mtime) {
            return self::$earlyHintCache[$manifestPath]['links'];
        }

        $manifest = json_decode((string) @file_get_contents($manifestPath), true);
        $entry = is_array($manifest) ? ($manifest['resources/js/app.tsx'] ?? null) : null;
        $links = [];

        if (is_array($entry)) {
            foreach ((array) ($entry['css'] ?? []) as $css) {
                if (is_string($css) && $css !== '') {
                    $links[] = '</build/'.ltrim($css, '/').'>; rel=preload; as=style';
                }
            }
            if (is_string($entry['file'] ?? null) && $entry['file'] !== '') {
                $links[] = '</build/'.ltrim($entry['file'], '/').'>; rel=preload; as=script; crossorigin';
            }
        }

        self::$earlyHintCache[$manifestPath] = [
            'mtime' => $mtime,
            'links' => $links,
        ];

        return $links;
    }

    private function isHtmlDocument(Response $response): bool
    {
        $contentType = $response->headers->get('Content-Type', '');

        return is_string($contentType) && str_contains(strtolower($contentType), 'text/html');
    }
}
