<?php

use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;

/*
|--------------------------------------------------------------------------
| The OpenAPI contract, checked against real responses
|--------------------------------------------------------------------------
|
| Required from Pest.php. docs/reference/openapi.json is generated from the
| code by Scramble, which infers response shapes statically and can be
| wrong. These helpers validate a real response body against the schema the
| spec documents for that operation, so a wrong or missing schema fails a
| test instead of reaching the public docs.
|
| The validator covers the JSON Schema keywords Scramble emits: $ref, type,
| enum, properties, additionalProperties, required, items, anyOf, oneOf,
| allOf. Other keywords
| (formats, lengths, patterns) are ignored, since they describe values the
| request rules already check.
|
*/

/** The spec, decoded once per process. */
function contractSpec(): array
{
    static $spec = null;

    return $spec ??= json_decode(File::get(base_path('docs/reference/openapi.json')), true, flags: JSON_THROW_ON_ERROR);
}

/**
 * The documented JSON body schema for one operation's response.
 *
 * @param  string  $path  the spec path, e.g. "/v1/promises/{number}/vote"
 */
function contractResponseSchema(string $method, string $path, int $status = 200): array
{
    $operation = contractSpec()['paths'][$path][strtolower($method)]
        ?? throw new InvalidArgumentException("The spec has no operation {$method} {$path}.");

    $response = $operation['responses'][(string) $status]
        ?? throw new InvalidArgumentException("{$method} {$path} documents no {$status} response.");

    return contractResolve($response)['content']['application/json']['schema']
        ?? throw new InvalidArgumentException("{$method} {$path} {$status} documents no JSON body.");
}

/** Follow a local "#/components/..." reference. */
function contractResolve(array $node): array
{
    while (isset($node['$ref'])) {
        $node = array_reduce(
            explode('/', substr($node['$ref'], 2)),
            fn (array $at, string $key) => $at[$key] ?? throw new InvalidArgumentException("Dangling \$ref {$node['$ref']}."),
            contractSpec(),
        );
    }

    return $node;
}

/**
 * Every place a value breaks a schema, as "path: problem" lines.
 *
 * @return list<string>
 */
function contractViolations(mixed $value, array $schema, string $at = '$'): array
{
    $schema = contractResolve($schema);

    $violations = [];

    if (isset($schema['anyOf'])) {
        $matches = count(array_filter($schema['anyOf'], fn (array $branch) => contractViolations($value, $branch, $at) === []));

        if ($matches === 0) {
            $violations[] = "{$at}: matches none of the anyOf branches";
        }
    }

    if (isset($schema['oneOf'])) {
        $matches = count(array_filter($schema['oneOf'], fn (array $branch) => contractViolations($value, $branch, $at) === []));

        if ($matches !== 1) {
            $violations[] = "{$at}: matches {$matches} of the oneOf branches, not exactly one";
        }
    }

    foreach ($schema['allOf'] ?? [] as $branch) {
        array_push($violations, ...contractViolations($value, $branch, $at));
    }

    if (isset($schema['enum']) && ! in_array($value, $schema['enum'], true)) {
        $violations[] = "{$at}: ".json_encode($value).' is not one of '.json_encode($schema['enum']);
    }

    if (isset($schema['type'])) {
        $types = (array) $schema['type'];
        $actual = contractJsonType($value);

        $matches = in_array($actual, $types, true)
            || ($actual === 'integer' && in_array('number', $types, true));

        if (! $matches) {
            return [...$violations, "{$at}: is {$actual}, documented as ".implode('|', $types)];
        }
    }

    if (contractJsonType($value) === 'object') {
        // A response is decoded with objects as stdClass (assertMatchesContract),
        // so `{}` and `[]` stay distinct; a hand-built PHP map works too.
        $value = (array) $value;

        foreach ($schema['required'] ?? [] as $key) {
            if (! array_key_exists($key, $value)) {
                $violations[] = "{$at}: missing required key \"{$key}\"";
            }
        }

        $properties = $schema['properties'] ?? [];

        foreach ($value as $key => $item) {
            if (array_key_exists($key, $properties)) {
                array_push($violations, ...contractViolations($item, $properties[$key], "{$at}.{$key}"));
            } elseif (($schema['additionalProperties'] ?? true) === false) {
                $violations[] = "{$at}: undocumented key \"{$key}\"";
            } elseif (is_array($schema['additionalProperties'] ?? null)) {
                array_push($violations, ...contractViolations($item, $schema['additionalProperties'], "{$at}.{$key}"));
            }
        }
    }

    if (is_array($value) && array_is_list($value) && isset($schema['items']) && $schema['items'] !== []) {
        foreach ($value as $i => $item) {
            array_push($violations, ...contractViolations($item, $schema['items'], "{$at}[{$i}]"));
        }
    }

    return $violations;
}

function contractJsonType(mixed $value): string
{
    return match (true) {
        $value === null => 'null',
        is_bool($value) => 'boolean',
        is_int($value), is_float($value) && floor($value) === $value => 'integer',
        is_float($value) => 'number',
        is_string($value) => 'string',
        $value instanceof stdClass => 'object',
        // A PHP list is a JSON array, the empty one included: a JSON object
        // arrives here as stdClass, never as an empty PHP array.
        is_array($value) && array_is_list($value) => 'array',
        default => 'object',
    };
}

/**
 * Assert a response's body is what the spec documents for the operation.
 *
 * @param  string  $path  the spec path template, e.g. "/v1/govtcvs/{slug}"
 */
function assertMatchesContract(TestResponse $response, string $method, string $path): void
{
    $schema = contractResponseSchema($method, $path, $response->status());
    // Objects decode as stdClass, so an empty object (`{}`) is not mistaken
    // for an empty list (`[]`): the two are different contracts.
    $violations = contractViolations(json_decode((string) $response->getContent(), false, flags: JSON_THROW_ON_ERROR), $schema);

    expect($violations)->toBe([], "{$method} {$path} breaks its documented schema:\n".implode("\n", $violations));
}
