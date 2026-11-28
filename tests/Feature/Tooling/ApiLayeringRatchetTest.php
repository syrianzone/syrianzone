<?php

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API layering ratchets
|--------------------------------------------------------------------------
|
| Two rules from docs/architecture/api-platform-plan.md that the codebase does
| not meet yet. Each keeps an allow-list of today's exceptions in
| tests/Fixtures/ratchets/, and fails in both directions:
|
|   - a new exception fails: fix it instead of adding it;
|   - an exception that is gone fails until it is removed from the list, so
|     the list only ever shrinks.
|
| After removing exceptions, refresh the lists (it never adds new ones):
|
|     UPDATE_RATCHETS=1 vendor/bin/pest tests/Feature/Tooling/ApiLayeringRatchetTest.php
|
*/

const RATCHET_DIR = 'tests/Fixtures/ratchets';

/**
 * Compare the current exceptions with the allow-list, or shrink the list.
 *
 * @param  array<string, int>  $current  exception => weight (1, or a count)
 */
function assertRatchet(string $file, array $current, string $rule): void
{
    $path = base_path(RATCHET_DIR.'/'.$file);
    $allowed = json_decode(File::get($path), true);

    $new = [];
    foreach ($current as $key => $weight) {
        if ($weight > ($allowed[$key] ?? 0)) {
            $new[] = $key.(isset($allowed[$key]) ? " ({$allowed[$key]} → {$weight})" : '');
        }
    }

    expect($new)->toBe([], "{$rule}. New exceptions:\n  ".implode("\n  ", $new));

    $shrunk = [];
    foreach ($allowed as $key => $weight) {
        if (($current[$key] ?? 0) < $weight) {
            $shrunk[$key] = $current[$key] ?? 0;
        }
    }

    if ($shrunk !== [] && getenv('UPDATE_RATCHETS') === '1') {
        $updated = array_filter(array_replace($allowed, $shrunk));
        ksort($updated);
        File::put($path, json_encode($updated, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)."\n");

        return;
    }

    expect($shrunk)->toBe([], "Exceptions fixed since {$file} was written. Shrink it: UPDATE_RATCHETS=1 vendor/bin/pest tests/Feature/Tooling/ApiLayeringRatchetTest.php");
}

it('keeps /api routes out of the web middleware group', function () {
    $current = [];
    foreach (Route::getRoutes() as $route) {
        if (str_starts_with($route->uri(), 'api/') && in_array('web', $route->gatherMiddleware(), true)) {
            $current[implode('|', $route->methods()).' '.$route->uri()] = 1;
        }
    }

    assertRatchet('web-group-api-routes.json', $current,
        'A JSON route in the web group needs browser CSRF, so a Bearer client cannot write to it. Add admin routes to routes/admin.php, other JSON routes to routes/api.php');
});

it('keeps queries and inline validation out of controllers', function () {
    $pattern = '/DB::|::where\(|::query\(\)|->validate\(|Validator::make/';
    $current = [];

    foreach (File::allFiles(app_path('Http/Controllers')) as $file) {
        $count = preg_match_all($pattern, $file->getContents());
        if ($count > 0) {
            $current[str_replace(base_path().'/', '', $file->getPathname())] = $count;
        }
    }

    assertRatchet('controller-queries-and-validation.json', $current,
        'Controllers stay thin: queries belong in a service, validation in the module\'s Rules class');
});
