<?php

use App\Support\ApiDocs\DocumentedArrayShapeExtension;

/*
| A documented array shape replaces Scramble's inferred type only when it
| types every field; one loose part leaves the whole method to inference.
*/

it('trusts only shapes that type every field', function (string $type, bool $trusted) {
    expect(DocumentedArrayShapeExtension::isCompleteShape($type))->toBe($trusted);
})->with([
    'a flat shape' => ['array{total: int, name: string|null}', true],
    'a list of shapes' => ["list<array{ref: string, source: 'speaker'|'house'}>", true],
    'a nested typed map' => ['array{stats: array<string, int>, ids: list<int>}', true],
    'mixed inside' => ['array{suggestions: array<int, array<string, mixed>>, counts: array{total: int}}', false],
    'a bare array field' => ['array{id: int, data: array}', false],
    'no shape at all' => ['array<string, mixed>', false],
    'a list of strings' => ['list<string>', true],
    'a map of strings' => ['array<string, string>', true],
]);
