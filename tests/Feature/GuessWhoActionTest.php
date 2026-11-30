<?php

use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Str;

// The action endpoint is the WebRTC data channel's replacement, and the server
// now owns the rules: whose turn it is, each player's secret, and the private
// eliminations. These cover the HTTP contract and the validation (the null
// broadcaster no-ops in tests).

beforeEach(function () {
    config(['broadcasting.default' => 'null']);
});

/** A room with a real category and three characters, so the id FKs hold. */
function guessWhoRoom(array $overrides = []): GuessWhoGame
{
    $category = GuessWhoCategory::create([
        'name_ar' => 'فئة',
        'name_en' => 'Category',
        'slug' => 'cat-'.Str::random(8),
        'is_active' => true,
    ]);

    $ids = collect([1, 2, 3])->map(fn ($i) => GuessWhoCharacter::create([
        'category_id' => $category->id,
        'name_ar' => 'شخصية '.$i,
        'name_en' => 'Character '.$i,
        'image_path' => 'img/'.$i.'.png',
        'is_active' => true,
    ])->id)->all();

    return GuessWhoGame::create(array_merge([
        'room_code' => (string) Str::uuid(),
        'category_id' => $category->id,
        'character_ids' => $ids,
        'player_1_session' => 'qa-A',
        'player_2_session' => 'qa-B',
        'status' => 'selecting',
    ], $overrides));
}

/** A live room with both secrets set and player 1 on turn. */
function guessWhoStarted(): GuessWhoGame
{
    $room = guessWhoRoom(['status' => 'playing', 'turn_session' => 'qa-A']);
    $room->player_1_character_id = $room->character_ids[0];
    $room->player_2_character_id = $room->character_ids[1];
    $room->save();

    return $room;
}

function act(GuessWhoGame $room, string $session, string $action, array $payload = [])
{
    return test()->postJson("/api/v1/guesswho/rooms/{$room->room_code}/actions", [
        'sender_session' => $session,
        'action' => $action,
        'payload' => $payload,
    ]);
}

test('an outsider, an unknown room, an oversized payload and a bad action name are refused', function () {
    $room = guessWhoRoom();

    act($room, 'qa-X', 'pass_turn')->assertForbidden();
    $this->postJson('/guesswho/room/'.Str::uuid().'/action', [
        'sender_session' => 'qa-A',
        'action' => 'pass_turn',
    ])->assertNotFound();
    act($room, 'qa-A', 'elimination_update', ['blob' => str_repeat('x', 20000)])->assertStatus(413);
    act($room, 'qa-A', str_repeat('x', 60))->assertStatus(422);
    act($room, 'qa-A', 'not_a_real_action')->assertStatus(422);
});

test('choosing a secret must be a character in the room', function () {
    $room = guessWhoRoom();

    act($room, 'qa-A', 'select_ready', ['id' => 99999])->assertStatus(422);
    act($room, 'qa-A', 'select_ready', ['id' => $room->character_ids[0]])->assertOk();

    expect($room->fresh()->player_1_character_id)->toBe($room->character_ids[0]);
});

test('the game starts, and player 1 leads, once both secrets are in', function () {
    $room = guessWhoRoom();

    act($room, 'qa-A', 'select_ready', ['id' => $room->character_ids[0]])->assertOk();
    expect($room->fresh()->status)->toBe('selecting');
    expect($room->fresh()->turn_session)->toBeNull();

    act($room, 'qa-B', 'select_ready', ['id' => $room->character_ids[1]])->assertOk();
    $fresh = $room->fresh();
    expect($fresh->status)->toBe('playing');
    expect($fresh->player_2_character_id)->toBe($room->character_ids[1]);
    expect($fresh->turn_session)->toBe('qa-A');
});

test('eliminations are stored per player, and a bad character is refused', function () {
    $room = guessWhoStarted();

    act($room, 'qa-A', 'elimination_update', ['eliminated' => [$room->character_ids[0]]])->assertOk();
    expect($room->fresh()->player_1_eliminated)->toBe([$room->character_ids[0]]);

    act($room, 'qa-A', 'elimination_update', ['eliminated' => [99999]])->assertStatus(422);
});

test('only the player on turn may pass, and it hands the turn over', function () {
    $room = guessWhoStarted();

    act($room, 'qa-B', 'pass_turn')->assertStatus(409);
    act($room, 'qa-A', 'pass_turn')->assertOk();
    expect($room->fresh()->turn_session)->toBe('qa-B');
});

