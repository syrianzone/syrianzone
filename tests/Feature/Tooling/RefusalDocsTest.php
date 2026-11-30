<?php

use App\Exceptions\DomainActionException;
use Illuminate\Support\Facades\File;

/*
|--------------------------------------------------------------------------
| Documented refusals say what the code does
|--------------------------------------------------------------------------
|
| A service states the refusals it can answer with in its docblock:
|
|     @throws PromiseActionException<409> votingClosed, notPending
|
| App\Support\ApiDocs\RefusalToResponse documents that status on every
| endpoint that calls the method. The status lives in the exception's `kind`,
| so it is written by hand; this test calls every named factory and checks it
| really answers that status, so a tag cannot drift from the code.
|
*/

/**
 * Every `@throws Refusal<status> factories` tag under app/, with its file.
 *
 * @return list<array{file: string, class: string, status: int, factories: list<string>}>
 */
function documentedRefusals(): array
{
    $tags = [];

    foreach (File::allFiles(app_path()) as $file) {
        $source = $file->getContents();
        if (! preg_match_all('/^\s*\*\s*@throws\s+\\\\?([\w\\\\]+)<(\d+)>\s+([\w, ]+)$/m', $source, $matches, PREG_SET_ORDER)) {
            continue;
        }

        preg_match('/^namespace ([^;]+);/m', $source, $namespace);
        preg_match_all('/^use ([\w\\\\]+)(?: as (\w+))?;$/m', $source, $uses, PREG_SET_ORDER);
        $imports = [];
        foreach ($uses as $use) {
            $imports[$use[2] ?? class_basename($use[1])] = $use[1];
        }

        foreach ($matches as [, $name, $status, $factories]) {
            $class = str_contains($name, '\\') ? $name : ($imports[$name] ?? ($namespace[1] ?? '').'\\'.$name);
            $tags[] = [
                'file' => $file->getRelativePathname(),
                'class' => ltrim($class, '\\'),
                'status' => (int) $status,
                'factories' => array_map('trim', explode(',', $factories)),
            ];
        }
    }

    return $tags;
}

/**
 * The status a refusal factory answers with, called with placeholder arguments
 * (a factory only builds the exception, so the arguments do not change it).
 */
function refusalStatus(string $class, string $factory): ?int
{
    if (! method_exists($class, $factory)) {
        return null;
    }

    $method = new ReflectionMethod($class, $factory);
    $arguments = array_map(function (ReflectionParameter $parameter) {
        if ($parameter->isDefaultValueAvailable()) {
            return $parameter->getDefaultValue();
        }
        $type = $parameter->getType();

        return match ($type instanceof ReflectionNamedType ? $type->getName() : 'string') {
            'int' => 0, 'float' => 0.0, 'bool' => false, 'array' => [], default => '',
        };
    }, $method->getParameters());

    $refusal = $method->invokeArgs(null, $arguments);

    return $refusal instanceof DomainActionException ? $refusal->httpStatus() : null;
}

it('finds the documented refusals', function () {
    expect(count(documentedRefusals()))->toBeGreaterThan(100);
});

it('documents every refusal with the status its factory answers', function () {
    $wrong = [];

    foreach (documentedRefusals() as $tag) {
        if (! is_subclass_of($tag['class'], DomainActionException::class)) {
            $wrong[] = "{$tag['file']}: {$tag['class']} is not a DomainActionException";

            continue;
        }

        foreach ($tag['factories'] as $factory) {
            $status = refusalStatus($tag['class'], $factory);
            if ($status !== $tag['status']) {
                $wrong[] = "{$tag['file']}: ".class_basename($tag['class'])."::{$factory}() answers ".($status ?? 'nothing').", documented as {$tag['status']}";
            }
        }
    }

    expect($wrong)->toBe([]);
});

it('documents a refusal on the endpoints that call the refusing service', function () {
    $spec = json_decode(File::get(base_path('docs/reference/openapi.json')), true);

    // PromiseVoteService::cast refuses a closed promise with a 409.
    $vote = $spec['paths']['/v1/promises/{number}/vote']['post']['responses']['409'] ?? null;

    expect($vote)->not->toBeNull()
        ->and($vote['content']['application/json']['schema']['required'])->toBe(['message', 'code']);
});
