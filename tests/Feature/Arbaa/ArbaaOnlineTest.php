<?php

use App\Events\ArbaaGameUpdated;
use App\Exceptions\Arbaa\ArbaaActionException;
use App\Models\ArbaaGame;
use App\Models\ArbaaPlayer;
use App\Models\User;
use App\Services\Arbaa\ArbaaGames;
use Illuminate\Broadcasting\Broadcasters\Broadcaster;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

/*
|--------------------------------------------------------------------------
| Online «الأربعة تربح»
|--------------------------------------------------------------------------
|
| Handles, the game lifecycle, the server referee through the API, clocks,
| Elo and records, the leaderboard, the pages, realtime and the limits.
|
*/

/** A signed-in account with a handle. */
function arbaaUser(string $handle, array $player = []): User
{
    $user = User::factory()->create();
    ArbaaPlayer::factory()->for($user)->handle($handle)->create($player);

    return $user;
}

/** Open a game as `$one`, join it as `$two`; answers its code. */
function arbaaStarted(User $one, User $two, string $pace = 'live'): string
{
    $code = test()->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => $pace])->assertCreated()->json('data.code');
    test()->actingAs($two, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")->assertOk();

    return $code;
}

/**
 * Play a move list (digits 1-7) alternately, player one first; answers the
 * last response.
 */
function arbaaPlay(string $code, User $one, User $two, string $moves): TestResponse
{
    $response = null;
    foreach (str_split($moves) as $ply => $digit) {
        $user = $ply % 2 === 0 ? $one : $two;
        $response = test()->actingAs($user, 'sanctum')
            ->postJson("/api/v1/arbaa/games/{$code}/moves", ['column' => (int) $digit - 1, 'ply' => $ply])
            ->assertOk();
    }

    return $response;
}

beforeEach(function () {
    Event::fake([ArbaaGameUpdated::class]);
});

describe('routes', function () {
    it('keeps every write behind sign-in, answering a guest 401 JSON', function (string $method, string $uri) {
        $this->json($method, $uri, ['pace' => 'live', 'handle' => 'abc', 'column' => 0, 'ply' => 0])
            ->assertStatus(401)
            ->assertJsonPath('code', 'unauthenticated');
    })->with([
        ['GET', '/api/v1/arbaa/me'],
        ['PUT', '/api/v1/arbaa/me'],
        ['POST', '/api/v1/arbaa/games'],
        ['POST', '/api/v1/arbaa/games/abcd1234/join'],
        ['POST', '/api/v1/arbaa/games/abcd1234/moves'],
        ['POST', '/api/v1/arbaa/games/abcd1234/resign'],
        ['POST', '/api/v1/arbaa/games/abcd1234/cancel'],
    ]);

    it('serves the API from the stateful api group, so browser sessions need CSRF', function () {
        expect(app('router')->getMiddlewareGroups()['api'])->toContain(EnsureFrontendRequestsAreStateful::class);

        foreach (['me.show', 'me.update', 'games.store', 'games.join', 'games.moves.store', 'games.resign', 'games.cancel'] as $name) {
            $middleware = Route::getRoutes()->getByName("api.v1.arbaa.{$name}")->gatherMiddleware();
            expect($middleware)->toContain('api')->toContain('auth:sanctum')->not->toContain('web');
        }
    });

    it('answers an unknown game and an unknown player 404', function () {
        $this->getJson('/api/v1/arbaa/games/zzzzzzzz')->assertNotFound();
        $this->getJson('/api/v1/arbaa/players/nobody')->assertNotFound();
    });

    it('throttles game creation at 10 a minute', function () {
        $user = arbaaUser('hammer');
        for ($i = 0; $i < 10; $i++) {
            $this->actingAs($user, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->assertStatus($i < 3 ? 201 : 409);
        }
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->assertStatus(429);
    });
});

describe('handles', function () {
    it('answers no player before the account picks a handle', function () {
        $this->actingAs(User::factory()->create(), 'sanctum')->getJson('/api/v1/arbaa/me')
            ->assertOk()->assertExactJson(['data' => ['player' => null, 'games' => []]]);
    });

    it('creates a player at 1200 with an Arabic or Latin handle', function () {
        $user = User::factory()->create();

        $this->actingAs($user, 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => 'صقر_الشام'])
            ->assertOk()
            ->assertExactJson(['data' => ['player' => [
                'handle' => 'صقر_الشام', 'rating' => 1200, 'wins' => 0, 'losses' => 0, 'draws' => 0, 'games' => 0, 'rank' => null,
            ]]]);

        $this->actingAs($user, 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => 'Falcon_7'])->assertOk()
            ->assertJsonPath('data.player.handle', 'Falcon_7');
        expect(ArbaaPlayer::query()->count())->toBe(1);
    });

    it('refuses a malformed handle with 422', function (string $handle) {
        $this->actingAs(User::factory()->create(), 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => $handle])
            ->assertStatus(422)->assertJsonValidationErrors('handle');
    })->with(['ab', str_repeat('a', 21), 'with space', 'dash-ed', 'emoji😀x', '']);

    it('keeps handles unique case-insensitively, with 409', function () {
        arbaaUser('Sami');
        $other = User::factory()->create();

        $this->actingAs($other, 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => 'sAMI'])
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::handleTaken()->getMessage());
    });

    it('lets a player change the case of their own handle', function () {
        $user = arbaaUser('Sami');

        $this->actingAs($user, 'sanctum')->putJson('/api/v1/arbaa/me', ['handle' => 'SAMI'])->assertOk()
            ->assertJsonPath('data.player.handle', 'SAMI');
    });
});

