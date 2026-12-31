<?php

use App\Exceptions\DomainActionException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: env('API_PREFIX', 'api'),
        commands: __DIR__.'/../routes/console.php',
        channels: __DIR__.'/../routes/channels.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        // Trust private-network proxies (Docker gateway, Nginx sidecar,
        // localhost) so $request->ip() reflects X-Forwarded-For from our own
        // edge. Trusting '*' would let any client spoof X-Forwarded-For and
        // bypass IP-keyed throttles (voting, public-api) and ip_hash fraud
        // signals, so public ranges are deliberately not trusted.
        // The theme and font preferences mirrored from localStorage by the
        // browser (Lib/theme.ts, Lib/font.ts, app.blade.php), read by
        // App\Support\ClientHints. Written by JavaScript, so never encrypted.
        $middleware->encryptCookies(except: ['sz_theme', 'sz_font']);

        $middleware->trustProxies(at: ['127.0.0.1', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']);
        $middleware->prepend(\App\Http\Middleware\RedirectTrailingSlash::class);
        $middleware->prepend(\App\Http\Middleware\GateMediaHandoverWrites::class);
        $middleware->append(\App\Http\Middleware\NoindexApiResponses::class);
        $middleware->append(\App\Http\Middleware\NoCookiesOnPublicCache::class);
        $middleware->append(\App\Http\Middleware\PublicHtmlEdgeCache::class);
        $middleware->append(\App\Http\Middleware\ApiErrorShape::class);
        
        // Avoid Valkey/DB session reads & writes on anonymous public HTML
        // requests whose cookies PublicHtmlEdgeCache will strip anyway.
        $middleware->replaceInGroup(
            'web',
            \Illuminate\Session\Middleware\StartSession::class,
            \App\Http\Middleware\StatelessPublicSession::class
        );
        $middleware->prependToPriorityList(
            \Illuminate\View\Middleware\ShareErrorsFromSession::class,
            \App\Http\Middleware\StatelessPublicSession::class
        );

        // Order is significant: SecurityHeaders generates the CSP nonce that
        // the Inertia root view stamps onto its script tags, so it has to run
        // before HandleInertiaRequests renders the response.
        $middleware->web(append: [
            \App\Http\Middleware\AutoLoginDevUser::class,
            \App\Http\Middleware\EndBannedSession::class,
            \App\Http\Middleware\SecurityHeaders::class,
            \App\Http\Middleware\HandleInertiaRequests::class,
        ]);

        $middleware->api(prepend: [
            \App\Http\Middleware\AutoLoginDevUser::class,
        ]);
        $middleware->api(append: [
            \App\Http\Middleware\EndBannedSession::class,
        ]);

        // Ensure AutoLoginDevUser runs after StartSession and before Authenticate
        // on auth-guarded web and API routes, and that a banned user's session
        // is ended before Authenticate accepts it.
        $middleware->prependToPriorityList(
            \Illuminate\Auth\Middleware\Authenticate::class,
            \App\Http\Middleware\AutoLoginDevUser::class
        );
        $middleware->prependToPriorityList(
            \Illuminate\Auth\Middleware\Authenticate::class,
            \App\Http\Middleware\EndBannedSession::class
        );

        // Resolve a Bearer token (`api_user`) before any throttle runs.
        // ThrottleRequests is in the framework's priority list and would
        // otherwise be sorted ahead of it, so per-user limiters (promise
        // votes, studio submissions) counted a mobile user as an anonymous
        // IP while the action itself saw the account.
        $middleware->prependToPriorityList(
            \Illuminate\Routing\Middleware\ThrottleRequests::class,
            \App\Http\Middleware\ResolveApiUser::class
        );

        // Every module guard alias resolves to the one parameterised guard; the
        // module comes from the alias table on the class and the capability from
        // the route tag. ModuleCapabilityRoutesTest asserts these names.
        $middleware->alias([
            'transit_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'syofficial_admin' => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'phonebook_admin'  => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'places_admin'    => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'polls_admin'     => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Compass admin: read-only anonymous statistics for the compass test.
            'compass_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Promises tracker: promises, review queue, speakers and sectors.
            'promises_admin'  => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Government officials CVs & movements tracker.
            'govtcvs_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Gov Apps admin group. ModuleCapabilityGuard needs the alias so a
            // per-route capability can be passed through.
            'govapps_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // GovWeb Observatory admin group.
            'govweb_admin'    => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Syrians-abroad directory: resources, link checks and suggestions.
            'abroad_admin'    => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Jobs section: listings added by hand, hidden rows and suggestions.
            'jobs_admin'      => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Codex open-source community directory and suggestions.
            'codex_admin'     => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Martyrs memorial: visitor suggestions and the people they added.
            'martyrs_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Transitional justice: visitor suggestions and issue reports.
            'justice_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Syrian universities directory: visitor suggestions and edits.
            'universities_admin' => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // General user moderation (banning). Not a content module: this is
            // application-wide, so it is authorised by its own capability.
            'users_admin'     => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Superadmin-only modules: the game content, the hosted-file manager
            // and the site-wide settings surfaces.
            'guesswho_admin'  => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'assets_admin'    => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'site_admin'      => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'wildlife_admin'  => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'recipes_admin'   => \App\Http\Middleware\ModuleCapabilityGuard::class,
            // Unused by routes (civic admin stays `superadmin`); registered so
            // the civic catalogue module has its guard alias like every other.
            'civic_admin'     => \App\Http\Middleware\ModuleCapabilityGuard::class,
            'superadmin'      => \App\Http\Middleware\SuperAdmin::class,
            // Agent API tokens: any capability holder, for their own tokens.
            'agent_tokens'    => \App\Http\Middleware\AgentTokensAccess::class,
            // Session-or-bearer mounts: resolves a Sanctum token where the route
            // does not require auth:sanctum, so the action reads $request->user().
            'api_user'        => \App\Http\Middleware\ResolveApiUser::class,
        ]);
        $middleware->statefulApi();
        $middleware->validateCsrfTokens(except: [
            // Guest submissions and stateless mobile token exchange.
            // Note: /api/* routes are stateless (no session CSRF) — these entries
            // cover same-path web-group hits. Guest vote fraud is mitigated by
            // throttle:voting (10/min/IP) + the ballots (poll_id, vote_day,
            // voter_key) unique index, not by CSRF. Do not add CAPTCHA here
            // without a UX review — it would block legitimate guest voting.
            'api/v1/transit/studio/routes',
            'api/v1/auth/google/token',
            // Echo's presence-channel auth sends only its session header.
            'api/v1/guesswho/broadcasting/auth',
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        \Sentry\Laravel\Integration::handles($exceptions);

        // An /api path answers JSON whatever `Accept` says: a client that
        // forgot the header gets a 401 or a 422 it can read, never a redirect
        // to an HTML page. An Inertia visit keeps its redirect-with-errors.
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request, \Throwable $e): bool => $request->expectsJson()
                || ($request->is('api', 'api/*') && ! $request->headers->has('X-Inertia'))
        );

        $exceptions->dontReport([
            \App\Exceptions\MediaWriterPaused::class,
            DomainActionException::class,
        ]);

        $exceptions->render(function (DomainActionException $e, Request $request) {
            if ($e->httpStatus() === 404 && ! $request->expectsJson()) {
                throw new NotFoundHttpException($e->getMessage(), $e);
            }

            return response()->json([
                'message' => $e->getMessage(),
            ], $e->httpStatus());
        });

        $exceptions->respond(function (Response $response, \Throwable $exception, Request $request) {
            if (\App\Support\Errors\NotFoundPage::replaces($request, $response)) {
                return \App\Support\Errors\NotFoundPage::render($request);
            }

            return $response;
        });
    })->create();
