<?php

// Golden values for rust/src/mcp/json_schema.rs and rust/src/mcp/tool.rs: the JSON of an Illuminate\JsonSchema type
// for each type and each modifier, the tools/list entry of a laravel/mcp tool, and the tools/call result of a text,
// an error and a structured response.
//
// Run from the repository root:
//   docker run --rm --network=none -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/var/www/html -w /var/www/html \
//     sz-php-cli php rust/porting/golden/json_schema.php
// It writes rust/tests/fixtures/golden/json_schema.json. The records:
//   {fn: "to_array", args: [spec], out}       out is json_encode($type->toArray(), UNESCAPED_SLASHES | UNESCAPED_UNICODE)
//   {fn: "tool_to_array", args: [name], out}  out is json_encode($tool->toArray(), UNESCAPED_UNICODE), as tools/list sends it
//   {fn: "to_result", args: [kind, payload], out}  out is the tools/call result, json_encode(.., UNESCAPED_UNICODE)
// A spec is {type, ops: [[method, argument?], ..], properties?: [[name, spec], ..]}. The Rust test builds the same type
// from the spec, and the same three tools by hand (rust/tests/foundation/mcp.rs).

require __DIR__.'/lib.php';

use Illuminate\Contracts\JsonSchema\JsonSchema as JsonSchemaContract;
use Illuminate\JsonSchema\JsonSchemaTypeFactory;
use Illuminate\JsonSchema\Types\Type;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\ToolInvoker;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsOpenWorld;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

$golden = new Golden('json_schema');

// ***** types and modifiers *****

function golden_type(array $spec): Type
{
  $schema = new JsonSchemaTypeFactory;
  $type = match ($spec['type']) {
    'object' => $schema->object(array_column(array_map(fn (array $pair): array => [$pair[0], golden_type($pair[1])], $spec['properties'] ?? []), 1, 0)),
    default => $schema->{$spec['type']}(),
  };

  foreach ($spec['ops'] ?? [] as $op) {
    $type = match ($op[0]) {
      'required' => $type->required(),
      'nullable' => $type->nullable(),
      'unique' => $type->unique(),
      'without_additional_properties' => $type->withoutAdditionalProperties(),
      'items' => $type->items(golden_type($op[1])),
      default => $type->{$op[0]}($op[1]),
    };
  }

  return $type;
}

function spec(string $type, array $ops = [], ?array $properties = null): array
{
  return $properties === null ? ['type' => $type, 'ops' => $ops] : ['type' => $type, 'ops' => $ops, 'properties' => $properties];
}

$specs = [];

// Every type, bare, then with each modifier that all types share.
foreach (['string', 'integer', 'number', 'boolean', 'array', 'object'] as $type) {
  $specs[] = spec($type);
  $specs[] = spec($type, [['required']]);
  $specs[] = spec($type, [['nullable']]);
  $specs[] = spec($type, [['title', 'العنوان']]);
  $specs[] = spec($type, [['description', 'A path like a/b, or دمشق/حلب.']]);
  $specs[] = spec($type, [['nullable'], ['required'], ['description', 'd'], ['title', 't']]);
}

$specs = [...$specs,
  // default
  spec('string', [['default', 'draft']]),
  spec('string', [['default', '']]),
  spec('integer', [['default', 50]]),
  spec('integer', [['default', 0]]),
  spec('number', [['default', 0.5]]),
  spec('number', [['default', 2]]),
  spec('number', [['default', 1.0]]),
  spec('boolean', [['default', true]]),
  spec('boolean', [['default', false]]),
  spec('array', [['default', []]]),
  spec('array', [['default', ['a', 'b']]]),
  spec('object', [['default', ['a' => 1, 'b' => ['c' => null]]]]),
  // enum
  spec('string', [['enum', ['draft', 'published', 'منشور']]]),
  spec('string', [['enum', []]]),
  spec('integer', [['enum', [1, 2, 3]]]),
  spec('number', [['enum', [0.5, 1, 2.0]]]),
  spec('boolean', [['enum', [true]]]),
  spec('string', [['enum', ['a', 'b']], ['nullable']]),
  // min and max
  spec('string', [['min', 1]]),
  spec('string', [['max', 255]]),
  spec('string', [['max', 255], ['min', 0]]),
  spec('integer', [['min', 1]]),
  spec('integer', [['max', 200]]),
  spec('integer', [['min', -5], ['max', 0]]),
  spec('number', [['min', -90]]),
  spec('number', [['max', 90]]),
  spec('number', [['min', 0.5], ['max', 99.75]]),
  spec('number', [['min', 1.0], ['max', 2.0]]),
  spec('array', [['min', 1]]),
  spec('array', [['max', 10]]),
  spec('array', [['min', 1], ['max', 10]]),
  // string only
  spec('string', [['pattern', '^[a-z0-9-]+$']]),
  spec('string', [['format', 'date-time']]),
  spec('string', [['format', 'uri'], ['pattern', '^https://'], ['max', 2048], ['min', 8]]),
  // array only
  spec('array', [['items', spec('string')]]),
  spec('array', [['items', spec('integer', [['min', 1], ['required']])]]),
  spec('array', [['items', spec('string', [['nullable'], ['max', 64]])], ['unique']]),
  spec('array', [['unique']]),
  spec('array', [['items', spec('array', [['items', spec('number')]])]]),
  spec('array', [['items', spec('object', [['without_additional_properties']], [
    ['name', spec('string', [['required'], ['max', 255]])],
    ['arguments', spec('object')],
  ])], ['min', 1], ['max', 10], ['required']]),
  // object only
  spec('object', [['without_additional_properties']]),
  spec('object', [], []),
  spec('object', [], [['a', spec('string')]]),
  spec('object', [], [['a', spec('string', [['required']])]]),
  spec('object', [['required'], ['nullable'], ['description', 'An address.'], ['without_additional_properties']], [
    ['street', spec('string', [['required']])],
    ['city', spec('string', [['nullable']])],
    ['zip', spec('integer', [['required'], ['nullable']])],
    ['geo', spec('object', [['required']], [
      ['lat', spec('number', [['required'], ['min', -90], ['max', 90]])],
      ['lng', spec('number', [['required'], ['min', -180], ['max', 180]])],
      ['label', spec('string')],
    ])],
    ['empty', spec('object', [], [])],
    ['tags', spec('array', [['items', spec('string')], ['default', []]])],
  ]),
  // Every key of one kind at once, set in the reverse of the order that PHP prints.
  spec('string', [['required'], ['nullable'], ['format', 'email'], ['pattern', '@'], ['max', 9], ['min', 3], ['enum', ['a@b']], ['default', 'a@b'], ['description', 'd'], ['title', 't']]),
  spec('integer', [['required'], ['nullable'], ['max', 9], ['min', 3], ['enum', [3, 9]], ['default', 3], ['description', 'd'], ['title', 't']]),
  spec('number', [['required'], ['nullable'], ['max', 9.5], ['min', 3.25], ['enum', [3.25, 9.5]], ['default', 3.25], ['description', 'd'], ['title', 't']]),
  spec('boolean', [['required'], ['nullable'], ['enum', [true, false]], ['default', false], ['description', 'd'], ['title', 't']]),
  spec('array', [['required'], ['nullable'], ['unique'], ['items', spec('string')], ['max', 9], ['min', 3], ['enum', [['a']]], ['default', ['a']], ['description', 'd'], ['title', 't']]),
  spec('object', [['required'], ['nullable'], ['without_additional_properties'], ['enum', [['k' => 'v']]], ['default', ['k' => 'v']], ['description', 'd'], ['title', 't']], [
    ['k', spec('string', [['required']])],
  ]),
  // The property that mcp.md section 3.3 quotes from the live server.
  spec('integer', [['description', 'Maximum number of rows to return.'], ['default', 50], ['min', 1], ['max', 200]]),
];

