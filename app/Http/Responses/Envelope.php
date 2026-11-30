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
 */
final class Envelope
{
    /**
     * @param  array<string, mixed>  $included
     * @param  array<string, mixed>  $meta
     */
    public static function make(
        mixed $data,
        int $status = 200,
        array $included = [],
        array $meta = [],
    ): JsonResponse {
        $body = ['data' => $data];

        if ($included !== []) {
            $body['included'] = $included;
        }

        if ($meta !== []) {
            $body['meta'] = $meta;
        }

        return response()->json($body, $status);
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
