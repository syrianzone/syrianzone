<?php

use App\Models\Board;
use App\Models\User;

function boardDoc(array $widgets = [], array $overrides = []): array {
  return array_merge([
    'v' => 1,
    'activeId' => 'd_main',
    'updatedAt' => '2026-07-18T09:12:44.120Z',
    'dashboards' => [
      ['id' => 'd_main', 'name' => 'الرئيسية', 'widgets' => $widgets ?: [
        ['i' => 'w_k3n1', 'd' => 'clock', 'w' => 4, 'h' => 1, 'c' => ['format' => '24']],
      ]],
    ],
  ], $overrides);
}

test('guests cannot read or write a board', function () {
  $this->getJson('/api/v1/board')->assertUnauthorized();
  $this->putJson('/api/v1/board', ['document' => boardDoc()])->assertUnauthorized();
});

test('the board page is public', function () {
  $this->get('/board')->assertOk();
});

test('a user with no board reads a null document', function () {
  $response = $this->actingAs(User::factory()->create())->getJson('/api/v1/board')
    ->assertOk()
    ->assertJsonPath('data', ['document' => null, 'updated_at' => null])
    // removed with the previous-release keys (ADR-0003)
    ->assertJsonPath('document', null)
    ->assertJsonPath('updated_at', null);
  assertMatchesContract($response, 'GET', '/v1/board');
});

test('put creates then updates a single row', function () {
  $user = User::factory()->create();

  $saved = $this->actingAs($user)->putJson('/api/v1/board', ['document' => boardDoc()])->assertOk();
  expect($saved->json('data.updated_at'))->toBeString()
    // removed with the previous-release keys (ADR-0003)
    ->and($saved->json('updated_at'))->toBe($saved->json('data.updated_at'));
  $this->assertDatabaseCount('boards', 1);

  $this->actingAs($user)->putJson('/api/v1/board', ['document' => boardDoc([
    ['i' => 'w_x', 'd' => 'notes', 'w' => 12, 'h' => 2, 'c' => ['text' => 'مرحبا']],
  ])])->assertOk();

  $this->assertDatabaseCount('boards', 1);
  $this->actingAs($user)->getJson('/api/v1/board')
    ->assertJsonPath('data.document.dashboards.0.widgets.0.d', 'notes')
    ->assertJsonPath('data.document.dashboards.0.widgets.0.c.text', 'مرحبا')
    // removed with the previous-release keys (ADR-0003)
    ->assertJsonPath('document.dashboards.0.widgets.0.d', 'notes');
});

// Forward compatibility: a widget added on a newer client must survive a
// round-trip through an older one instead of being silently dropped.
test('an unknown widget id round-trips verbatim', function () {
  $user = User::factory()->create();

  $this->actingAs($user)->putJson('/api/v1/board', ['document' => boardDoc([
    ['i' => 'w_future', 'd' => 'not-a-real-widget', 'w' => 6, 'h' => 2, 'c' => ['weird' => true]],
  ])])->assertOk();

  $this->actingAs($user)->getJson('/api/v1/board')
    ->assertJsonPath('data.document.dashboards.0.widgets.0.d', 'not-a-real-widget')
    ->assertJsonPath('data.document.dashboards.0.widgets.0.c.weird', true);
});

test('boards are scoped to their owner', function () {
  $mine = User::factory()->create();
  $theirs = User::factory()->create();
  Board::factory()->create(['user_id' => $theirs->id]);

  $this->actingAs($mine)->getJson('/api/v1/board')->assertJsonPath('data.document', null);
});

test('rejects a document over the size cap', function () {
  $this->actingAs(User::factory()->create())->putJson('/api/v1/board', ['document' => boardDoc([
    ['i' => 'w_big', 'd' => 'notes', 'w' => 12, 'h' => 2, 'c' => ['text' => str_repeat('ا', 70000)]],
  ])])->assertStatus(422)->assertJsonPath('message', 'حجم اللوحة كبير جداً');

  $this->assertDatabaseCount('boards', 0);
});

