<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Symfony\Component\HttpFoundation\Response;

/**
 * Avoids Valkey/DB session reads, writes, and GC lottery on anonymous public
 * HTML requests that `PublicHtmlEdgeCache` is going to strip cookies from.
 *
 * When a visitor sends a stateless public GET/HEAD without a session cookie,
 * running the default `StartSession` middleware still generates a random
 * session ID, queries Valkey for that non-existent ID, and writes an empty
 * session back to Valkey — only for `PublicHtmlEdgeCache` to discard the
 * `Set-Cookie` header afterwards.
 *
 * Instead, candidates run against an in-memory `array` session so every
 * downstream middleware (`ShareErrorsFromSession`, `ValidateCsrfToken`,
 * `HandleInertiaRequests`, `Auth`) still sees a valid session instance with
 * zero I/O. If the response turns out not to be edge-cacheable (e.g., 302,
 * 404, `no-store`, or flash data was written), any mutated session state is
 * promoted to the real session store and persisted normally.
 */
class StatelessPublicSession extends StartSession
{
    public function handle($request, Closure $next)
    {
        if (! $this->sessionConfigured()) {
            return $next($request);
        }

        if ($request instanceof Request && PublicHtmlEdgeCache::isCandidate($request)) {
            return $this->handleStatelessCandidate($request, $next);
        }

        return parent::handle($request, $next);
    }

    private function handleStatelessCandidate(Request $request, Closure $next): Response
    {
        $ephemeral = $this->manager->driver('array');
        $ephemeral->setId(null);
        $ephemeral->start();

        $request->setLaravelSession($ephemeral);

        /** @var Response $response */
        $response = $next($request);

        if (PublicHtmlEdgeCache::isCacheableResponse($request, $response)) {
            return $response;
        }

        // Non-cacheable outcome (redirect, error, flash, no-store): promote
        // every attribute written during the request — including `_token`,
        // which downstream VerifyCsrfToken already stamped into `XSRF-TOKEN` —
        // to the real session driver so session and CSRF cookies stay in sync.
        $realSession = $this->getSession($request);
        $this->startSession($request, $realSession);

        foreach ($ephemeral->all() as $key => $value) {
            $realSession->put($key, $value);
        }

        $request->setLaravelSession($realSession);

        $this->storeCurrentUrl($request, $realSession);
        $this->addCookieToResponse($response, $realSession);
        $this->saveSession($request);

        return $response;
    }
}
