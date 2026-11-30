<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Removes `Set-Cookie` from an /api response that says it is publicly
 * cacheable.
 *
 * A first-party request to the API is stateful (Sanctum `statefulApi()`), so
 * the session and XSRF cookies are attached after the controller returns. On
 * a `Cache-Control: public` response a shared cache would either replay one
 * visitor's cookies to another or refuse to store the response at all. A
 * public response is the same for everyone, so it never needs to set one.
 *
 * Global, not in the `api` group: the cookies are added inside that group, and
 * only a middleware outside it sees them on the way out.
 */
class NoCookiesOnPublicCache
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (
            ($request->is('api') || $request->is('api/*'))
            && $response->headers->hasCacheControlDirective('public')
            && ! $response->headers->hasCacheControlDirective('private')
            && ! $response->headers->hasCacheControlDirective('no-store')
        ) {
            foreach ($response->headers->getCookies() as $cookie) {
                $response->headers->removeCookie($cookie->getName(), $cookie->getPath(), $cookie->getDomain());
            }
            $response->headers->remove('Set-Cookie');
        }

        return $response;
    }
}