test('a correct guess ends the game with the guesser as winner', function () {
    $room = guessWhoStarted();

    act($room, 'qa-A', 'guess', ['character_id' => $room->character_ids[1]])->assertOk();
    $fresh = $room->fresh();
    expect($fresh->status)->toBe('finished');
    expect($fresh->winner_session)->toBe('qa-A');
    expect($fresh->turn_session)->toBeNull();
});

test('a wrong guess passes the turn', function () {
    $room = guessWhoStarted();

    act($room, 'qa-A', 'guess', ['character_id' => $room->character_ids[2]])->assertOk();
    $fresh = $room->fresh();
    expect($fresh->status)->toBe('playing');
    expect($fresh->winner_session)->toBeNull();
    expect($fresh->turn_session)->toBe('qa-B');
});

test('a guess out of turn is refused', function () {
    $room = guessWhoStarted();

    act($room, 'qa-B', 'guess', ['character_id' => $room->character_ids[0]])->assertStatus(409);
    expect($room->fresh()->status)->toBe('playing');
});

test('the snapshot reports the requesting player own view', function () {
    $room = guessWhoStarted();
    $room->player_1_eliminated = [$room->character_ids[0]];
    $room->save();

    $this->getJson("/api/v1/guesswho/rooms/{$room->room_code}/state?sender_session=qa-A")
        ->assertOk()
        ->assertJson(['data' => [
            'self' => 'player_1',
            'status' => 'playing',
            'turn' => 'player_1',
            'myCharacterId' => $room->character_ids[0],
            'myEliminated' => [$room->character_ids[0]],
            'opponentRemaining' => 3,
        ]])
        // the pre-envelope keys: removed with the previous-release keys
        ->assertJsonPath('self', 'player_1')
        ->assertJsonPath('myEliminated', [$room->character_ids[0]]);

    $this->getJson("/api/v1/guesswho/rooms/{$room->room_code}/state?sender_session=qa-X")->assertForbidden();
});

test('admin can delete a category and character even when referenced by active or finished games', function () {
    $admin = User::factory()->create(['role' => 'superadmin']);

    $room = guessWhoStarted();
    $categoryId = $room->category_id;
    $characterIds = $room->character_ids;

    // Also create a mixed/random game (category_id = null) referencing characters from this category
    $mixedRoom = GuessWhoGame::create([
        'room_code' => (string) Str::uuid(),
        'category_id' => null,
        'character_ids' => $characterIds,
        'player_1_session' => 'mix-session-A',
        'player_2_session' => 'mix-session-B',
        'player_1_character_id' => $characterIds[0],
        'player_2_character_id' => $characterIds[2],
        'status' => 'finished',
    ]);

    // Deleting a single character referenced by games succeeds without FK error
    $this->actingAs($admin)
        ->deleteJson("/api/v1/admin/guesswho/characters/{$characterIds[0]}")
        ->assertOk();

    expect(GuessWhoCharacter::find($characterIds[0]))->toBeNull();
    expect($room->fresh()->player_1_character_id)->toBeNull();
    expect($mixedRoom->fresh()->player_1_character_id)->toBeNull();

    // Deleting the entire category succeeds even when remaining characters are referenced by games
    $this->actingAs($admin)
        ->deleteJson("/api/v1/admin/guesswho/categories/{$categoryId}")
        ->assertOk();

    expect(GuessWhoCategory::find($categoryId))->toBeNull();
    expect(GuessWhoCharacter::where('category_id', $categoryId)->count())->toBe(0);
    expect(GuessWhoGame::find($room->id))->toBeNull();
    expect($mixedRoom->fresh()->player_2_character_id)->toBeNull();
});

test('the game routes run in the api group and answer only the room\'s players', function () {
    $room = guessWhoStarted();

    $this->getJson("/api/v1/guesswho/rooms/{$room->room_code}/state?sender_session=qa-A")->assertOk();

    $this->getJson("/api/v1/guesswho/rooms/{$room->room_code}/state?sender_session=qa-X")->assertForbidden();

    foreach (['rooms.store', 'rooms.join', 'rooms.actions.store', 'rooms.state', 'broadcasting.auth'] as $name) {
        $route = app('router')->getRoutes()->getByName("api.v1.guesswho.{$name}");
        expect($route)->not->toBeNull()
            ->and($route->gatherMiddleware())->toContain('api')->not->toContain('web');
    }
});

