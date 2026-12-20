<?php

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use PhpParser\Node\Arg;
use PhpParser\Node\Expr;
use PhpParser\Node\Expr\MethodCall;
use PhpParser\Node\Expr\PropertyFetch;
use PhpParser\Node\Expr\StaticCall;
use PhpParser\Node\Expr\Variable;
use PhpParser\Node\Identifier;
use PhpParser\Node\Name;
use PhpParser\Node\Stmt\ClassMethod;
use PhpParser\Node\Stmt\Return_;
use PhpParser\NodeFinder;
use PhpParser\ParserFactory;

/*
|--------------------------------------------------------------------------
| API layering rules
|--------------------------------------------------------------------------
|
| Rules from docs/architecture/api-platform-plan.md, held with no exceptions
| (they started as shrinking allow-lists; every list reached zero):
|
|   - no JSON route in the web middleware group;
|   - every API route is named and under /api/v1 (one path per endpoint);
|   - controllers and MCP tools hold no queries and no inline rules;
|   - every public response documents its shape.
|
*/

it('keeps /api routes out of the web middleware group', function () {
    $current = [];
    foreach (Route::getRoutes() as $route) {
        if (str_starts_with($route->uri(), 'api/') && in_array('web', $route->gatherMiddleware(), true)) {
            $current[implode('|', $route->methods()).' '.$route->uri()] = 1;
        }
    }

    // No ratchet, no exceptions.
    expect(array_keys($current))->toBe([], 'A JSON route in the web group needs browser CSRF, so a Bearer client cannot write to it. Add admin routes to routes/admin.php, other JSON routes to routes/api.php');
});

it('serves every API route once, named, under /api/v1', function () {
    // One path per endpoint. An alias (a second URL or a second verb for the
    // same action) is unnamed by convention, so an unnamed route is one; so
    // is anything under /api outside /api/v1. No exceptions.
    $current = [];

    foreach (Route::getRoutes() as $route) {
        $uri = $route->uri();
        if (! str_starts_with($uri, 'api/')) {
            continue;
        }

        if ($route->getName() === null || ! str_starts_with($uri, 'api/v1/')) {
            $current[] = implode('|', $route->methods()).' '.$uri;
        }
    }

    expect($current)->toBe([], 'Add the route under /api/v1 with a name; move callers to it instead of keeping an alias');
});

/**
 * The pattern that finds a query in controller code: DB::, and any static call
 * on an App\Models class to an Eloquent query method or to one of the models'
 * own scopes (Promise::published(), Place::where(), Official::findOrFail(), ...).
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

    return '/DB::|\b(?:'.implode('|', array_map('preg_quote', $models)).')::(?:'.implode('|', $methods).')\(/';
}

/**
 * How many validation calls in some PHP code take rules that are not the
 * module's Rules class: a `->validate(...)` or `Validator::make(input, rules)`
 * whose rules expression, as a whole, is anything but one call on the Rules
 * class (`$this->rules->official()`, `$rules->tenure()`, `PlaceRules::store()`).
 * An inline array counts, and so does a Rules call combined with inline rules
 * (`$rules->store() + ['extra' => 'required']`). Parsed, not matched, so the
 * input argument's own commas and brackets cannot confuse it.
 */
function inlineValidationCount(string $code): int
{
    $parser = (new ParserFactory)->createForHostVersion();
    $ast = $parser->parse(str_starts_with(ltrim($code), '<?php') ? $code : "<?php\n".$code) ?? [];

    $fromRules = function (Expr $rules): bool {
        if ($rules instanceof StaticCall) {
            return $rules->class instanceof Name && str_ends_with($rules->class->getLast(), 'Rules');
        }
        if (! $rules instanceof MethodCall) {
            return false;
        }
        $on = $rules->var;

        return ($on instanceof Variable && $on->name === 'rules')
            || ($on instanceof PropertyFetch && $on->var instanceof Variable
                && $on->var->name === 'this' && $on->name instanceof Identifier && $on->name->toString() === 'rules');
    };

    $count = 0;
    foreach ((new NodeFinder)->find($ast, fn ($node) => $node instanceof MethodCall || $node instanceof StaticCall) as $call) {
        $name = $call->name instanceof Identifier ? $call->name->toString() : null;
        $rules = null;
        if ($call instanceof MethodCall && $name === 'validate') {
            $rules = $call->args[0] ?? null;
        } elseif ($call instanceof StaticCall && $name === 'make'
            && $call->class instanceof Name && $call->class->getLast() === 'Validator') {
            $rules = $call->args[1] ?? null;
        } else {
            continue;
        }

        if (! $rules instanceof Arg || ! $fromRules($rules->value)) {
            $count++;
        }
    }

    return $count;
}

