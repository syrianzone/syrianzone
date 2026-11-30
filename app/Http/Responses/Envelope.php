<?php

namespace App\Http\Responses;

use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\JsonResponse;

/**
 * The API's success envelope.
 *
 *   { "data": <the resource the URL names>,
 *     "included": { <related records the client should refresh> },
 *     "meta": { <counts, pagination, filters> } }
 *
 * `included` and `meta` appear only when they have something in them. Errors
 * keep their own shape ({message, code, errors?}).
 *
 * While an endpoint moves to this shape, `previous` carries the keys its old
 * response had, next to `data`, for one release: a page still running the
 * previous release's JavaScript keeps working through a blue/green switch
 * (ADR-0003; expand, then contract). They are not part of the contract and
 * the next release drops them.
 */
final class Envelope
{
    /**
     * @param  array<string, mixed>  $included
     * @param  array<string, mixed>  $meta
     * @param  array<string, mixed>  $previous
     */
    public static function make(
        mixed $data,
        int $status = 200,
        array $included = [],
        array $meta = [],
        array $previous = [],
    ): JsonResponse {
        $body = ['data' => $data];

        if ($included !== []) {
            $body['included'] = $included;
        }

        if ($meta !== []) {
            $body['meta'] = $meta;
        }

        return response()->json($body + $previous, $status);
    }

    /**
     * A page of a list: the rows are `data` and the position is
     * `meta.pagination` (not Laravel's top-level paginator keys).
     *
     * @param  array<string, mixed>  $included
     * @param  array<string, mixed>  $meta
     */
    public static function paginated(LengthAwarePaginator $page, array $included = [], array $meta = []): JsonResponse
    {
        return self::make(
            $page->items(),
            included: $included,
            meta: ['pagination' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ]] + $meta,
        );
    }
}
