<?php

use App\Events\CardTableUpdated;
use App\Exceptions\Cards\CardActionException;
use App\Models\ArbaaPlayer;
use App\Models\CardPlayer;
use App\Models\CardTable;
use App\Models\User;
use App\Services\Cards\CardTables;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Event;

/*
|--------------------------------------------------------------------------
| Online «لودو» and «برسيس»
|--------------------------------------------------------------------------
|
| The race games on the shared table service: a seat count per table, dice
| and shells drawn on the server, legal moves in the API, the computer in
| empty seats, ratings, and the pages.
|
*/

function raceUser(string $handle): User
{
    $user = User::factory()->create();
    ArbaaPlayer::factory()->for($user)->handle($handle)->create();

    return $user;
}

function raceTable(User $creator, string $game, array $body = []): string
{
    return test()->actingAs($creator, 'sanctum')->postJson("/api/v1/cards/{$game}/tables", $body)->assertCreated()->json('data.code');
}

/** Play a table to its end: the computer's choice for every seat, people included. */
function racePlayOut(string $code, array $users): CardTable
{
    $tables = app(CardTables::class);
    for ($i = 0; $i < 20000; $i++) {
        $table = CardTable::query()->where('code', $code)->firstOrFail();
        if ($table->status !== CardTable::ACTIVE) {
            return $table;
        }
        $engine = CardTables::engine($table->game);
        $seat = $engine->turn($table->state);
        $user = $users[$seat] ?? null;
        if ($user !== null && ! $table->isAway($seat)) {
            $tables->act($user, $table->game, $code, $table->step, $engine->bot($table->state, $seat));
        } else {
            test()->travelTo(Carbon::createFromTimestampMs((int) $table->due_at_ms));
            $tables->show($table->game, $code);
        }
    }

    return CardTable::query()->where('code', $code)->firstOrFail();
}

beforeEach(function () {
    Event::fake([CardTableUpdated::class]);
});

it('opens tables with the chosen number of seats', function (string $game, int $players) {
    $a = raceUser('aa1');
    $code = raceTable($a, $game, ['players' => $players]);

    $this->getJson("/api/v1/cards/{$game}/tables/{$code}")->assertOk()
        ->assertJsonCount($players, 'data.seats')
        ->assertJsonPath('data.teams', $game === 'barsis' && $players === 4);
    if ($players < 4) {
        $this->actingAs(raceUser('bb2'), 'sanctum')->postJson("/api/v1/cards/{$game}/tables/{$code}/join", ['seat' => $players])
            ->assertStatus(409)->assertJsonPath('message', CardActionException::noSuchSeat()->getMessage());
    }
})->with([['ludo', 2], ['ludo', 3], ['ludo', 4], ['barsis', 2], ['barsis', 4]]);

it('keeps barsis to two or four seats and refuses a seat past the last', function () {
    $a = raceUser('aa1');
    $code = raceTable($a, 'barsis', ['players' => 3]);
    expect(CardTable::query()->where('code', $code)->firstOrFail()->options)->toBe(['players' => 4]);
    $this->actingAs($a, 'sanctum')->postJson('/api/v1/cards/ludo/tables', ['players' => 2, 'seat' => 3])
        ->assertStatus(409)->assertJsonPath('message', CardActionException::noSuchSeat()->getMessage());
    $this->actingAs($a, 'sanctum')->postJson('/api/v1/cards/ludo/tables', ['players' => 5])->assertStatus(422);
});

it('starts a two-seat table when the second player sits, and rates it', function () {
    [$a, $b] = [raceUser('aa1'), raceUser('bb2')];
    $code = raceTable($a, 'ludo', ['players' => 2]);
    $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/ludo/tables/{$code}/join")->assertOk()
        ->assertJsonPath('data.status', 'active')
        ->assertJsonPath('data.rated', true)
        ->assertJsonPath('data.hand', [])
        ->assertJsonPath('data.state.players', 2)
        ->assertJsonPath('data.legal.roll', false)
        ->assertJsonPath('data.legal.cards', []);
    app('auth')->forgetGuards();
    $this->actingAs($a, 'sanctum')->getJson("/api/v1/cards/ludo/tables/{$code}")->assertJsonPath('data.legal.roll', true)->assertJsonPath('data.legal.moves', []);
});