// A form or multipart body leaves the raw content empty, so the cap has to
// measure the document itself.
test('rejects an oversized document sent as a form instead of JSON', function () {
  $this->actingAs(User::factory()->create())->put('/api/v1/board', ['document' => boardDoc([
    ['i' => 'w_big', 'd' => 'notes', 'w' => 12, 'h' => 2, 'c' => ['text' => str_repeat('a', 70000)]],
  ])], ['Accept' => 'application/json'])
    ->assertStatus(422)->assertJsonPath('message', 'حجم اللوحة كبير جداً');

  $this->assertDatabaseCount('boards', 0);
});

// The browser sends Arabic as UTF-8 (2 bytes a letter), not \u escapes (6).
test('measures the document as the browser encodes it', function () {
  $user = User::factory()->create();
  $body = json_encode(['document' => boardDoc([
    ['i' => 'w_ar', 'd' => 'notes', 'w' => 12, 'h' => 2, 'c' => ['text' => str_repeat('ا', 25000)]],
  ])], JSON_UNESCAPED_UNICODE);

  expect(strlen($body))->toBeLessThan(65536);

  $this->actingAs($user)->call('PUT', '/api/v1/board', [], [], [], [
    'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
  ], $body)->assertOk();

  $this->assertDatabaseCount('boards', 1);
});

test('rejects malformed documents', function () {
  $user = User::factory()->create();

  $cases = [
    'missing version' => boardDoc([], ['v' => null]),
    'unsupported version' => boardDoc([], ['v' => 99]),
    'too many dashboards' => boardDoc([], ['dashboards' => array_map(
      fn ($n) => ['id' => "d_$n", 'name' => "لوحة $n", 'widgets' => []],
      range(1, 11),
    )]),
    'too many widgets' => boardDoc(array_map(
      fn ($n) => ['i' => "w_$n", 'd' => 'clock', 'w' => 4, 'h' => 1, 'c' => []],
      range(1, 41),
    )),
    'width out of range' => boardDoc([
      ['i' => 'w_a', 'd' => 'clock', 'w' => 13, 'h' => 1, 'c' => []],
    ]),
    'height out of range' => boardDoc([
      ['i' => 'w_a', 'd' => 'clock', 'w' => 4, 'h' => 9, 'c' => []],
    ]),
    'no dashboards' => boardDoc([], ['dashboards' => []]),
  ];

  foreach ($cases as $label => $document) {
    $this->actingAs($user)->putJson('/api/v1/board', ['document' => $document])
      ->assertStatus(422, "expected 422 for: $label");
  }

  $this->assertDatabaseCount('boards', 0);
});

test('deleting a user deletes their board', function () {
  $user = User::factory()->create();
  Board::factory()->create(['user_id' => $user->id]);

  $user->forceDelete();

  $this->assertDatabaseCount('boards', 0);
});

test('a stored board answers its documented shape, a widget with no settings included', function () {
  $user = User::factory()->create();

  $this->actingAs($user)->putJson('/api/v1/board', ['document' => boardDoc([
    ['i' => 'w_a', 'd' => 'clock', 'w' => 4, 'h' => 1, 'c' => []],
    ['i' => 'w_b', 'd' => 'notes', 'w' => 12, 'h' => 2, 'c' => ['text' => 'مرحبا', 'pinned' => ['x', 'y']]],
  ])])->assertOk();

  $response = $this->actingAs($user)->getJson('/api/v1/board')->assertOk();

  // PHP stores the empty `{}` as `[]`; it must still go out as an object.
  expect($response->getContent())->toContain('"c":{}')
    ->and($response->json('data.document.dashboards.0.widgets.1.c'))->toBe(['text' => 'مرحبا', 'pinned' => ['x', 'y']]);
  assertMatchesContract($response, 'GET', '/v1/board');
});
