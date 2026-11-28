<?php

use App\Http\Middleware\ResolveApiUser;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Routing\Route;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| `api_user` resolves the Bearer user before any throttle runs
|--------------------------------------------------------------------------
|
| Per-user rate limiters (promise votes, studio submissions, the framework's
| own throttle:N,M keyed by user) read $request->user(). On guest-allowed
| mounts that user only exists once ResolveApiUser has run, but the
| framework's middleware priority used to sort ThrottleRequests ahead of it,
| so a mobile user was limited as an anonymous IP. bootstrap/app.php now
| places ResolveApiUser in the priority list; this pins it for every route.
|
*/

it('runs ResolveApiUser before ThrottleRequests on every api_user route', function () {
    $router = app('router');
    $checked = 0;

    /** @var Route $route */
    foreach ($router->getRoutes() as $route) {
        $middleware = array_map(
            fn (string $m): string => Str::before($m, ':'),
            $router->gatherRouteMiddleware($route),
        );

        $resolve = array_search(ResolveApiUser::class, $middleware, true);
        $throttle = array_search(ThrottleRequests::class, $middleware, true);

        if ($resolve === false || $throttle === false) {
            continue;
        }

        $checked++;
        expect($resolve)->toBeLessThan($throttle, "ResolveApiUser runs after the throttle on {$route->uri()}");
    }

    expect($checked)->toBeGreaterThan(5);
});
