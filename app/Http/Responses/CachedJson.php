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
        $response->setEtag(sha1((string) $response->getContent()));
        $response->setPublic();
        $response->setMaxAge($maxAge);
        $response->setSharedMaxAge($maxAge);
        $response->isNotModified($request);

        return $response;
    }
}
