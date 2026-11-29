<?php

namespace App\Http\Responses;

use Illuminate\Http\JsonResponse;

/**
 * The API's success envelope.
 *
 *   { "data": <the resource the URL names>,
 *     "included": { <related records the client should refresh> },
 *     "meta": { <counts, pagination, filters> } }
 *
 * `included` and `meta` appear only when they have something in them. Errors
 * keep their own shape ({message, errors?}).
 *
 * While an endpoint moves to this shape, `legacy` carries the keys its old
 * response had, next to `data`, for one release: a page still running the
 * previous release's JavaScript keeps working through a blue/green switch
 * (expand, then contract; docs/architecture/api-platform-plan.md). A later
 * release drops them.
 */
final class Envelope
{
    /**
     * @param  array<string, mixed>  $included
     * @param  array<string, mixed>  $meta
     * @param  array<string, mixed>  $legacy
     */
    public static function make(
        mixed $data,
        int $status = 200,
        array $included = [],
        array $meta = [],
        array $legacy = [],
    ): JsonResponse {
        $body = ['data' => $data];

        if ($included !== []) {
            $body['included'] = $included;
        }

        if ($meta !== []) {
            $body['meta'] = $meta;
        }

        return response()->json($body + $legacy, $status);
    }
}
