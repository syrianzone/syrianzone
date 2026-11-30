<?php

use App\Mcp\Tools\AuditedTool;
use App\Mcp\Tools\PublicTool;
use Illuminate\Support\Facades\File;
use Laravel\Mcp\Request;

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