foreach ($specs as $spec) {
  $golden->add('to_array', [$spec], json_encode(golden_type($spec)->toArray(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
}

// ***** Tool::toArray() *****

$tools = [
  new #[Name('golden-annotated')] #[Title('Golden Annotated')] #[Description('Reads the records of دمشق/حلب. Never writes.')] #[IsReadOnly] #[IsIdempotent] #[IsDestructive(false)] class extends Tool
  {
    public function schema(JsonSchemaContract $schema): array
    {
      return [
        'query' => $schema->string()->description('Free text, for example a/b.')->max(4096)->required(),
        'limit' => $schema->integer()->description('Maximum number of rows to return.')->default(50)->min(1)->max(200),
        'status' => $schema->string()->enum(['draft', 'published'])->nullable(),
      ];
    }

    public function outputSchema(JsonSchemaContract $schema): array
    {
      return [
        'items' => $schema->array()->items($schema->object([
          'id' => $schema->integer()->required(),
          'name' => $schema->string()->required(),
        ]))->required(),
        'total' => $schema->integer()->required(),
      ];
    }
  },
  new #[Name('golden-plain')] #[Title('Golden Plain')] #[Description('No annotation, no argument, no output schema.')] class extends Tool {},
  new #[Name('golden-destructive')] #[Title('Golden Destructive')] #[Description('Deletes one record.')] #[IsDestructive] #[IsOpenWorld] class extends Tool
  {
    public function schema(JsonSchemaContract $schema): array
    {
      return [
        'id' => $schema->integer()->description('Numeric id.')->min(1)->required(),
        'confirm' => $schema->boolean()->description('Pass true to delete.'),
      ];
    }
  },
];

foreach ($tools as $tool) {
  $golden->add('tool_to_array', [$tool->name()], json_encode($tool->toArray(), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
}

// ***** the result of tools/call *****

// ToolInvoker::serializable() and toResponseFactory() are not public: call them from inside the object.
function golden_result(Tool $tool, Response|ResponseFactory $response): array
{
  $invoker = new ToolInvoker;
  $factory = (fn () => $this->toResponseFactory($response))->call($invoker);

  return (fn () => $this->serializable($tool)($factory))->call($invoker);
}

$structured = [
  'ok' => true,
  'id' => 7,
  'name' => 'دمشق',
  'url' => 'https://syrian.zone/a/b',
  'ratio' => 1.0,
  'score' => 0.25,
  'missing' => null,
  'list' => [],
  'rows' => [['id' => 1, 'tags' => ['a', 'b']], ['id' => 2, 'tags' => []]],
  'quote' => 'a "b" \\ c',
];

$responses = [
  ['text', 'plain text'],
  ['text', ''],
  ['text', "سطر أول\nhttps://syrian.zone/a/b \"q\""],
  ['error', 'Crossing with id 9 not found. Call list-crossings-admin to see valid ids.'],
  ['error', 'حقل الحد يجب أن يكون عدداً صحيحاً.'],
  ['structured', $structured],
  ['structured', ['deleted' => true]],
  // An empty PHP array prints [] at every depth. The Rust side must build it as a list, never as an empty map.
  ['structured', ['meta' => [], 'page' => ['filters' => [], 'total' => 0]]],
];

foreach ($responses as [$kind, $payload]) {
  $response = match ($kind) {
    'text' => Response::text($payload),
    'error' => Response::error($payload),
    'structured' => Response::structured($payload),
  };
  $golden->add('to_result', [$kind, $payload], json_encode(golden_result($tools[0], $response), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
}

$golden->write();
