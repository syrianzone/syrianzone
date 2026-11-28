<?php

/*
|--------------------------------------------------------------------------
| Every route file is loaded
|--------------------------------------------------------------------------
|
| A route file that nothing requires is silently dead: its routes never
| register, yet it reads like live code and drifts from the routes that do.
| routes/admin-api.php and its helpers sat in that state until they were
| removed. This walks the entry points Laravel loads (bootstrap/app.php plus
| routes/ai.php, which laravel/mcp loads itself) and every
| `require __DIR__.'/x.php'` they reach, and fails on any file left over.
|
*/

it('loads every file in routes/', function () {
    $routes = base_path('routes');

    $entryPoints = ['ai.php'];
    preg_match_all(
        "#__DIR__\\.'/\\.\\./routes/([A-Za-z0-9_-]+\\.php)'#",
        file_get_contents(base_path('bootstrap/app.php')),
        $matches,
    );
    $entryPoints = array_merge($entryPoints, $matches[1]);

    expect($entryPoints)->toContain('web.php', 'api.php');

    $loaded = [];
    $queue = $entryPoints;

    while ($queue !== []) {
        $file = array_shift($queue);
        if (isset($loaded[$file]) || ! is_file("{$routes}/{$file}")) {
            continue;
        }
        $loaded[$file] = true;

        preg_match_all(
            "#require(?:_once)?\\s*\\(?\\s*__DIR__\\.'/([A-Za-z0-9_-]+\\.php)'#",
            file_get_contents("{$routes}/{$file}"),
            $required,
        );
        array_push($queue, ...$required[1]);
    }

    $all = array_map('basename', glob("{$routes}/*.php"));
    $orphans = array_values(array_diff($all, array_keys($loaded)));
    sort($orphans);

    expect($orphans)->toBe([], 'Route files nothing loads: '.implode(', ', $orphans));
});