/** Queries plus inline validation in some controller code. */
function controllerQueryCount(string $code): int
{
    return preg_match_all(controllerQueryPattern(), $code) + inlineValidationCount($code);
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

    expect(controllerQueryCount($code))->toBe(8);
});

it('tells validation with the Rules class from inline rules', function () {
    $code = <<<'PHP'
        $request->validate($this->rules->official(), $this->rules->messages());
        $request->validate(PlaceRules::store());
        Validator::make($input, $rules->tenure());
        Validator::make($request->only(['name', 'category']), $rules->store());
        $request->validate($rules->store() + ['extra' => 'required']);
        $request->validate(['reason' => RejectionReason::rules()]);
        $request->validate($localRules);
        PHP;

    // The first four take the Rules class as a whole. The last three add or
    // write rules in the controller.
    expect(inlineValidationCount($code))->toBe(3);
});

it('keeps queries and inline validation out of controllers', function () {
    $current = [];

    foreach (File::allFiles(app_path('Http/Controllers')) as $file) {
        $count = controllerQueryCount($file->getContents());
        if ($count > 0) {
            $current[str_replace(base_path().'/', '', $file->getPathname())] = $count;
        }
    }

    // Every controller is thin: no ratchet, no exceptions.
    expect($current)->toBe([], 'Controllers stay thin: queries belong in a service, validation in the module\'s Rules class (a static call on an *Rules class, or a call on $rules / $this->rules, as the whole rules argument)');
});

/**
 * What keeps an MCP tool from being thin: queries, any validate() or
 * Validator::make() call of its own (a tool validates through
 * ValidatesToolInput::validated()), and an inputRules() method that returns anything but
 * one call on the module's Rules class (`PhonebookRules::storeEntry()`,
 * `app(PollRules::class)->poll()`, `$this->rules->store()`) or `[]`.
 *
 * @return list<string>
 */
function mcpToolViolations(string $code): array
{
    $found = [];

    if (preg_match_all(controllerQueryPattern(), $code, $m) > 0) {
        foreach ($m[0] as $query) {
            $found[] = 'query: '.trim($query);
        }
    }

    $ast = (new ParserFactory)->createForHostVersion()->parse($code) ?? [];
    $finder = new NodeFinder;

    foreach ($finder->find($ast, fn ($node) => $node instanceof MethodCall || $node instanceof StaticCall) as $call) {
        $name = $call->name instanceof Identifier ? $call->name->toString() : null;
        if ($call instanceof MethodCall && $name === 'validate') {
            $found[] = 'validates inline (use $this->validated($request))';
        }
        if ($call instanceof StaticCall && $name === 'make' && $call->class instanceof Name && $call->class->getLast() === 'Validator') {
            $found[] = 'Validator::make (use $this->validated($request))';
        }
    }

    $isRulesCall = function (?Expr $expr): bool {
        if ($expr instanceof Expr\Array_ && $expr->items === []) {
            return true;
        }
        if ($expr instanceof StaticCall) {
            return $expr->class instanceof Name && str_ends_with($expr->class->getLast(), 'Rules');
        }
        if (! $expr instanceof MethodCall) {
            return false;
        }
        $on = $expr->var;
        if ($on instanceof Variable && $on->name === 'rules') {
            return true;
        }
        if ($on instanceof PropertyFetch && $on->var instanceof Variable && $on->var->name === 'this'
            && $on->name instanceof Identifier && $on->name->toString() === 'rules') {
            return true;
        }

        // app(SomeRules::class)->method()
        return $on instanceof Expr\FuncCall && $on->name instanceof Name && $on->name->toString() === 'app'
            && ($on->args[0] ?? null) instanceof Arg
            && $on->args[0]->value instanceof Expr\ClassConstFetch
            && $on->args[0]->value->class instanceof Name
            && str_ends_with($on->args[0]->value->class->getLast(), 'Rules');
    };

    foreach ($finder->find($ast, fn ($node) => $node instanceof ClassMethod && $node->name->toString() === 'inputRules') as $method) {
        foreach ($finder->findInstanceOf($method->stmts ?? [], Return_::class) as $return) {
            if (! $isRulesCall($return->expr)) {
                $found[] = 'inputRules() must return one call on the module\'s Rules class';
            }
        }
    }

    return $found;
}

