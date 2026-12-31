<?php

use App\Mcp\Servers\AdminServer;
use App\Mcp\Tools\AuditedTool;
use App\Mcp\Tools\PublicTool;
use Illuminate\Support\Facades\File;
use Illuminate\Validation\Rules\In;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

/*
|--------------------------------------------------------------------------
| Every MCP tool's schema matches the rules it validates against
|--------------------------------------------------------------------------
|
| An agent only sees a tool's schema(); the tool holds it to inputRules(), which
| come from the module's Rules class (the same source as the HTTP API). A
| field the schema offers but the rules drop, or a field the rules require
| but the schema calls optional, is a contract the agent cannot meet. So the
| schema offers exactly the rules' top-level fields, and marks as required
| exactly those that are `required` (not `sometimes`).
|
| The same holds one level down: a field's type, its allowed values, and the
| keys of a nested object or list item are the rules', so the schema never
| promises a value the rules refuse, or hides one they accept.
|
*/

/**
 * @return list<class-string<AuditedTool|PublicTool>>
 */
function mcpToolClasses(): array
{
    $classes = [];

    foreach (File::allFiles(app_path('Mcp/Tools')) as $file) {
        $class = 'App\\Mcp\\Tools\\'.str_replace(['/', '.php'], ['\\', ''], $file->getRelativePathname());

        if (! class_exists($class) || ! (is_subclass_of($class, AuditedTool::class) || is_subclass_of($class, PublicTool::class))) {
            continue;
        }

        if ((new ReflectionClass($class))->isAbstract()) {
            continue;
        }

        $classes[] = $class;
    }

    sort($classes);

    return $classes;
}

/**
 * Whether a field's rule makes it required in the schema sense: always
 * present, not just present-when-sent.
 */
function ruleIsRequired(mixed $rule): bool
{
    $list = is_string($rule) ? explode('|', $rule) : (is_array($rule) ? $rule : [$rule]);
    $names = array_map(fn ($r) => is_string($r) ? explode(':', $r, 2)[0] : null, $list);

    return in_array('required', $names, true) && ! in_array('sometimes', $names, true);
}

it('finds the MCP tools', function () {
    expect(count(mcpToolClasses()))->toBeGreaterThan(100);
});

it('offers exactly the fields each MCP tool validates, and requires the same ones', function () {
    $drift = [];

    foreach (mcpToolClasses() as $class) {
        /** @var AuditedTool|PublicTool $tool */
        $tool = app($class);
        $schema = $tool->toArray()['inputSchema'];

        $offered = array_keys((array) ($schema['properties'] ?? []));
        $required = $schema['required'] ?? [];

        $rules = $tool->rulesFor(new Request([]));
        $fields = array_values(array_filter(array_keys($rules), fn (string $key) => ! str_contains($key, '.')));
        $mustSend = array_values(array_filter($fields, fn (string $key) => ruleIsRequired($rules[$key])));

        sort($offered);
        sort($fields);
        sort($required);
        sort($mustSend);

        $name = class_basename($class);

        if ($offered !== $fields) {
            $onlySchema = array_values(array_diff($offered, $fields));
            $onlyRules = array_values(array_diff($fields, $offered));
            $drift[] = "{$name}: schema-only [".implode(', ', $onlySchema).'], rules-only ['.implode(', ', $onlyRules).']';
        }

        if ($required !== $mustSend) {
            $drift[] = "{$name}: schema requires [".implode(', ', $required).'], rules require ['.implode(', ', $mustSend).']';
        }
    }

    expect($drift)->toBe([]);
});

/**
 * A field's rule as a list of [name, parameters] pairs. Rule objects are read
 * through their string form where they have one (Rule::in does).
 *
 * @return list<array{0: string, 1: string}>
 */
function ruleParts(mixed $rule): array
{
    $list = is_string($rule) ? explode('|', $rule) : (is_array($rule) ? $rule : [$rule]);
    $parts = [];

    foreach ($list as $item) {
        if ($item instanceof In) {
            $item = (string) $item;
        }

        if (is_string($item)) {
            $parts[] = array_pad(explode(':', $item, 2), 2, '');
        }
    }

    return $parts;
}

/**
 * The JSON types a rule allows, or null when the rule names no type.
 *
 * @return list<string>|null
 */
function ruleJsonTypes(mixed $rule): ?array
{
    $names = array_column(ruleParts($rule), 0);

    return match (true) {
        in_array('integer', $names, true) => ['integer'],
        in_array('numeric', $names, true) => ['number', 'integer'],
        in_array('boolean', $names, true) => ['boolean'],
        in_array('array', $names, true), in_array('list', $names, true) => ['array', 'object'],
        in_array('string', $names, true) => ['string'],
        default => null,
    };
}

/**
 * The values a rule's `in` allows, or null without one.
 *
 * @return list<string>|null
 */
function ruleAllowedValues(mixed $rule): ?array
{
    foreach (ruleParts($rule) as [$name, $parameters]) {
        if ($name === 'in') {
            $values = array_map(fn ($value) => str_replace('""', '"', trim($value, '"')), str_getcsv($parameters, ',', '"', ''));
            sort($values);

            return $values;
        }
    }

    return null;
}

/**
 * A schema property's types, without the `null` a nullable adds.
 *
 * @param  array<string, mixed>  $property
 * @return list<string>
 */
function schemaTypes(array $property): array
{
    return array_values(array_diff((array) ($property['type'] ?? []), ['null']));
}