describe('lifecycle', function () {
    it('refuses to open a game before the account has a handle', function () {
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::noHandle()->getMessage());
    });

    it('validates the pace', function () {
        $this->actingAs(arbaaUser('pacer'), 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'blitz'])
            ->assertStatus(422)->assertJsonValidationErrors('pace');
    });

    it('opens a waiting game that expires in a day, lists it, and starts it on join', function () {
        $this->freezeSecond();
        $one = arbaaUser('one');
        $two = arbaaUser('two');

        $created = $this->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'daily'])->assertCreated();
        $code = $created->json('data.code');

        expect($code)->toMatch('/^[a-z0-9]{8}$/')
            ->and($created->json('data'))->toMatchArray([
                'status' => 'waiting', 'pace' => 'daily', 'turn_seconds' => 86400, 'moves' => '', 'turn' => 1,
                'players' => ['one' => ['handle' => 'one', 'rating' => 1200], 'two' => null],
                'winner' => null, 'end_reason' => null, 'winning_line' => [], 'rated' => false, 'rating_change' => null,
                'turn_deadline_at' => now()->addDay()->toIso8601String(), 'version' => 1,
            ]);

        $this->getJson('/api/v1/arbaa/games')->assertOk()->assertJsonPath('data.0.code', $code);
        $this->actingAs($one, 'sanctum')->getJson('/api/v1/arbaa/me')->assertOk()
            ->assertJsonPath('data.player.handle', 'one')->assertJsonPath('data.games.0.code', $code);

        $joined = $this->actingAs($two, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")->assertOk();
        expect($joined->json('data'))->toMatchArray([
            'status' => 'active', 'turn' => 1, 'version' => 2,
            'players' => ['one' => ['handle' => 'one', 'rating' => 1200], 'two' => ['handle' => 'two', 'rating' => 1200]],
            'turn_deadline_at' => now()->addDay()->toIso8601String(),
        ]);

        $this->getJson('/api/v1/arbaa/games')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/arbaa/games/{$code}")->assertOk()->assertJsonPath('data.status', 'active');
    });

    it('refuses to join your own game, a started game, or without a handle', function () {
        $one = arbaaUser('one');
        $two = arbaaUser('two');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');

        $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::ownGame()->getMessage());
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::noHandle()->getMessage());

        $this->actingAs($two, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")->assertOk();
        $this->actingAs(arbaaUser('three'), 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::notWaiting()->getMessage());
    });

    it('lets only the creator cancel, and only while waiting', function () {
        $one = arbaaUser('one');
        $two = arbaaUser('two');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');

        $this->actingAs($two, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/cancel")->assertForbidden();
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/cancel")->assertOk()
            ->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.end_reason', 'cancelled')
            ->assertJsonPath('data.turn_deadline_at', null);
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/cancel")->assertStatus(409);

        $started = arbaaStarted($one, $two);
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$started}/cancel")
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::notWaiting()->getMessage());
    });

    it('caps waiting games at 3 and active games at 20', function () {
        $user = arbaaUser('busy');
        for ($i = 0; $i < 3; $i++) {
            $this->actingAs($user, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->assertCreated();
        }
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::tooManyWaiting(3)->getMessage());

        $joiner = arbaaUser('joiner');
        ArbaaGame::factory()->count(20)->create([
            'player_two_id' => $joiner->id, 'status' => ArbaaGame::ACTIVE, 'turn_deadline_at' => now()->addMinutes(2),
        ]);
        $code = ArbaaGame::query()->where('player_one_id', $user->id)->value('code');

        $this->actingAs($joiner, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::tooManyActive(20)->getMessage());
        $this->actingAs($joiner, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->assertStatus(409);
    });
});

