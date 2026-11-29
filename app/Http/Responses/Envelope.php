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

    /**
     * A page of a list: the rows are `data` and the position is
     * `meta.pagination`.
     *
     * Laravel's paginator JSON already put the rows under `data`, so the old
     * top-level keys (current_page, last_page, per_page, total, links, ...)
     * stay beside it for one release, as `legacy` does for other endpoints.
     *
     * @param  array<string, mixed>  $included
     * @param  array<string, mixed>  $meta
     */
    public static function paginated(LengthAwarePaginator $page, array $included = [], array $meta = []): JsonResponse
    {
        $legacy = $page->toArray();
        unset($legacy['data']);

        return self::make(
            $page->items(),
            included: $included,
            meta: ['pagination' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ]] + $meta,
            legacy: $legacy,
        );
    }
}
