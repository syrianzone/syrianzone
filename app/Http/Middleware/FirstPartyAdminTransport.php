<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * The admin JSON API is for the browser admin pages: a signed-in session only.
 *
 * Every Bearer token is refused. A mobile token would carry its owner's full
 * admin rights, without CSRF, for as long as it keeps being refreshed, and no
 * app screen uses these routes; agent tokens never authenticate here at all
 * (TokenAbilities) and keep their own authorizer on /mcp.
 */
final class FirstPartyAdminTransport
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user?->is_banned) {
            return response()->json(['message' => 'هذا الحساب محظور.'], 403);
        }

        $token = $user?->currentAccessToken();
        if ($token instanceof PersonalAccessToken) {
            return response()->json(['message' => 'لوحة الإدارة متاحة من المتصفح فقط، ولا تقبل رموز التطبيق.'], 403);
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store, private');

        return $response;
    }
}
