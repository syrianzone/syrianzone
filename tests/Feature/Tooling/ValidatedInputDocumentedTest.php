<?php

use Illuminate\Routing\Route as RoutingRoute;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use PhpParser\Node;
use PhpParser\Node\Expr\MethodCall;
use PhpParser\Node\Expr\StaticCall;
use PhpParser\Node\Identifier;
use PhpParser\Node\Name;
use PhpParser\NodeFinder;
use PhpParser\ParserFactory;

/*
|--------------------------------------------------------------------------
| Every validated /v1 input is in the contract
|--------------------------------------------------------------------------
|
| Scramble documents a request by evaluating the rules expression the
| controller hands to validate(). When it cannot evaluate it (a rules method
| taking a value it cannot know, such as an untyped route parameter), it
| does not fail: the request body silently disappears from the spec. So
| every endpoint whose controller method validates must document its input,
| as a request body or as query parameters.
|
*/

/**
 * Whether the method's own code calls validate() or Validator::make().
 */
function methodValidates(ReflectionMethod $method): bool
{
    $file = $method->getFileName();
    if ($file === false) {
        return false;
    }

    $lines = array_slice(file($file), $method->getStartLine() - 1, $method->getEndLine() - $method->getStartLine() + 1);
    $ast = (new ParserFactory)->createForHostVersion()->parse("<?php class X {\n".implode('', $lines)."\n}");

    return (new NodeFinder)->findFirst($ast ?? [], function (Node $node): bool {
        if ($node instanceof MethodCall && $node->name instanceof Identifier) {
            return $node->name->toString() === 'validate';
        }

        return $node instanceof StaticCall
            && $node->class instanceof Name
            && $node->class->getLast() === 'Validator'
            && $node->name instanceof Identifier
            && $node->name->toString() === 'make';
    }) !== null;
}

it('documents the input of every endpoint that validates it', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true);

    $missing = [];
    $checked = 0;

    /** @var RoutingRoute $route */
    foreach (Route::getRoutes() as $route) {
        if (! str_starts_with($route->uri(), 'api/v1/')) {
            continue;
        }

        $action = $route->getActionName();
        if (! str_contains($action, '@')) {
            continue;
        }

        [$class, $methodName] = explode('@', $action);
        if (! method_exists($class, $methodName)) {
            continue;
        }

        $method = new ReflectionMethod($class, $methodName);
        if (! methodValidates($method)) {
            continue;
        }

        $path = '/'.substr($route->uri(), strlen('api/'));
        foreach (array_diff($route->methods(), ['HEAD']) as $verb) {
            $operation = $spec['paths'][$path][strtolower($verb)] ?? null;
            if ($operation === null) {
                continue;
            }

            $checked++;
            $documented = isset($operation['requestBody'])
                || collect($operation['parameters'] ?? [])->contains(fn (array $p) => ($p['in'] ?? null) === 'query');

            if (! $documented) {
                $missing[] = "{$verb} {$path} ({$class}@{$methodName})";
            }
        }
    }

    expect($checked)->toBeGreaterThan(50)
        ->and($missing)->toBe([]);
});

/**
 * Paths to every schema in the spec that is typed integer but lists a
 * non-integer enum value.
 *
 * @return list<string>
 */
function integerSchemasWithStringEnums(mixed $node, string $path = ''): array
{
    if (! is_array($node)) {
        return [];
    }

    $found = [];
    $types = (array) ($node['type'] ?? []);
    if (in_array('integer', $types, true) && isset($node['enum'])) {
        foreach ($node['enum'] as $value) {
            if ($value !== null && ! is_int($value)) {
                $found[] = $path;
                break;
            }
        }
    }

    foreach ($node as $key => $child) {
        array_push($found, ...integerSchemasWithStringEnums($child, "{$path}/{$key}"));
    }

    return $found;
}

it('documents the allowed values of an integer field as integers', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true);

    // `integer|in:1,2` must read as numbers: a string enum on an integer
    // schema admits no value at all (see App\Support\ApiDocs\IntegerEnumRule).
    expect(integerSchemasWithStringEnums($spec))->toBe([]);
});