it('rolls on the server, refuses a move before the roll and a piece that cannot move', function () {
    $a = raceUser('aa1');
    $code = raceTable($a, 'ludo', ['players' => 4]);
    $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/ludo/tables/{$code}/start")->assertOk()->assertJsonPath('data.turn', 0);

    $this->postJson("/api/v1/cards/ludo/tables/{$code}/actions", ['step' => 0, 'type' => 'move', 'piece' => 0])
        ->assertStatus(422)->assertJsonPath('message', CardActionException::illegalMove()->getMessage());
    $this->postJson("/api/v1/cards/ludo/tables/{$code}/actions", ['step' => 0, 'type' => 'move'])->assertStatus(422);
    // A client cannot pick its own die: extra fields are ignored.
    $rolled = $this->postJson("/api/v1/cards/ludo/tables/{$code}/actions", ['step' => 0, 'type' => 'roll', 'value' => 9])->assertOk()->assertJsonPath('data.step', 1);
    $roll = $rolled->json('data.state.last.roll');
    expect($roll)->toBeGreaterThanOrEqual(1)->toBeLessThanOrEqual(6);
    if ($roll === 6) {
        $rolled->assertJsonPath('data.legal.moves.0.to', 0);
        $this->postJson("/api/v1/cards/ludo/tables/{$code}/actions", ['step' => 1, 'type' => 'move', 'piece' => 4])->assertStatus(422);
        $this->postJson("/api/v1/cards/ludo/tables/{$code}/actions", ['step' => 1, 'type' => 'move', 'piece' => 2])->assertOk()->assertJsonPath('data.state.pieces.0.2', 0);
    } else {
        // No piece can leave base: the turn passed to the computer.
        $rolled->assertJsonPath('data.turn', 1)->assertJsonPath('data.legal.roll', false);
    }
});

it('throws the shells on the server and lets the player spend the pool', function () {
    $a = raceUser('aa1');
    $code = raceTable($a, 'barsis', ['players' => 2]);
    $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/barsis/tables/{$code}/start")->assertOk()->assertJsonPath('data.rated', false);

    $thrown = $this->postJson("/api/v1/cards/barsis/tables/{$code}/actions", ['step' => 0, 'type' => 'roll'])->assertOk();
    $ups = $thrown->json('data.state.throws');
    expect($ups)->not->toBeEmpty()->and(in_array($ups[count($ups) - 1], [2, 3, 4], true) || count($ups) === 12)->toBeTrue();
    $moves = $thrown->json('data.legal.moves');
    if ($moves !== []) {
        $move = $moves[0];
        $this->postJson("/api/v1/cards/barsis/tables/{$code}/actions", ['step' => 1, 'type' => 'move', 'piece' => $move['piece'], 'index' => $move['index']])
            ->assertOk()->assertJsonPath('data.step', 2)->assertJsonPath('data.state.last.piece', $move['piece']);
    } else {
        $thrown->assertJsonPath('data.turn', 1);
    }
});