describe('moves', function () {
    beforeEach(function () {
        $this->one = arbaaUser('one');
        $this->two = arbaaUser('two');
        $this->code = arbaaStarted($this->one, $this->two);
    });

    it('drops a disc and passes the turn', function () {
        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", ['column' => 3, 'ply' => 0])
            ->assertOk()
            ->assertJsonPath('data.moves', '4')->assertJsonPath('data.turn', 2)->assertJsonPath('data.version', 3);
    });

    it('enforces the turn', function () {
        $this->actingAs($this->two, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", ['column' => 3, 'ply' => 0])
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::notYourTurn()->getMessage());
    });

    it('refuses a spectator 403', function () {
        $this->actingAs(arbaaUser('watcher'), 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", ['column' => 3, 'ply' => 0])
            ->assertForbidden();
        $this->actingAs(arbaaUser('watcher2'), 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/resign")
            ->assertForbidden();
    });

    it('validates the column and the ply', function (array $body) {
        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", $body)->assertStatus(422);
    })->with([
        'column 7' => [['column' => 7, 'ply' => 0]],
        'column -1' => [['column' => -1, 'ply' => 0]],
        'column text' => [['column' => 'a', 'ply' => 0]],
        'ply 42' => [['column' => 0, 'ply' => 42]],
        'no ply' => [['column' => 0]],
    ]);

    it('refuses a move into a full column with 409', function () {
        arbaaPlay($this->code, $this->one, $this->two, '111111');

        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", ['column' => 0, 'ply' => 6])
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::columnFull()->getMessage());
    });

    it('applies a double submit once: the second carries a stale ply', function () {
        $first = ['column' => 3, 'ply' => 0];
        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", $first)->assertOk();
        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", $first)
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::stale()->getMessage());

        expect(ArbaaGame::query()->where('code', $this->code)->value('moves'))->toBe('4');
    });

    it('detects a win', function (string $moves, int $winner, array $line) {
        $last = arbaaPlay($this->code, $this->one, $this->two, $moves);

        expect($last->json('data'))->toMatchArray([
            'status' => 'finished', 'winner' => $winner, 'end_reason' => 'line', 'winning_line' => $line,
            'rated' => true, 'turn_deadline_at' => null,
        ]);
        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/moves", ['column' => 6, 'ply' => strlen($moves)])
            ->assertStatus(409)->assertJsonPath('message', ArbaaActionException::notActive()->getMessage());
    })->with([
        'horizontal' => ['1122334', 1, [35, 36, 37, 38]],
        'vertical' => ['1213141', 1, [14, 21, 28, 35]],
        'rising diagonal' => ['12233434474', 1, [17, 23, 29, 35]],
        'falling diagonal, player two' => ['143322117271', 2, [14, 22, 30, 38]],
        'a line of five' => ['112244553', 1, [35, 36, 37, 38, 39]],
    ]);

    it('detects a draw on a full board, rated, with no change between equals', function () {
        $last = arbaaPlay($this->code, $this->one, $this->two, '121212212121343434434343565656656565777777');

        expect($last->json('data'))->toMatchArray([
            'status' => 'finished', 'winner' => null, 'end_reason' => 'draw', 'rated' => true,
            'rating_change' => ['one' => 0, 'two' => 0],
        ]);
        foreach ([$this->one, $this->two] as $user) {
            expect(ArbaaPlayer::query()->find($user->id)->only(['rating', 'wins', 'losses', 'draws', 'games']))
                ->toBe(['rating' => 1200, 'wins' => 0, 'losses' => 0, 'draws' => 1, 'games' => 1]);
        }
    });

    it('rates a win between equals +16 / -16 and counts it', function () {
        arbaaPlay($this->code, $this->one, $this->two, '1213141')->assertJsonPath('data.rating_change', ['one' => 16, 'two' => -16]);

        expect(ArbaaPlayer::query()->find($this->one->id)->only(['rating', 'wins', 'losses', 'draws', 'games']))
            ->toBe(['rating' => 1216, 'wins' => 1, 'losses' => 0, 'draws' => 0, 'games' => 1])
            ->and(ArbaaPlayer::query()->find($this->two->id)->only(['rating', 'wins', 'losses', 'draws', 'games']))
            ->toBe(['rating' => 1184, 'wins' => 0, 'losses' => 1, 'draws' => 0, 'games' => 1]);

        // A rated player now has a rank; the player refs carry the new ratings.
        $this->actingAs($this->one, 'sanctum')->getJson('/api/v1/arbaa/me')->assertJsonPath('data.player.rank', 1);
        $this->getJson("/api/v1/arbaa/games/{$this->code}")
            ->assertJsonPath('data.players.one.rating', 1216)->assertJsonPath('data.players.two.rating', 1184);
    });

    it('computes Elo zero-sum from the expected score', function () {
        expect(ArbaaGames::eloChange(1400, 1200, 1.0))->toBe(8)
            ->and(ArbaaGames::eloChange(1400, 1200, 0.0))->toBe(-24)
            ->and(ArbaaGames::eloChange(1200, 1200, 0.5))->toBe(0)
            ->and(ArbaaGames::eloChange(1200, 1400, 0.5))->toBe(8);
    });

    it('lets a player resign: the opponent wins, rated', function () {
        arbaaPlay($this->code, $this->one, $this->two, '44');

        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/resign")->assertOk()
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.winner', 2)
            ->assertJsonPath('data.end_reason', 'resign')->assertJsonPath('data.rated', true)
            ->assertJsonPath('data.rating_change', ['one' => -16, 'two' => 16]);
        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/resign")->assertStatus(409);
    });

    it('aborts a game resigned before both sides moved: unrated and unrecorded', function () {
        arbaaPlay($this->code, $this->one, $this->two, '4');

        $this->actingAs($this->two, 'sanctum')->postJson("/api/v1/arbaa/games/{$this->code}/resign")->assertOk()
            ->assertJsonPath('data.end_reason', 'aborted')->assertJsonPath('data.winner', null)
            ->assertJsonPath('data.rated', false)->assertJsonPath('data.rating_change', null);
        expect(ArbaaPlayer::query()->sum('games'))->toBe(0);
    });
});