test('a client with no cookies and no CSRF token can play a whole game on the v1 tree', function () {
    config([
        'broadcasting.connections.reverb.secret' => 'test-secret',
        'broadcasting.connections.reverb.key' => 'test-key',
    ]);
    $category = GuessWhoCategory::create(['name_ar' => 'فئة', 'name_en' => 'Category', 'slug' => 'cat-'.Str::random(8), 'is_active' => true]);
    foreach (range(1, 12) as $i) {
        GuessWhoCharacter::create(['category_id' => $category->id, 'name_ar' => 'شخصية '.$i, 'name_en' => 'Character '.$i, 'image_path' => 'img/'.$i.'.png', 'is_active' => true]);
    }

    // A plain API client: JSON only, no browser Origin, no session cookie.
    $created = $this->postJson('/api/v1/guesswho/rooms', ['category_id' => (string) $category->id, 'player_session' => 'cli-session-A'])
        ->assertCreated()->assertCookieMissing(config('session.cookie'));
    $code = $created->json('data.room_code');
    // the pre-envelope key: removed with the previous-release keys
    expect($created->json('room_code'))->toBe($code);

    $this->postJson("/api/v1/guesswho/rooms/{$code}/join", ['player_session' => 'cli-session-B'])
        ->assertOk()->assertCookieMissing(config('session.cookie'))
        ->assertJsonPath('data.role', 'player_2')
        // the pre-envelope keys: removed with the previous-release keys
        ->assertJsonPath('status', 'joined')->assertJsonPath('role', 'player_2');

    $room = GuessWhoGame::where('room_code', $code)->firstOrFail();
    $this->postJson("/api/v1/guesswho/rooms/{$code}/actions", [
        'sender_session' => 'cli-session-A', 'action' => 'select_ready', 'payload' => ['id' => $room->character_ids[0]],
    ])->assertOk();

    $this->withHeader('X-Guess-Who-Session-ID', 'cli-session-B')
        ->postJson('/api/v1/guesswho/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "presence-guesswho.{$code}"])
        ->assertOk()->assertJsonStructure(['auth', 'channel_data']);
});

test('the game routes carry no CSRF check of their own', function () {
    // Laravel skips the CSRF check while running tests, so read it off the
    // routes' resolved middleware instead of sending a request without a token.
    $router = app('router');
    $csrf = fn (string $name) => in_array(
        PreventRequestForgery::class,
        $router->gatherRouteMiddleware($router->getRoutes()->getByName($name)),
        true,
    );

    expect($csrf('api.v1.guesswho.rooms.store'))->toBeFalse()
        ->and($csrf('api.v1.guesswho.broadcasting.auth'))->toBeFalse();
});

test('the v1 state and presence-auth answers match the documented contract', function () {
    config([
        'broadcasting.connections.reverb.secret' => 'test-secret',
        'broadcasting.connections.reverb.key' => 'test-key',
    ]);
    $room = guessWhoStarted();
    $room->player_1_eliminated = [$room->character_ids[2]];
    $room->save();

    $state = $this->getJson("/api/v1/guesswho/rooms/{$room->room_code}/state?sender_session=qa-A")
        ->assertOk()->assertJsonPath('data.myEliminated', [$room->character_ids[2]]);
    assertMatchesContract($state, 'GET', '/v1/guesswho/rooms/{roomCode}/state');

    $auth = $this->withHeader('X-Guess-Who-Session-ID', 'qa-A')
        ->postJson('/api/v1/guesswho/broadcasting/auth', ['socket_id' => '1.1', 'channel_name' => "presence-guesswho.{$room->room_code}"])
        ->assertOk();
    assertMatchesContract($auth, 'POST', '/v1/guesswho/broadcasting/auth');
});

test('a new player session is neither trivially short nor unbounded', function () {
    $room = guessWhoRoom(['player_2_session' => null]);
    $category = GuessWhoCategory::first();

    foreach (['a', str_repeat('s', 65)] as $session) {
        $this->postJson('/api/v1/guesswho/rooms', ['category_id' => (string) $category->id, 'player_session' => $session])
            ->assertStatus(422)->assertJsonValidationErrors('player_session');
        $this->postJson("/api/v1/guesswho/rooms/{$room->room_code}/join", ['player_session' => $session])
            ->assertStatus(422)->assertJsonValidationErrors('player_session');
    }

    act($room, str_repeat('s', 65), 'pass_turn')->assertStatus(422);
    $this->getJson("/api/v1/guesswho/rooms/{$room->room_code}/state?sender_session=".str_repeat('s', 65))->assertStatus(422);

    // What the browser sends: a UUID, or the fallback's random characters.
    foreach ([(string) Str::uuid(), 'k3j9x0q2m1ab7c4d5e6f'] as $session) {
        $fresh = guessWhoRoom(['player_2_session' => null]);
        $this->postJson("/api/v1/guesswho/rooms/{$fresh->room_code}/join", ['player_session' => $session])->assertOk();
    }
});
