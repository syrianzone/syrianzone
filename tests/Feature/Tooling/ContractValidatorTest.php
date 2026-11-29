<?php

/*
| The contract checker (tests/Support/Contract.php) has to catch a wrong
| schema, or ApiContractTest passes for nothing.
*/

it('accepts a value that matches its schema', function () {
    $schema = ['type' => 'object', 'required' => ['data'], 'properties' => [
        'data' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
            'id' => ['type' => 'integer'], 'name' => ['type' => ['string', 'null']], 'kind' => ['type' => 'string', 'enum' => ['a', 'b']],
        ]]],
    ]];

    expect(contractViolations(['data' => [['id' => 1, 'name' => null, 'kind' => 'a']]], $schema))->toBe([]);
});

it('reports each way a value can break its schema', function (mixed $value, array $schema, string $expected) {
    expect(contractViolations($value, $schema))->toContain($expected);
})->with([
    'wrong type' => [['a' => 'x'], ['type' => 'object', 'properties' => ['a' => ['type' => 'integer']]], '$.a: is string, documented as integer'],
    'list documented as string' => [[['x' => 1]], ['type' => 'array', 'items' => ['type' => 'string']], '$[0]: is object, documented as string'],
    'missing required key' => [['a' => 1], ['type' => 'object', 'required' => ['b']], '$: missing required key "b"'],
    'value outside enum' => ['c', ['type' => 'string', 'enum' => ['a', 'b']], '$: "c" is not one of ["a","b"]'],
    'no anyOf branch' => [true, ['anyOf' => [['type' => 'string'], ['type' => 'integer']]], '$: matches none of the anyOf branches'],
    'more than one oneOf branch' => [1, ['oneOf' => [['type' => 'integer'], ['type' => 'number']]], '$: matches 2 of the oneOf branches, not exactly one'],
    'a rule beside a matching anyOf' => [['a' => 1], ['anyOf' => [['type' => 'object']], 'required' => ['b']], '$: missing required key "b"'],
    'a map value of the wrong type' => [['q' => 5], ['type' => 'object', 'additionalProperties' => ['type' => ['string', 'null']]], '$.q: is integer, documented as string|null'],
    'an undocumented key on a closed object' => [['a' => 1, 'b' => 2], ['type' => 'object', 'properties' => ['a' => ['type' => 'integer']], 'additionalProperties' => false], '$: undocumented key "b"'],
]);

it('tells an empty object from an empty list', function () {
    expect(contractViolations(new stdClass, ['type' => 'object']))->toBe([])
        ->and(contractViolations([], ['type' => 'array']))->toBe([])
        ->and(contractViolations([], ['type' => 'object']))->toBe(['$: is array, documented as object'])
        ->and(contractViolations(new stdClass, ['type' => 'array']))->toBe(['$: is object, documented as array']);
});

it('checks the properties of an object decoded as stdClass', function () {
    $value = json_decode('{"a":"x","b":{"c":1}}', false);
    $schema = ['type' => 'object', 'required' => ['a', 'z'], 'properties' => ['b' => ['type' => 'object', 'properties' => ['c' => ['type' => 'string']]]]];

    expect(contractViolations($value, $schema))->toBe(['$: missing required key "z"', '$.b.c: is integer, documented as string']);
});
