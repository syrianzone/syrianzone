<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Vite;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * Sends the Content-Security-Policy in report-only mode plus Permissions-Policy.
 *
 * Report-only is deliberate: the policy collects violations without blocking
 * anything, so it can be tightened and only then promoted to an enforcing
 * `Content-Security-Policy` header.
 *
 * HSTS, X-Content-Type-Options, Referrer-Policy and X-Frame-Options are not set
 * here: the production edge already sends them.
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
        .'camera=(), microphone=(), payment=(), usb=(), serial=(), midi=(), display-capture=()';

    public function handle(Request $request, Closure $next): Response
    {
        // Generated before rendering so @vite / @viteReactRefresh stamp it onto
        // the tags they emit; the same value goes into the CSP header below.
        // Every page load gets a fresh one.
        $this->beginResponse();

        return $this->applyHeaders($request, $next($request));
    }

    /**
     * Start a response's nonce.
     *
     * The one place a nonce is created: `handle()` calls it before the response
     * renders, and the 404 renderer calls it because that page is built after
     * the middleware stack has unwound. Both then apply the same headers through
     * `applyHeaders()`.
     */
    public function beginResponse(): void
    {
        Vite::useCspNonce(base64_encode(random_bytes(16)));
    }

    /**
     * Adds the security headers to a rendered HTML response.
     */
    public function applyHeaders(Request $request, Response $response): Response
    {
        $qiblaDocument = $request->routeIs('muslim.qibla') && $response->isSuccessful();

        // An Inertia visit keeps the original document's sensor policy.
        if ($response->headers->has('X-Inertia') && $qiblaDocument !== ($request->header('X-Qibla-Document') === '1')) {
            if ($request->hasSession()) {
                $request->session()->reflash();
            }

            $location = Inertia::location($request->fullUrl());
            $location->headers->set('Cache-Control', 'no-store, private');
            $location->setVary('X-Inertia, X-Qibla-Document');

            return $location;
        }

        if ($qiblaDocument && $response->headers->has('X-Inertia')) {
            $response->setVary('X-Qibla-Document', false);
        }

        if (! $response->headers->has('X-Content-Type-Options')) {
            $response->headers->set('X-Content-Type-Options', 'nosniff');
        }
        if (! $response->headers->has('Referrer-Policy')) {
            $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        }
        if (! $response->headers->has('X-Frame-Options')) {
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

        $allow = $qiblaDocument ? 'self' : '';
        $response->headers->set('Permissions-Policy', self::PERMISSIONS_POLICY
            .", magnetometer=({$allow}), gyroscope=({$allow}), accelerometer=({$allow})");

        // Someone else already owns the CSP on this response; do not fight it.
        if ($response->headers->has('Content-Security-Policy')
            || $response->headers->has('Content-Security-Policy-Report-Only')) {
            return $response;
        }

        if (config('security.csp_enforce', false)) {
            $response->headers->set('Content-Security-Policy', $this->policy($this->registerNonce()));
        } elseif (config('security.csp_report_only', true)) {
            $response->headers->set('Content-Security-Policy-Report-Only', $this->policy($this->registerNonce()));
        }

        return $response;
    }

    /**
     * The nonce for this request, registering one only if nothing has yet.
     *
     * `applyHeaders()` uses it so the header and the tags agree even on a path
     * that rendered without `beginResponse()` first.
     */
    private function registerNonce(): string
    {
        $nonce = Vite::cspNonce();

        if (! is_string($nonce) || $nonce === '') {
            $nonce = base64_encode(random_bytes(16));

            Vite::useCspNonce($nonce);
        }

        return $nonce;
    }

    /**
     * `https:` and `'unsafe-inline'` are the guide's backwards-compatibility
     * ladder: browsers that understand the nonce and `'strict-dynamic'` ignore
     * them, old ones fall back to scheme, ancient ones to inline.
     */
    private function policy(string $nonce): string
    {
        $directives = [
            "script-src 'nonce-{$nonce}' 'strict-dynamic' 'report-sample' https: 'unsafe-inline'",
            "object-src 'none'",
            "base-uri 'none'",
            "frame-ancestors 'self'",
        ];

        $reportUri = config('security.csp_report_uri');

        if (is_string($reportUri) && $reportUri !== '') {
            $directives[] = 'report-uri '.$reportUri;
        }

        return implode('; ', $directives).';';
    }

    private function isHtmlDocument(Response $response): bool
    {
        $contentType = $response->headers->get('Content-Type', '');

        return is_string($contentType) && str_contains(strtolower($contentType), 'text/html');
    }
}
