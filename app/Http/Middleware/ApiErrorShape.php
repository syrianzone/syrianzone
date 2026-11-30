<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Gives every /api error one shape: `{message, code, errors?}`.
 *
 * Errors reach a client from several places (the exception handler, a guard
 * middleware answering by itself, a controller's own refusal), and each wrote
 * what it liked: three different 404 bodies, an empty message, a model class
 * name, English framework defaults next to Arabic copy. This runs outside all
 * of them, so the shape is decided once:
 *
 *   - `code` names the kind of error by its status, for a client to switch
 *     on (and to localise) without reading text;
 *   - `message` is what the endpoint wrote. Product copy is Arabic. Where the
 *     endpoint wrote nothing, or the framework's 404/405 text naming a model
 *     class or a route, it is the standard English sentence for the status.
 *     The web client shows an Arabic message as it is and words everything
 *     else itself (Lib/api.ts), so a standard sentence must stay non-Arabic:
 *     an Arabic one would replace the client's own action-specific wording
 *     and its retry countdown;
 *   - a 422's `errors` and anything else the endpoint added stay as they are.
 *
 * Global, not in the `api` group: an unknown /api path never enters a group.
 */
final class ApiErrorShape
{
    /** @var array<int, array{0: string, 1: string}> status => [code, standard message] */
    public const STATUSES = [
        400 => ['bad_request', 'Bad request.'],
        401 => ['unauthenticated', 'Unauthenticated.'],
        403 => ['forbidden', 'Forbidden.'],
        404 => ['not_found', 'Not found.'],
        405 => ['method_not_allowed', 'Method not allowed.'],
        409 => ['conflict', 'Conflict.'],
        413 => ['payload_too_large', 'Payload too large.'],
        419 => ['session_expired', 'Session expired.'],
        422 => ['validation_failed', 'The given data was invalid.'],
        429 => ['too_many_requests', 'Too many requests.'],
        500 => ['server_error', 'Server error.'],
        502 => ['upstream_failed', 'Upstream service failed.'],
        503 => ['unavailable', 'Service unavailable.'],
    ];

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! $response instanceof JsonResponse
            || $response->getStatusCode() < 400
            || ! ($request->is('api') || $request->is('api/*'))
        ) {
            return $response;
        }

        $body = $response->getData(true);
        if (! is_array($body) || array_is_list($body) && $body !== []) {
            return $response;
        }

        $status = $response->getStatusCode();
        [$code, $standard] = self::STATUSES[$status] ?? [$status >= 500 ? 'server_error' : 'error', self::STATUSES[$status >= 500 ? 500 : 400][1]];

        $message = is_string($body['message'] ?? null) ? $body['message'] : '';
        if ($this->saysNothing($message, $status)) {
            $message = $standard;
        }

        // `message` and `code` first, whatever order the endpoint wrote them in.
        $response->setData(['message' => $message, 'code' => is_string($body['code'] ?? null) ? $body['code'] : $code] + $body);

        return $response;
    }

    private function saysNothing(string $message, int $status): bool
    {
        if ($message === '') {
            return true;
        }

        // The framework's 404 and 405 texts name a model class or the route.
        return ($status === 404 && (str_starts_with($message, 'No query results for model') || str_starts_with($message, 'The route ')))
            || ($status === 405 && str_contains($message, 'method is not supported for route'));
    }
}