it('keeps queries and inline validation out of MCP tools', function () {
    $current = [];

    foreach (File::allFiles(app_path('Mcp/Tools')) as $file) {
        // The one place that validates: the shared input trait.
        if ($file->getRelativePathname() === 'Concerns/ValidatesToolInput.php') {
            continue;
        }

        foreach (mcpToolViolations($file->getContents()) as $violation) {
            $current[] = $file->getRelativePathname().': '.$violation;
        }
    }

    // Every MCP tool is thin: no ratchet, no exceptions.
    expect($current)->toBe([], 'MCP tools stay thin: queries belong in the module service, rules in its Rules class (returned from inputRules(), checked by ValidatesToolInput::validated())');
});

it('tells a thin MCP tool from a thick one', function () {
    $thin = <<<'PHP'
<?php
class T {
    protected function inputRules(Request $request): array { return PhonebookRules::storeEntry(); }
    protected function run(Request $request, AgentContext $c) { $data = $this->validated($request); return $this->service->create($data); }
}
PHP;
    $instance = <<<'PHP'
<?php
class T { protected function inputRules(Request $request): array { return app(PollRules::class)->poll(); } }
PHP;
    $thick = <<<'PHP'
<?php
class T {
    protected function inputRules(Request $request): array { return ['id' => 'required', ...PhonebookRules::storeEntry()]; }
    protected function run(Request $request, AgentContext $c) {
        $request->validate(['x' => 'required']);
        return PhonebookEntry::where('id', 1)->first();
    }
}
PHP;

    expect(mcpToolViolations($thin))->toBe([])
        ->and(mcpToolViolations($instance))->toBe([])
        ->and(count(mcpToolViolations($thick)))->toBe(3);
});

/**
 * Whether a schema leaves any part untyped, walking it as a schema: object
 * properties, `additionalProperties`, array `items`, `anyOf`/`oneOf`/`allOf`
 * branches, and local `$ref`s into `components`, each followed once.
 *
 * Untyped means: an empty schema (`{}`), an object with neither properties
 * nor a typed `additionalProperties`, or an array without typed `items`.
 *
 * An object marked `x-free-form: true` with a description is open on purpose
 * (App\Support\ApiDocs\FreeFormJson: a widget's own settings, a GeoJSON
 * feature's properties), not untyped. The mark is only honoured on an object.
 *
 * @param  array<string, mixed>  $spec
 * @param  array<string, true>  $seen  refs already followed
 */
function hasUntypedSchema(mixed $schema, array $spec, array &$seen = []): bool
{
    if (! is_array($schema) || $schema === []) {
        return true;
    }

    if (($schema['x-free-form'] ?? false) === true) {
        return ! in_array('object', (array) ($schema['type'] ?? []), true) || trim((string) ($schema['description'] ?? '')) === '';
    }

    if (isset($schema['$ref'])) {
        if (isset($seen[$schema['$ref']])) {
            return false;
        }
        $seen[$schema['$ref']] = true;

        // Resolved in the spec that was passed in, not the committed one.
        $target = array_reduce(
            explode('/', substr($schema['$ref'], 2)),
            fn (mixed $at, string $key) => is_array($at) ? ($at[$key] ?? null) : null,
            $spec,
        );

        return hasUntypedSchema($target, $spec, $seen);
    }

    foreach (['anyOf', 'oneOf', 'allOf'] as $keyword) {
        if (isset($schema[$keyword])) {
            foreach ($schema[$keyword] as $branch) {
                if (hasUntypedSchema($branch, $spec, $seen)) {
                    return true;
                }
            }

            return false;
        }
    }

    $types = (array) ($schema['type'] ?? []);

    if (in_array('array', $types, true) || array_key_exists('items', $schema) || array_key_exists('prefixItems', $schema)) {
        if (isset($schema['prefixItems'])) {
            foreach ($schema['prefixItems'] as $item) {
                if (hasUntypedSchema($item, $spec, $seen)) {
                    return true;
                }
            }

            return false;
        }

        return hasUntypedSchema($schema['items'] ?? [], $spec, $seen);
    }

    if (in_array('object', $types, true) || array_key_exists('properties', $schema) || array_key_exists('additionalProperties', $schema)) {
        $properties = $schema['properties'] ?? [];
        $additional = $schema['additionalProperties'] ?? null;

        if ($properties === [] && ! is_array($additional)) {
            return true;
        }

        foreach ($properties as $property) {
            if (hasUntypedSchema($property, $spec, $seen)) {
                return true;
            }
        }

        return is_array($additional) && hasUntypedSchema($additional, $spec, $seen);
    }

    // A scalar, an enum or a const: typed.
    return $types === [] && ! isset($schema['enum']) && ! array_key_exists('const', $schema);
}

