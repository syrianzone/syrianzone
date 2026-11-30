<?php

use Illuminate\Routing\Route as RoutingRoute;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| docs/reference/routes-api-map.md is generated from the route table
|--------------------------------------------------------------------------
|
| The map lists every route with its handler and the middleware that decides
| who may call it, grouped by area. It is written from the registered routes,
| so it cannot drift from them. Regenerate after a route change:
|
|     UPDATE_ROUTE_MAP=1 vendor/bin/pest tests/Feature/Tooling/RouteMapTest.php
|
*/

const ROUTE_MAP = 'docs/reference/routes-api-map.md';

/** The area a route is listed under: its first path segments. */
function routeMapArea(string $uri): string
{
    $segments = explode('/', $uri);

    return match (true) {
        str_starts_with($uri, 'api/v1/admin/') => 'Admin API: /api/v1/admin/'.$segments[3],
        str_starts_with($uri, 'api/v1/') => 'API: /api/v1/'.$segments[2],
        str_starts_with($uri, 'api/') => 'API: /api',
        str_starts_with($uri, 'admin') => 'Admin pages: /admin',
        str_starts_with($uri, 'mcp') => 'MCP: /mcp',
        default => 'Web pages',
    };
}

/** The middleware worth showing: who may call the route, and how often. */
function routeMapGuards(RoutingRoute $route): string
{
    $shown = [];
    foreach ($route->gatherMiddleware() as $m) {
        if (! is_string($m)) {
            continue;
        }
        // An access check written as a class (RequireApiToken on /mcp/admin,
        // say) is shown by its class name.
        if (str_starts_with($m, 'App\\Http\\Middleware\\')) {
            $shown[] = class_basename($m);
        } elseif (str_starts_with($m, 'auth') || str_starts_with($m, 'throttle:') || str_contains($m, '_admin')
            || in_array($m, ['superadmin', 'api_user', 'agent_tokens', 'guest', 'previous_client'], true)) {
            $shown[] = $m;
        }
    }

    return implode(', ', array_map(fn (string $m) => '`'.$m.'`', array_values(array_unique($shown))));
}

function generatedRouteMap(): string
{
    $areas = [];

    /** @var RoutingRoute $route */
    foreach (Route::getRoutes() as $route) {
        $uri = $route->uri();
        // Framework and package internals.
        if (preg_match('#^(_ignition|_debugbar|telescope|horizon|livewire|sanctum|storage/|docs/api|up$)#', $uri)) {
            continue;
        }

        $methods = implode('\\|', array_diff($route->methods(), ['HEAD']));
        $action = $route->getActionName();
        $handler = $action === 'Closure' ? 'closure' : class_basename(str_replace('@', '::', $action));

        $areas[routeMapArea($uri)][] = sprintf(
            '| %s | `/%s` | %s | %s | %s |',
            $methods,
            ltrim($uri, '/'),
            $route->getName() !== null ? '`'.$route->getName().'`' : '',
            str_replace('::', '@', $handler),
            routeMapGuards($route),
        );
    }

    ksort($areas);

    $out = "# Routes & API Map\n\n"
        ."Generated from the registered routes by `tests/Feature/Tooling/RouteMapTest.php`; do not edit by hand.\n"
        ."Regenerate with `UPDATE_ROUTE_MAP=1 vendor/bin/pest tests/Feature/Tooling/RouteMapTest.php`.\n\n"
        ."Request and response shapes live in [api.md](api.md) and the generated [openapi.json](openapi.json).\n";

    foreach ($areas as $area => $rows) {
        sort($rows);
        $out .= "\n## {$area}\n\n| Method | Path | Name | Handler | Guards |\n|---|---|---|---|---|\n".implode("\n", $rows)."\n";
    }

    return $out;
}

it('matches the registered routes', function () {
    $generated = generatedRouteMap();

    if (getenv('UPDATE_ROUTE_MAP')) {
        File::put(base_path(ROUTE_MAP), $generated);
    }

    expect(File::get(base_path(ROUTE_MAP)))->toBe($generated, 'Regenerate: UPDATE_ROUTE_MAP=1 vendor/bin/pest tests/Feature/Tooling/RouteMapTest.php');
});