describe('clocks', function () {
    beforeEach(function () {
        $this->one = arbaaUser('one');
        $this->two = arbaaUser('two');
    });

    it('settles a timeout lazily when the game is read: the side to move loses', function () {
        $code = arbaaStarted($this->one, $this->two);
        arbaaPlay($code, $this->one, $this->two, '44');

        $this->travel(121)->seconds();

        $this->getJson("/api/v1/arbaa/games/{$code}")->assertOk()
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.end_reason', 'timeout')
            ->assertJsonPath('data.winner', 2)->assertJsonPath('data.rated', true);
        expect(ArbaaPlayer::query()->find($this->two->id)->wins)->toBe(1);
        Event::assertDispatched(ArbaaGameUpdated::class, fn ($e) => $e->code === $code && $e->game['end_reason'] === 'timeout');
    });

    it('settles a timeout before a late move, and refuses the move', function () {
        $code = arbaaStarted($this->one, $this->two);
        arbaaPlay($code, $this->one, $this->two, '44');
        $this->travel(121)->seconds();

        $this->actingAs($this->one, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/moves", ['column' => 0, 'ply' => 2])
            ->assertStatus(409);

        expect(ArbaaGame::query()->where('code', $code)->first()->only(['status', 'end_reason', 'winner']))
            ->toBe(['status' => 'finished', 'end_reason' => 'timeout', 'winner' => 2]);
    });

    it('keeps the clock while there is time left', function () {
        $this->freezeSecond();
        $code = arbaaStarted($this->one, $this->two);
        $this->travel(119)->seconds();

        $this->getJson("/api/v1/arbaa/games/{$code}")->assertJsonPath('data.status', 'active');
    });

    it('aborts a game that timed out before both moved', function () {
        $code = arbaaStarted($this->one, $this->two);
        $this->travel(121)->seconds();

        $this->getJson("/api/v1/arbaa/games/{$code}")
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.end_reason', 'aborted')
            ->assertJsonPath('data.rated', false)->assertJsonPath('data.winner', null);
        expect(ArbaaPlayer::query()->sum('games'))->toBe(0);
    });

    it('sweeps timed-out and expired games nobody reads', function () {
        $active = arbaaStarted($this->one, $this->two, 'daily');
        arbaaPlay($active, $this->one, $this->two, '445');
        $waiting = $this->actingAs($this->one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');

        $this->travel(86401)->seconds();
        $fresh = $this->actingAs($this->two, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');

        $this->artisan('arbaa:sweep')->expectsOutput('Settled 2 arbaa games.')->assertSuccessful();

        expect(ArbaaGame::query()->where('code', $active)->first()->only(['status', 'end_reason', 'winner']))
            ->toBe(['status' => 'finished', 'end_reason' => 'timeout', 'winner' => 1])
            ->and(ArbaaGame::query()->where('code', $waiting)->first()->only(['status', 'end_reason']))
            ->toBe(['status' => 'cancelled', 'end_reason' => 'expired'])
            ->and(ArbaaGame::query()->where('code', $fresh)->value('status'))->toBe('waiting');
    });

    it('drops an expired game from the lobby', function () {
        $code = $this->actingAs($this->one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');
        $this->travel(86401)->seconds();

        $this->getJson('/api/v1/arbaa/games')->assertJsonCount(0, 'data');
        $this->actingAs($this->two, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/join")->assertStatus(409);
    });

    it('is scheduled every five minutes', function () {
        $events = collect(app(Schedule::class)->events())
            ->filter(fn ($event) => str_contains((string) $event->command, 'arbaa:sweep'));

        expect($events)->toHaveCount(1)->and($events->first()->expression)->toBe('*/5 * * * *')
            ->and($events->first()->withoutOverlapping)->toBeTrue();
    });
});

describe('realtime', function () {
    it('broadcasts every change on the game channel', function () {
        $one = arbaaUser('one');
        $two = arbaaUser('two');
        $code = arbaaStarted($one, $two);
        arbaaPlay($code, $one, $two, '4');

        Event::assertDispatched(ArbaaGameUpdated::class, function (ArbaaGameUpdated $e) use ($code) {
            return $e->code === $code && $e->game['moves'] === '4' && $e->game['version'] === 3
                && $e->broadcastAs() === 'arbaa.state'
                && $e->broadcastOn()[0]->name === "arbaa.game.{$code}"
                && array_keys($e->broadcastWith()) === ['game'];
        });
    });

    it('reports a failing broadcaster and still answers the move', function () {
        // Undo the fake: this test needs the real dispatch into a broken broadcaster.
        Event::swap(Event::getFacadeRoot()->dispatcher);
        Exceptions::fake();
        Broadcast::extend('arbaa-down', fn () => new class extends Broadcaster
        {
            public function auth($request)
            {
                return true;
            }

            public function validAuthenticationResponse($request, $result)
            {
                return $result;
            }

            public function broadcast(array $channels, $event, array $payload = [])
            {
                throw new RuntimeException('reverb is down');
            }
        });
        config(['broadcasting.default' => 'arbaa-down', 'broadcasting.connections.arbaa-down' => ['driver' => 'arbaa-down']]);

        $one = arbaaUser('one');
        $two = arbaaUser('two');
        $code = arbaaStarted($one, $two);

        $this->actingAs($one, 'sanctum')->postJson("/api/v1/arbaa/games/{$code}/moves", ['column' => 3, 'ply' => 0])
            ->assertOk()->assertJsonPath('data.moves', '4');
        Exceptions::assertReported(fn (RuntimeException $e) => $e->getMessage() === 'reverb is down');
    });
});

describe('leaderboard and profiles', function () {
    it('orders rated players of good standing by rating, with competition ranks and pagination', function () {
        arbaaUser('top', ['rating' => 1500, 'games' => 10, 'wins' => 9]);
        arbaaUser('tie_a', ['rating' => 1300, 'games' => 5, 'wins' => 4]);
        arbaaUser('tie_b', ['rating' => 1300, 'games' => 5, 'wins' => 3]);
        arbaaUser('low', ['rating' => 1100, 'games' => 3]);
        arbaaUser('unrated');
        $banned = arbaaUser('banned', ['rating' => 2000, 'games' => 9]);
        $banned->forceFill(['is_banned' => true])->save();
        arbaaUser('gone', ['rating' => 1900, 'games' => 9])->delete();

        $this->getJson('/api/v1/arbaa/leaderboard')->assertOk()
            ->assertJsonPath('meta.pagination', ['current_page' => 1, 'last_page' => 1, 'per_page' => 50, 'total' => 4])
            ->assertJsonPath('data.*.handle', ['top', 'tie_a', 'tie_b', 'low'])
            ->assertJsonPath('data.*.rank', [1, 2, 2, 4]);

        $this->getJson('/api/v1/arbaa/players/TOP')->assertOk()
            ->assertJsonPath('data.player.handle', 'top')->assertJsonPath('data.player.rank', 1)
            ->assertJsonPath('data.recent', []);
        $this->getJson('/api/v1/arbaa/players/unrated')->assertOk()->assertJsonPath('data.player.rank', null);
        $this->getJson('/api/v1/arbaa/players/banned')->assertNotFound();
        $this->getJson('/api/v1/arbaa/players/gone')->assertNotFound();
        $this->getJson('/api/v1/arbaa/leaderboard?page=0')->assertStatus(422);
    });

    it('pages 50 players at a time', function () {
        foreach (range(1, 55) as $i) {
            arbaaUser("p{$i}x", ['rating' => 1000 + $i, 'games' => 1]);
        }

        $this->getJson('/api/v1/arbaa/leaderboard?page=2')->assertOk()
            ->assertJsonPath('meta.pagination', ['current_page' => 2, 'last_page' => 2, 'per_page' => 50, 'total' => 55])
            ->assertJsonCount(5, 'data')
            ->assertJsonPath('data.0.rank', 51)->assertJsonPath('data.4.handle', 'p1x');
    });

    it('shows a profile with its last finished games', function () {
        $one = arbaaUser('one');
        $two = arbaaUser('two');
        $code = arbaaStarted($one, $two);
        arbaaPlay($code, $one, $two, '1213141');

        $this->getJson('/api/v1/arbaa/players/two')->assertOk()
            ->assertJsonPath('data.player.losses', 1)
            ->assertJsonPath('data.recent.0.code', $code);
    });
});

describe('pages', function () {
    it('renders a game, the leaderboard and a profile', function () {
        $one = arbaaUser('one', ['rating' => 1250, 'games' => 1, 'wins' => 1]);
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');
        app('auth')->forgetGuards();

        $this->get("/games/arbaa/play/{$code}")->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Arbaa/Online')->where('game.code', $code));
        $this->get('/games/arbaa/leaderboard')->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Arbaa/Leaderboard')->has('players', 1)->where('players.0.handle', 'one'));
        $this->get('/games/arbaa/players/one')->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Arbaa/Player')->where('player.handle', 'one')->has('recent', 0));
        $this->get('/games/arbaa')->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Arbaa/Index'));
    });

    it('answers 404 for an unknown game or handle', function () {
        $this->get('/games/arbaa/play/zzzzzzzz')->assertNotFound();
        $this->get('/games/arbaa/play/BAD')->assertNotFound();
        $this->get('/games/arbaa/players/nobody')->assertNotFound();
    });

    it('keeps games and profiles out of the index, and the leaderboard in it', function () {
        $one = arbaaUser('one');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/arbaa/games', ['pace' => 'live'])->json('data.code');
        app('auth')->forgetGuards();

        expect($this->get("/games/arbaa/play/{$code}")->getContent())->toContain('noindex')
            ->and($this->get('/games/arbaa/players/one')->getContent())->toContain('noindex')
            ->and($this->get('/games/arbaa/leaderboard')->getContent())->not->toContain('noindex');
    });
});
