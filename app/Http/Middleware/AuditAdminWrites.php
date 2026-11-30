<?php

namespace App\Http\Middleware;

use App\Models\AdminAuditEvent;
use App\Support\Audit\Redactor;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Records every successful write to the admin JSON API in admin_audit_events,
 * and every write refused with a 403.
 *
 * Applied once to the routes/admin.php group, so each admin route that moves
 * there is audited without per-controller code. It is the admin API's single
 * audit writer, the counterpart of AuditedTool for MCP: one writer per
 * transport, so nothing is recorded twice.
 *
 * A write that succeeded is kept with its input: redacted (Redactor), uploaded
 * files reduced to their name, size and type, and an oversized payload replaced
 * by its size. A write refused as forbidden changed nothing, but someone
 * reaching past their rights is what a trail is for, so it is kept too: who,
 * the route and the status, without the input. Invalid and failed writes are
 * not kept. A failure to write the row is logged and never fails the request.
 */
final class AuditAdminWrites
{
    private const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

    /** Above this many bytes of JSON, the input is summarised instead of stored. */
    private const MAX_INPUT_BYTES = 32_768;

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (in_array($request->method(), self::WRITE_METHODS, true)
            && ($response->isSuccessful() || $response->getStatusCode() === Response::HTTP_FORBIDDEN)) {
            $this->record($request, $response);
        }

        return $response;
    }

    private function record(Request $request, Response $response): void
    {
        try {
            $route = $request->route();
            $token = $request->user()?->currentAccessToken();
            $isBearer = $token instanceof PersonalAccessToken;

            AdminAuditEvent::create([
                'user_id' => $request->user()?->getAuthIdentifier(),
                'channel' => $isBearer ? AdminAuditEvent::CHANNEL_BEARER : AdminAuditEvent::CHANNEL_SESSION,
                'token_id' => $isBearer ? $token->getKey() : null,
                'action' => $route?->getName() ?? $request->method().' '.($route?->uri() ?? $request->path()),
                'method' => $request->method(),
                'path' => mb_substr('/'.ltrim($request->path(), '/'), 0, 255),
                'route_parameters' => $route?->parameters() ?: null,
                'input' => $response->isSuccessful() ? $this->input($request) : null,
                'status' => $response->getStatusCode(),
                'ip' => $request->ip(),
                'user_agent' => mb_substr((string) $request->userAgent(), 0, 255) ?: null,
            ]);
        } catch (\Throwable $e) {
            // The class and code only: a QueryException message carries the
            // SQL bindings, which include the input, IP and user agent.
            Log::warning('admin.audit.write_failed', [
                'path' => $request->path(),
                'exception' => $e::class,
                'code' => $e->getCode(),
            ]);
        }
    }

    /**
     * @return array<mixed>|null
     */
    private function input(Request $request): ?array
    {
        $input = $request->all();
        if ($input === []) {
            return null;
        }

        array_walk_recursive($input, function (mixed &$value): void {
            if ($value instanceof UploadedFile) {
                $value = [
                    'file' => $value->getClientOriginalName(),
                    'size' => $value->getSize(),
                    'type' => $value->getClientMimeType(),
                ];
            }
        });

        $input = Redactor::redact($input);
        $bytes = strlen((string) json_encode($input));

        return $bytes > self::MAX_INPUT_BYTES ? ['_truncated' => true, '_bytes' => $bytes] : $input;
    }
}