it('gives each field the type and allowed values its rule does', function () {
    $drift = [];

    foreach (mcpToolClasses() as $class) {
        $tool = app($class);
        $properties = (array) ($tool->toArray()['inputSchema']['properties'] ?? []);
        $rules = $tool->rulesFor(new Request([]));
        $name = class_basename($class);

        foreach ($properties as $field => $property) {
            if (! array_key_exists($field, $rules)) {
                continue;
            }

            $property = (array) $property;
            $allowed = ruleJsonTypes($rules[$field]);
            $declared = schemaTypes($property);

            if ($allowed !== null && $declared !== [] && array_diff($declared, $allowed) !== []) {
                $drift[] = "{$name}.{$field}: schema type [".implode(', ', $declared).'], rule allows ['.implode(', ', $allowed).']';
            }

            $values = ruleAllowedValues($rules[$field]);
            $enum = isset($property['enum']) ? array_map('strval', $property['enum']) : null;

            if ($enum !== null) {
                sort($enum);
            }

            if ($enum !== $values && ($enum !== null || $values !== null)) {
                $drift[] = "{$name}.{$field}: schema enum ".json_encode($enum, JSON_UNESCAPED_UNICODE).', rule allows '.json_encode($values, JSON_UNESCAPED_UNICODE);
            }
        }
    }

    expect($drift)->toBe([]);
});

it('offers exactly the nested keys the rules define', function () {
    $drift = [];

    foreach (mcpToolClasses() as $class) {
        $tool = app($class);
        $properties = (array) ($tool->toArray()['inputSchema']['properties'] ?? []);
        $name = class_basename($class);

        // `parent.key` describes an object, `parent.*.key` each item of a list.
        $nested = [];
        foreach (array_keys($tool->rulesFor(new Request([]))) as $key) {
            if (preg_match('/^([^.]+)\.(\*\.)?([^.*]+)$/', $key, $match)) {
                $nested[$match[1]][$match[2] === '' ? 'object' : 'items'][] = $match[3];
            }
        }

        foreach ($nested as $field => $shapes) {
            foreach ($shapes as $shape => $keys) {
                $property = (array) ($properties[$field] ?? []);
                $node = $shape === 'object' ? $property : (array) ($property['items'] ?? []);
                $offered = array_keys((array) ($node['properties'] ?? []));

                sort($offered);
                sort($keys);

                if ($offered !== $keys) {
                    $drift[] = "{$name}.{$field} ({$shape}): schema keys [".implode(', ', $offered).'], rules keys ['.implode(', ', $keys).']';
                }
            }
        }
    }

    expect($drift)->toBe([]);
});

/**
 * Every tool the admin server can reach, catalogue tools included.
 *
 * @return list<Tool>
 */
function adminServerTools(): array
{
    $configured = (new ReflectionProperty(AdminServer::class, 'tools'))->getDefaultValue();

    return collect($configured)->flatten()->map(fn (string $class) => app($class))->all();
}

it('audits every tool on the admin server and gates each by a capability', function () {
    $unaudited = [];
    $ungated = [];
    $ambiguous = [];

    foreach (adminServerTools() as $tool) {
        if (! $tool instanceof AuditedTool) {
            $unaudited[] = $tool::class;

            continue;
        }

        $declares = fn (string $property) => (new ReflectionProperty($tool, $property))->getValue($tool);
        $permissions = $declares('permissions');
        $anyPermissions = $declares('anyPermissions');

        if ($permissions === [] && $anyPermissions === []) {
            $ungated[] = $tool::class;
        }

        if ($permissions !== [] && $anyPermissions !== []) {
            $ambiguous[] = $tool::class;
        }
    }

    expect(count(adminServerTools()))->toBeGreaterThan(100)
        ->and($unaudited)->toBe([])
        ->and($ungated)->toBe([])
        ->and($ambiguous)->toBe([]);
});

it('cannot have its gate replaced by a subclass', function () {
    foreach (['shouldRegister', 'authorize', 'handle'] as $method) {
        expect((new ReflectionMethod(AuditedTool::class, $method))->isFinal())->toBeTrue("AuditedTool::{$method}() must stay final");
    }
});

it('states for every admin tool whether it only reads or can destroy', function () {
    $unmarked = [];

    foreach (adminServerTools() as $tool) {
        $reflection = new ReflectionClass($tool);

        if ($reflection->getAttributes(IsReadOnly::class) === [] && $reflection->getAttributes(IsDestructive::class) === []) {
            $unmarked[] = $tool::class;
        }
    }

    expect($unmarked)->toBe([]);
});

it('asks for confirm on every permanent delete, remove, or discard tool', function () {
    $unconfirmed = [];

    foreach (adminServerTools() as $tool) {
        $name = $tool->name();
        $isPermanent = str_starts_with($name, 'delete-')
            || str_starts_with($name, 'remove-')
            || str_starts_with($name, 'discard-');

        // The one delete that can be undone, with restore-gov-app.
        if (! $isPermanent || $name === 'delete-gov-app') {
            continue;
        }

        $confirmsDeletion = (new ReflectionProperty($tool, 'confirmsDeletion'))->getValue($tool);
        $schema = $tool->toArray()['inputSchema'];

        if (! $confirmsDeletion || ! isset($schema['properties']['confirm']) || ! in_array('confirm', $schema['required'] ?? [], true)) {
            $unconfirmed[] = $name;
        }
    }

    expect($unconfirmed)->toBe([]);
});
