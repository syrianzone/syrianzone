<?php

namespace App\Http\Responses;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * A public, cacheable JSON response with an ETag, answering 304 Not Modified
 * when the client already holds the same payload.
 *
 * The read-only public endpoints (directories, civic datasets) share it so
 * every one of them caches the same way. Symfony does the conditional-request
 * work: it accepts weak validators and a list of ETags in If-None-Match, which
 * an exact string comparison would miss.
 */
final class CachedJson
{
    public const MAX_AGE = 300;

    /**
     * @param  array<mixed>  $payload
     */
    public static function make(Request $request, array $payload, int $maxAge = self::MAX_AGE): JsonResponse
    {
        $response = response()->json($payload);
        self::share($request, $response, $maxAge);

        return $response;
    }

    /**
     * The same caching on a response that is already built (an Envelope).
     * Only for an answer that is the same for every caller: a public response
     * loses its cookies on the way out (NoCookiesOnPublicCache).
     *
     * Changes the response in place and returns nothing, so the caller still
     * returns its own response and the generated contract keeps its shape.
     */
    public static function share(Request $request, JsonResponse $response, int $maxAge = self::MAX_AGE): void
    {
        $response->setEtag(sha1((string) $response->getContent()));
        $response->setPublic();
        $response->setMaxAge($maxAge);
        $response->setSharedMaxAge($maxAge);
        $response->isNotModified($request);
    }

    /**
     * For an answer that depends on who asks: never stored by a shared cache
     * and checked with the server every time, but an unchanged payload still
     * costs a 304 instead of the body.
     */
    public static function revalidate(Request $request, JsonResponse $response): void
    {
        $response->setEtag(sha1((string) $response->getContent()));
        $response->headers->set('Cache-Control', 'private, no-cache');
        $response->isNotModified($request);
    }
}
