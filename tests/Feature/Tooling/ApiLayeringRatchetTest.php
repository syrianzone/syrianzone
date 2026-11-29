<?php

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API layering ratchets
|--------------------------------------------------------------------------
|
| Rules from docs/architecture/api-platform-plan.md that the codebase does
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

/**
 * The pattern that finds a query or inline validation in controller code:
 * DB::, ->validate(, Validator::make, and any static call on an App\Models
 * class to an Eloquent query method or to one of the models' own scopes
 * (Promise::published(), Place::where(), Official::findOrFail(), ...).
 */
function controllerQueryPattern(): string
{
    $models = collect(File::files(app_path('Models')))
        ->map(fn ($file) => $file->getFilenameWithoutExtension())
        ->all();

    $scopes = collect(File::files(app_path('Models')))
        ->flatMap(fn ($file) => preg_match_all('/function scope([A-Z]\w*)\(/', $file->getContents(), $m) ? $m[1] : [])
        ->map(fn (string $name) => lcfirst($name))
        ->all();

    $builder = [
        'query', 'where\w*', 'orWhere\w*', 'find', 'findOrFail', 'findMany', 'first', 'firstOrFail', 'firstWhere',
        'firstOrCreate', 'firstOrNew', 'updateOrCreate', 'create', 'forceCreate', 'insert', 'insertOrIgnore', 'upsert',
        'destroy', 'all', 'get', 'pluck', 'value', 'count', 'exists', 'doesntExist', 'sum', 'max', 'min', 'avg',
        'with', 'withCount', 'withSum', 'without', 'has', 'whereHas', 'doesntHave', 'orderBy\w*', 'latest', 'oldest',
        'select\w*', 'join', 'leftJoin', 'groupBy', 'having', 'limit', 'take', 'skip', 'offset', 'paginate',
        'simplePaginate', 'cursorPaginate', 'chunk\w*', 'cursor', 'lazy\w*', 'each', 'withTrashed', 'onlyTrashed',
        'lockForUpdate', 'sharedLock', 'increment', 'decrement',
    ];

    $methods = array_merge($builder, array_map('preg_quote', array_unique($scopes)));

    return '/DB::|->validate\(|Validator::make|\b(?:'.implode('|', array_map('preg_quote', $models)).')::(?:'.implode('|', $methods).')\(/';
}

it('counts every common form of controller query', function () {
    $code = <<<'PHP'
        Promise::published()->get();
        GovtOfficial::findOrFail($id);
        Place::with('photos')->orderBy('id')->first();
        Contributor::orderBy('order_column')->get();
        Poll::query()->where('a', 1);
        DB::table('x');
        $request->validate([]);
        Validator::make([], []);
        Promise::timezone();
        Cache::get('key');
        Str::slug('x');
        PHP;

    expect(preg_match_all(controllerQueryPattern(), $code))->toBe(8);
});

it('keeps queries and inline validation out of controllers', function () {
    $pattern = controllerQueryPattern();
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

/**
 * Whether a documented response leaves part of its body untyped: a list whose
 * items are `{}`, or a body that is an empty or property-less object.
 */
function hasUntypedSchema(mixed $node): bool
{
    if (! is_array($node)) {
        return false;
    }

    if (($node['items'] ?? null) === []) {
        return true;
    }

    if (array_key_exists('schema', $node) && in_array($node['schema'], [[], ['type' => 'object']], true)) {
        return true;
    }

    foreach ($node as $value) {
        if (hasUntypedSchema($value)) {
            return true;
        }
    }

    return false;
}

it('documents a type for every public response', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true);
    $current = [];

    foreach ($spec['paths'] as $path => $operations) {
        if (str_contains($path, '/admin/')) {
            continue;
        }

        foreach ($operations as $method => $operation) {
            if (! in_array($method, ['get', 'post', 'put', 'patch', 'delete'], true)) {
                continue;
            }

            $success = array_filter($operation['responses'] ?? [], fn ($code) => str_starts_with((string) $code, '2'), ARRAY_FILTER_USE_KEY);

            if ($success === [] || hasUntypedSchema($success)) {
                $current[strtoupper($method).' '.$path] = 1;
            }
        }
    }

    assertRatchet(
        'untyped-public-responses.json',
        $current,
        'A public response must document its shape: the public docs are generated from the contract (type it, or give the controller a @response)',
    );
});