it('plays a rated ludo game to the end with the computer in the empty seats', function () {
    [$a, $b] = [raceUser('aa1'), raceUser('bb2')];
    $code = raceTable($a, 'ludo', ['players' => 4]);
    $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/ludo/tables/{$code}/join", ['seat' => 2])->assertOk();
    $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/ludo/tables/{$code}/start")->assertOk()
        ->assertJsonPath('data.seats.1.bot', true)->assertJsonPath('data.rated', true);

    $table = racePlayOut($code, [0 => $a, 2 => $b]);
    expect($table->status)->toBe(CardTable::FINISHED)
        ->and($table->end_reason)->toBe('complete')
        ->and($table->result['winner'])->toBeIn([0, 1, 2, 3])
        ->and($table->result['totals'][$table->result['winner']])->toBe(4 * 57)
        ->and($table->rating_changes[0])->toBe(-$table->rating_changes[2])
        ->and(CardPlayer::query()->where('game', 'ludo')->count())->toBe(2);

    $this->getJson('/api/v1/cards/ludo/leaderboard')->assertOk()->assertJsonCount(2, 'data');
    $this->get('/games/ludo/leaderboard')->assertOk()->assertInertia(fn ($page) => $page->component('Games/Cards/Leaderboard')->where('game', 'ludo'));
    $this->get('/games/ludo/players/bb2')->assertOk()->assertInertia(fn ($page) => $page->component('Games/Cards/Player')->has('recent', 1));
});

it('plays a partnership barsis game to the end', function () {
    [$a, $b] = [raceUser('aa1'), raceUser('bb2')];
    $code = raceTable($a, 'barsis', ['players' => 4]);
    $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/barsis/tables/{$code}/join", ['seat' => 1])->assertOk();
    $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/barsis/tables/{$code}/start")->assertOk()->assertJsonPath('data.teams', true);

    $table = racePlayOut($code, [0 => $a, 1 => $b]);
    expect($table->status)->toBe(CardTable::FINISHED)
        ->and($table->result['totals'][$table->result['winner']])->toBe(8 * 84)
        ->and($table->rated)->toBeTrue()
        ->and(CardPlayer::query()->where('game', 'barsis')->sum('games'))->toBe(2);
});

it('lets a player throw again at a table saved before a rule closed their only move', function (string $game, array $stuck) {
    $a = raceUser('aa1');
    $code = raceTable($a, $game, ['players' => 2]);
    $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/{$game}/tables/{$code}/start")->assertOk();
    $table = CardTable::query()->where('code', $code)->firstOrFail();
    $table->state = [...$table->state, 'phase' => 'move', ...$stuck];
    $table->save();
    $uri = "/api/v1/cards/{$game}/tables/{$code}";

    $this->getJson($uri)->assertOk()->assertJsonPath('data.legal.moves', [])->assertJsonPath('data.legal.roll', true);
    $this->postJson("{$uri}/actions", ['step' => 0, 'type' => 'roll'])->assertOk()->assertJsonPath('data.step', 1);

    CardTable::query()->where('code', $code)->update(['state' => json_encode($table->state), 'step' => 0]);
    $this->travel(CardTables::TURN_MS + 10)->milliseconds();
    $this->getJson($uri)->assertOk()->assertJsonPath('data.seats.0.away', true);
})->with([
    'ludo, two guarding' => ['ludo', ['roll' => 3, 'pieces' => [[1, -1, -1, -1], [30, 30, -1, -1]]]],
    'barsis, one on a safe square' => ['barsis', ['pool' => [2], 'throws' => [2], 'pieces' => [[70, -1, -1, -1], [38, -1, -1, -1]]]],
]);

it('serves the game pages and the online table page', function () {
    $a = raceUser('aa1');
    $code = raceTable($a, 'barsis');
    app('auth')->forgetGuards();

    $this->get('/games/ludo')->assertOk()->assertInertia(fn ($page) => $page->component('Games/Ludo/Index'));
    $this->get('/games/barsis')->assertOk()->assertInertia(fn ($page) => $page->component('Games/Barsis/Index'));
    $this->get("/games/barsis/play/{$code}")->assertOk()->assertInertia(fn ($page) => $page->component('Games/Race/Online')->where('table.code', $code));
    expect($this->get("/games/barsis/play/{$code}")->getContent())->toContain('noindex');
    $this->get("/games/ludo/play/{$code}")->assertNotFound();
});