/**
 * Whether any success response of an operation documents an untyped body.
 *
 * @param  array<string, mixed>  $responses
 * @param  array<string, mixed>  $spec
 */
function hasUntypedResponse(array $responses, array $spec): bool
{
    foreach ($responses as $response) {
        $response = contractResolve($response);

        if (! isset($response['content'])) {
            continue;
        }

        foreach ($response['content'] as $media) {
            $seen = [];
            if (hasUntypedSchema($media['schema'] ?? [], $spec, $seen)) {
                return true;
            }
        }
    }

    return false;
}

it('finds every way a schema can be untyped', function (array $schema, bool $untyped) {
    $seen = [];

    expect(hasUntypedSchema($schema, contractSpec(), $seen))->toBe($untyped);
})->with([
    'an empty schema' => [[], true],
    'a typed scalar' => [['type' => 'string'], false],
    'an enum' => [['enum' => ['a', 'b']], false],
    'an object with no properties' => [['type' => 'object'], true],
    'an object whose map values are untyped' => [['type' => 'object', 'additionalProperties' => []], true],
    'a typed map' => [['type' => 'object', 'additionalProperties' => ['type' => 'integer']], false],
    'an untyped nested property' => [['type' => 'object', 'properties' => ['a' => ['type' => 'object', 'additionalProperties' => []]]], true],
    'an array with untyped items' => [['type' => 'array', 'items' => []], true],
    'an array of untyped objects' => [['type' => 'array', 'items' => ['type' => 'object']], true],
    'a typed tuple' => [['type' => 'array', 'prefixItems' => [['type' => 'number'], ['type' => 'number']]], false],
    'an untyped anyOf branch' => [['anyOf' => [['type' => 'string'], []]], true],
    'a free-form object, marked and described' => [['type' => 'object', 'description' => 'Its author\'s keys.', 'x-free-form' => true], false],
    'a free-form mark with no description' => [['type' => 'object', 'x-free-form' => true], true],
    'a free-form mark on a non-object' => [['type' => 'array', 'description' => 'x', 'x-free-form' => true], true],
    'a fully typed object' => [['type' => 'object', 'properties' => ['a' => ['type' => 'string'], 'b' => ['type' => 'array', 'items' => ['type' => 'integer']]]], false],
]);

it('follows $ref into the shared component schemas', function () {
    // A component with an untyped part makes any response that points at it untyped.
    $spec = ['components' => ['schemas' => [
        'Loose' => ['type' => 'object', 'properties' => ['settings' => ['type' => 'object']]],
        'Typed' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
    ]]];

    $seen = [];
    expect(hasUntypedSchema(['$ref' => '#/components/schemas/Loose'], $spec, $seen))->toBeTrue();

    $seen = [];
    expect(hasUntypedSchema(['$ref' => '#/components/schemas/Typed'], $spec, $seen))->toBeFalse();
});

it('documents a type for every API response', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true);
    $current = [];

    foreach ($spec['paths'] as $path => $operations) {
        foreach ($operations as $method => $operation) {
            if (! in_array($method, ['get', 'post', 'put', 'patch', 'delete'], true)) {
                continue;
            }

            $success = array_filter($operation['responses'] ?? [], fn ($code) => str_starts_with((string) $code, '2'), ARRAY_FILTER_USE_KEY);

            if ($success === [] || hasUntypedResponse($success, $spec)) {
                $current[strtoupper($method).' '.$path] = 1;
            }
        }
    }

    // Every API response (public and admin) is typed: no ratchet, no exceptions.
    expect(array_keys($current))->toBe([], 'Every API response must document its shape: the contract is generated from the code. Type it at the source (an exact @return shape on the service), or mark a value that is open by design with App\\Support\\ApiDocs\\FreeFormJson');
});

