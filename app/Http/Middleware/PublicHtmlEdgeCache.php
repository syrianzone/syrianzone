<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Foundation\Vite;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Enables edge/CDN caching for anonymous public HTML documents.
 *
 * A first-time or anonymous visitor hitting a public page does not need a
 * session or `Set-Cookie` header on the initial `GET`. Stripping cookies and
 * sending `Cache-Control: max-age=0, public, s-maxage=300, stale-while-revalidate=300`
 * lets Cloudflare serve public HTML from edge PoPs (~20–40ms TTFB) while
 * signed-in visitors (who carry the session cookie) and Inertia XHR visits
 * bypass edge caching completely.
 *
 * Global middleware (outside the `web` group) so it runs after
 * `AddQueuedCookiesToResponse` and `StartSession` have attached their cookies.
 */
class PublicHtmlEdgeCache
{
    /**
     * Route prefixes that must never be publicly edge-cached.
     *
     * @var list<string>
     */
    private const EXCLUDED_PREFIXES = [
        'admin',
        'superadmin',
        'dashboard',
        'auth',
        'login',
        'logout',
        'dev',
        'mcp',
        'api',
        'sanctum',
        'transit/admin',
        'healthcheck',
        'up',
        'og',
        'sitemap',
        'llms.txt',
    ];

    public const CACHE_CONTROL = 'max-age=0, public, s-maxage=300, stale-while-revalidate=300';

    /**
     * Marks a page drawn for a guest, with or without a session. `public/sw.js`
     * opens the saved copy of such a page, and of no other, while the network hangs.
     */
    public const GUEST_PAGE_HEADER = 'X-Guest-Page';

    /**
     * Pre-render eligibility check shared with `SecurityHeaders` so the Blade
     * shell and CSP policy know before rendering whether this response is a
     * stateless public HTML candidate (SHA-256 CSP hashes, no per-request nonce
     * or CSRF meta tag).
     */
    public static function isCandidate(Request $request): bool
    {
        if (! config('cache.public_html_enabled', true)) {
            return false;
        }

        if (! $request->isMethod('GET') && ! $request->isMethod('HEAD')) {
            return false;
        }

        if ($request->headers->has('X-Inertia')) {
            return false;
        }

        if (AutoLoginDevUser::isDevMode()) {
            return false;
        }

        $sessionCookie = (string) config('session.cookie', 'laravel_session');
        if ($sessionCookie !== '' && $request->cookies->has($sessionCookie)) {
            return false;
        }

        if ($request->user() !== null) {
            return false;
        }

        if (app(Vite::class)->isRunningHot()) {
            return false;
        }

        $path = ltrim($request->path(), '/');
        foreach (self::EXCLUDED_PREFIXES as $prefix) {
            if ($path === $prefix || str_starts_with($path, $prefix.'/')) {
                return false;
            }
        }

        return true;
    }

    /**
     * Post-render eligibility check: confirms the response actually succeeded as
     * anonymous public HTML with no flash messages or explicit private/no-store
     * directive.
     */
    public static function isCacheableResponse(Request $request, Response $response): bool
    {
        if (! self::isCandidate($request)) {
            return false;
        }

        if ($response->getStatusCode() !== 200) {
            return false;
        }

        $contentType = (string) $response->headers->get('Content-Type', '');
        if (! str_contains(strtolower($contentType), 'text/html')) {
            return false;
        }

        // Symfony's default Response carries `no-cache, private`, so treat
        // `no-store` (set by Inertia XHR, admin transport, and sensitive pages)
        // as the explicit opt-out from public edge caching.
        if ($response->headers->hasCacheControlDirective('no-store')) {
            return false;
        }

        if ($request->hasSession()) {
            $newFlash = $request->session()->get('_flash.new', []);
            if (is_array($newFlash) && $newFlash !== []) {
                return false;
            }
        }

        return true;
    }

    private static function isGuestPage(Request $request, Response $response): bool
    {
        return $request->isMethod('GET')
            && $response->getStatusCode() === 200
            && str_contains(strtolower((string) $response->headers->get('Content-Type', '')), 'text/html')
            && ! $response->headers->hasCacheControlDirective('no-store')
            && $request->user() === null;
    }

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (self::isGuestPage($request, $response)) {
            $response->headers->set(self::GUEST_PAGE_HEADER, '1');
        }

        if (! self::isCacheableResponse($request, $response)) {
            return $response;
        }

        foreach ($response->headers->getCookies() as $cookie) {
            $response->headers->removeCookie($cookie->getName(), $cookie->getPath(), $cookie->getDomain());
        }
        $response->headers->remove('Set-Cookie');

        $response->headers->set('Cache-Control', self::CACHE_CONTROL);
        $vary = array_values(array_unique([
            ...$response->getVary(),
            'Accept-Encoding',
            'X-Inertia',
            'CF-IPCountry',
        ]));
        $response->headers->set('Vary', implode(', ', $vary));

        return $response;
    }
}
