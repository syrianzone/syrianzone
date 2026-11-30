<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Marks a path the previous web release still calls (routes/api-previous-client.php
 * and the matching blocks in routes/admin.php and routes/web.php).
 *
 * Deploys overlap two releases and pages stay open across a deploy
 * (ADR-0003), so a removed path lives one more release behind this marker,
 * answering exactly as before plus a `Deprecation` header. ApiLayeringTest
 * allows an unnamed /api route only when it carries this middleware; the next
 * release deletes every route that does.
 */
class PreviousClientRoute
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $response->headers->set('Deprecation', 'true');

        return $response;
    }
}