it('wraps every 2xx JSON response in the standard data envelope except documented raw endpoints', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true, flags: JSON_THROW_ON_ERROR);

    // Explicitly documented raw JSON endpoints (GeoJSON FeatureCollections,
    // Pusher/Reverb broadcast auth, and legacy admin transit endpoints).
    $rawAllowed = [
        'GET /v1/places/map',
        'GET /v1/hotels/map',
        'GET /v1/admin/routes/{id}/geojson',
        'POST /v1/guesswho/broadcasting/auth',
        'GET /v1/metrics',
        // Legacy admin transit routes pending envelope migration:
        'PATCH /v1/admin/routes/{id}/status',
        'POST /v1/admin/routes/import-publish',
    ];

    $resolve = function (array $schema) use ($spec): array {
        while (isset($schema['$ref'])) {
            $schema = array_reduce(
                explode('/', substr($schema['$ref'], 2)),
                fn (mixed $at, string $key) => is_array($at) ? ($at[$key] ?? []) : [],
                $spec,
            );
        }

        return is_array($schema) ? $schema : [];
    };

    $offending = [];

    foreach ($spec['paths'] as $path => $operations) {
        foreach ($operations as $method => $operation) {
            if (! in_array($method, ['get', 'post', 'put', 'patch', 'delete'], true)) {
                continue;
            }

            $key = strtoupper($method).' '.$path;
            if (in_array($key, $rawAllowed, true)) {
                continue;
            }

            foreach ($operation['responses'] ?? [] as $code => $response) {
                if (! str_starts_with((string) $code, '2')) {
                    continue;
                }

                $response = $resolve($response);
                $schema = $response['content']['application/json']['schema'] ?? null;
                if (! is_array($schema)) {
                    continue;
                }

                $schema = $resolve($schema);
                if (! array_key_exists('data', $schema['properties'] ?? [])) {
                    $offending[] = "{$key} ({$code})";
                }
            }
        }
    }

    expect($offending)->toBe([], 'Every 2xx JSON response must return the standard {data, included?, meta?} envelope via App\\Http\\Responses\\Envelope');
});

it('keeps every mobile-subscribed operationId present in docs/reference/openapi.json', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true, flags: JSON_THROW_ON_ERROR);

    $operationIds = [];
    foreach ($spec['paths'] as $operations) {
        foreach ($operations as $method => $operation) {
            if (in_array($method, ['get', 'post', 'put', 'patch', 'delete'], true) && isset($operation['operationId'])) {
                $operationIds[$operation['operationId']] = true;
            }
        }
    }

    $missing = [];

    $androidFile = base_path('mobile/android/api/operations.txt');
    if (File::exists($androidFile)) {
        foreach (preg_split('/\R/', File::get($androidFile)) ?: [] as $line) {
            $op = trim($line);
            if ($op === '' || str_starts_with($op, '#')) {
                continue;
            }
            if (! isset($operationIds[$op])) {
                $missing[] = "android: {$op}";
            }
        }
    }

    $iosFile = base_path('mobile/ios/openapi-generator-config.yaml');
    if (File::exists($iosFile)) {
        $inOperations = false;
        foreach (preg_split('/\R/', File::get($iosFile)) ?: [] as $line) {
            if (preg_match('/^\s*operations:\s*$/', $line)) {
                $inOperations = true;

                continue;
            }
            if ($inOperations) {
                if (preg_match('/^\s*-\s*([A-Za-z0-9._-]+)\s*$/', $line, $m)) {
                    if (! isset($operationIds[$m[1]])) {
                        $missing[] = "ios: {$m[1]}";
                    }
                } elseif (trim($line) !== '' && ! str_starts_with(trim($line), '#')) {
                    $inOperations = false;
                }
            }
        }
    }

    expect($missing)->toBe([], 'Mobile apps subscribe to these operationIds; renaming or removing them breaks Android/iOS client generation');
});
