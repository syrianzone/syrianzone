<?php

use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| The contract documents which credential each route accepts
|--------------------------------------------------------------------------
|
| A route behind auth:sanctum takes a Bearer token (or the web app's
| session). A route behind agent_tokens refuses every Bearer token, so the
| contract must say it takes the browser session only, never Bearer.
|
*/

it('documents agent-token management as browser-session only', function () {
    $spec = json_decode((string) file_get_contents(base_path('docs/reference/openapi.json')), true);
    $checked = 0;

    foreach (Route::getRoutes() as $route) {
        if ($route->getName() === null || ! str_starts_with($route->uri(), 'api/v1/')
            || ! in_array('agent_tokens', $route->gatherMiddleware(), true)) {
            continue;
        }

        $path = '/'.substr($route->uri(), strlen('api/'));
        foreach (array_diff($route->methods(), ['HEAD']) as $method) {
            $security = $spec['paths'][$path][strtolower($method)]['security'] ?? null;
            expect($security)->toBe([['session' => []]], "{$method} {$path} must require the session, not a Bearer token");
            $checked++;
        }
    }

    expect($checked)->toBeGreaterThanOrEqual(3);
});
