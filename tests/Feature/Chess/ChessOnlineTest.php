<?php

use App\Events\ChessGameUpdated;
use App\Models\ArbaaPlayer;
use App\Models\ChessGame;
use App\Models\ChessPlayer;
use App\Models\User;
use Illuminate\Broadcasting\Broadcasters\Broadcaster;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Testing\TestResponse;

/*
|--------------------------------------------------------------------------
| Online «شطرنج»
|--------------------------------------------------------------------------
|
| The shared handle, the game lifecycle, the server referee through the API,
| clocks with increments, draw offers, Elo and records, the leaderboard, the
| pages, realtime and the limits.
|
*/

/** A signed-in account with a games handle (and a chess record when given). */
function chessUser(string $handle, ?array $record = null): User
{
    $user = User::factory()->create();
    ArbaaPlayer::factory()->for($user)->handle($handle)->create();
    if ($record !== null) {
        ChessPlayer::factory()->for($user)->create($record);
    }

    return $user;
}

/** Open a game with `$white` as white and join it as `$black`; answers its code. */
function chessStarted(User $white, User $black, string $pace = 'blitz'): string
{
    $code = test()->actingAs($white, 'sanctum')
        ->postJson('/api/v1/chess/games', ['pace' => $pace, 'colour' => 'white'])->assertCreated()->json('data.code');
    test()->actingAs($black, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertOk();

    return $code;
}

/** Play UCI moves alternately from ply `$from`, white first; answers the last response. */
function chessPlay(string $code, User $white, User $black, string $moves, int $from = 0): TestResponse
{
    $response = null;
    foreach (explode(' ', $moves) as $i => $uci) {
        $ply = $from + $i;
        $response = test()->actingAs($ply % 2 === 0 ? $white : $black, 'sanctum')
            ->postJson("/api/v1/chess/games/{$code}/moves", ['move' => $uci, 'ply' => $ply])
            ->assertOk();
    }

    return $response;
}

function chessGame(string $code): ChessGame
{
    return ChessGame::query()->where('code', $code)->firstOrFail();
}

beforeEach(function () {
    Event::fake([ChessGameUpdated::class]);
});

describe('routes', function () {
    it('keeps every write behind sign-in, answering a guest 401 JSON', function (string $method, string $uri) {
        $this->json($method, $uri, ['pace' => 'blitz', 'handle' => 'abc', 'move' => 'e2e4', 'ply' => 0, 'action' => 'offer'])
            ->assertStatus(401)
            ->assertJsonPath('code', 'unauthenticated');
    })->with([
        ['GET', '/api/v1/chess/me'],
        ['PUT', '/api/v1/chess/me'],
        ['POST', '/api/v1/chess/games'],
        ['POST', '/api/v1/chess/games/abcd1234/join'],
        ['POST', '/api/v1/chess/games/abcd1234/moves'],
        ['POST', '/api/v1/chess/games/abcd1234/resign'],
        ['POST', '/api/v1/chess/games/abcd1234/draw'],
        ['POST', '/api/v1/chess/games/abcd1234/cancel'],
    ]);

    it('answers an unknown game and an unknown player 404', function () {
        $this->getJson('/api/v1/chess/games/zzzzzzzz')->assertNotFound();
        $this->getJson('/api/v1/chess/players/nobody')->assertNotFound();
    });

    it('throttles game creation at 10 a minute', function () {
        $user = chessUser('busy');
        foreach (range(1, 10) as $i) {
            $this->actingAs($user, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'nope']);
        }

        $this->actingAs($user, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->assertStatus(429);
    });
});

describe('handles', function () {
    it('answers no player before the account picks a handle', function () {
        $this->actingAs(User::factory()->create(), 'sanctum')->getJson('/api/v1/chess/me')->assertOk()
            ->assertJsonPath('data.player', null)->assertJsonPath('data.games', []);
    });

    it('shares the handle with «الأربعة تربح», starting chess at 1200', function () {
        $user = User::factory()->create();

        $this->actingAs($user, 'sanctum')->putJson('/api/v1/chess/me', ['handle' => 'فارس'])->assertOk()
            ->assertJsonPath('data.player', ['handle' => 'فارس', 'rating' => 1200, 'wins' => 0, 'losses' => 0, 'draws' => 0, 'games' => 0, 'rank' => null]);
        $this->actingAs($user, 'sanctum')->getJson('/api/v1/arbaa/me')->assertJsonPath('data.player.handle', 'فارس');

        $other = chessUser('taken');
        $this->actingAs($user, 'sanctum')->putJson('/api/v1/chess/me', ['handle' => 'TAKEN'])->assertStatus(409);
        $this->actingAs($other, 'sanctum')->getJson('/api/v1/chess/me')->assertJsonPath('data.player.handle', 'taken');
    });

    it('refuses a malformed handle with 422', function () {
        $this->actingAs(User::factory()->create(), 'sanctum')->putJson('/api/v1/chess/me', ['handle' => 'a b'])
            ->assertStatus(422)->assertJsonValidationErrors('handle');
    });
});

describe('lifecycle', function () {
    it('refuses to open a game before the account has a handle', function () {
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])
            ->assertStatus(409)->assertJsonPath('message', 'اختر لقباً قبل أن تلعب');
    });

    it('validates the pace and the colour', function (array $body) {
        $this->actingAs(chessUser('one'), 'sanctum')->postJson('/api/v1/chess/games', $body)->assertStatus(422);
    })->with([
        'no pace' => [[]],
        'unknown pace' => [['pace' => 'bullet']],
        'retired daily pace' => [['pace' => 'daily']],
        'unknown colour' => [['pace' => 'blitz', 'colour' => 'green']],
    ]);

    it('opens a waiting game with the chosen colour, lists it, and starts it on join', function () {
        $white = chessUser('white_p');
        $black = chessUser('black_p');

        $created = $this->actingAs($black, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid', 'colour' => 'black'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'waiting')
            ->assertJsonPath('data.pace', 'rapid')
            ->assertJsonPath('data.initial_seconds', 600)
            ->assertJsonPath('data.increment_seconds', 5)
            ->assertJsonPath('data.players.white', null)
            ->assertJsonPath('data.players.black', ['handle' => 'black_p', 'rating' => 1200])
            ->assertJsonPath('data.creator', 'b')
            ->assertJsonPath('data.moves', [])
            ->assertJsonPath('data.fen', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
            ->assertJsonPath('data.clock', ['white_ms' => 600000, 'black_ms' => 600000, 'running' => null]);
        $code = $created->json('data.code');
        expect($code)->toMatch('/^[a-z0-9]{8}$/');

        $this->getJson('/api/v1/chess/games')->assertOk()->assertJsonPath('data.0.code', $code);

        $this->actingAs($white, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertOk()
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.turn', 'w')
            ->assertJsonPath('data.players.white.handle', 'white_p');
        $this->getJson('/api/v1/chess/games')->assertJsonCount(0, 'data');
        $this->actingAs($white, 'sanctum')->getJson('/api/v1/chess/me')->assertJsonPath('data.games.0.code', $code);
    });

    it('pairs the next search at the same pace, broadcasts the join and starts the clock', function () {
        $one = chessUser('one');
        $two = chessUser('two');
        $three = chessUser('three');
        $this->freezeSecond();
        $waiting = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])
            ->assertCreated()->assertJsonPath('data.status', 'waiting')->json('data');
        $code = $waiting['code'];
        expect($waiting['creator'])->toBeIn(['w', 'b'])
            ->and(strtotime($waiting['turn_deadline_at']) - strtotime($waiting['server_now']))->toBe(60);
        $this->travel(58)->seconds();

        $other = $this->actingAs($two, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])
            ->assertCreated()->assertJsonPath('data.status', 'waiting')->json('data.code');
        $match = $this->actingAs($three, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])
            ->assertCreated()->assertJsonPath('data.status', 'active')->assertJsonPath('data.code', $code)
            ->assertJsonPath('data.version', 2)->json('data');
        $seats = $waiting['creator'] === 'w' ? ['one', 'three'] : ['three', 'one'];
        expect(array_column($match['players'], 'handle'))->toBe($seats)
            ->and(strtotime($match['turn_deadline_at']) - strtotime($match['server_now']))->toBe(ChessGame::FIRST_MOVE_SECONDS);
        Event::assertDispatched(ChessGameUpdated::class, fn ($e) => $e->code === $code && $e->game['status'] === 'active');
        $this->getJson('/api/v1/chess/games')->assertJsonPath('data.*.code', [$other]);
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/chess/games/{$code}/cancel")->assertStatus(409);
        $this->actingAs($two, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertStatus(409);
        expect(chessGame($code)->version)->toBe(2);
    });

    it('resumes a search without extending its deadline or matching yourself', function () {
        $user = chessUser('one');
        $game = $this->actingAs($user, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])
            ->assertCreated()->json('data');
        $this->travel(35)->seconds();
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])
            ->assertCreated()->assertJsonPath('data.status', 'waiting')->assertJsonPath('data.code', $game['code'])
            ->assertJsonPath('data.turn_deadline_at', $game['turn_deadline_at'])->assertJsonPath('data.version', 1);
        expect(ChessGame::count())->toBe(1);
        Event::assertNotDispatched(ChessGameUpdated::class);
    });

    it('returns a just-started game to a retry from either player without repeating the join', function () {
        $one = chessUser('one');
        $two = chessUser('two');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])->json('data.code');
        foreach ([$two, $two, $one] as $user) {
            $this->actingAs($user, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])
                ->assertCreated()->assertJsonPath('data.code', $code)->assertJsonPath('data.status', 'active');
        }
        expect(ChessGame::count())->toBe(1);
        Event::assertDispatchedTimes(ChessGameUpdated::class, 1);
    });

    it('leaves old invitations available by link without matching an absent creator', function () {
        $one = chessUser('one');
        $two = chessUser('two');
        $legacy = ChessGame::factory()->create(['creator_id' => $one->id, 'turn_deadline_at' => now()->addDay()]);
        $this->actingAs($one, 'sanctum')->getJson('/api/v1/chess/me')->assertJsonCount(0, 'data.games');
        $this->getJson('/api/v1/chess/games')->assertJsonCount(0, 'data');
        $this->actingAs($two, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])
            ->assertCreated()->assertJsonPath('data.status', 'waiting');
        $this->travel(2)->hours();
        $this->actingAs(chessUser('three'), 'sanctum')->postJson("/api/v1/chess/games/{$legacy->code}/join")
            ->assertOk()->assertJsonPath('data.status', 'active');
    });

    it('expires exactly at the search deadline and allows a fresh search', function () {
        $this->freezeSecond();
        $one = chessUser('one');
        $two = chessUser('two');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');
        $this->travel(60)->seconds();
        $next = $this->actingAs($two, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])
            ->assertCreated()->assertJsonPath('data.status', 'waiting')->json('data.code');
        expect($next)->not->toBe($code);
        $this->getJson("/api/v1/chess/games/{$code}")->assertOk()
            ->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.end_reason', 'expired');
        Event::assertDispatched(ChessGameUpdated::class, fn ($e) => $e->code === $code && $e->game['end_reason'] === 'expired');
        $this->actingAs($two, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertStatus(409);
        $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])
            ->assertCreated()->assertJsonPath('data.status', 'active')->assertJsonPath('data.code', $next);
    });

    it('skips cancelled and banned creators and retires daily invites', function () {
        $one = chessUser('one');
        $two = chessUser('two');
        $cancelled = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])->json('data.code');
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/chess/games/{$cancelled}/cancel")->assertOk();
        $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])->assertCreated();
        $one->forceFill(['is_banned' => true])->save();
        $legacy = ChessGame::factory()->create(['creator_id' => chessUser('legacy')->id, 'pace' => 'daily']);
        $this->actingAs($two, 'sanctum')->postJson("/api/v1/chess/games/{$legacy->code}/join")->assertStatus(409);
        $this->getJson('/api/v1/chess/games')->assertJsonCount(0, 'data');
        $this->actingAs($two, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])
            ->assertCreated()->assertJsonPath('data.status', 'waiting');
    });

    it('refuses to join your own game, a started game, or without a handle', function () {
        $one = chessUser('one');
        $two = chessUser('two');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');

        $this->actingAs($one, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertStatus(409);
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertStatus(409);
        $this->actingAs($two, 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertOk();
        $this->actingAs(chessUser('three'), 'sanctum')->postJson("/api/v1/chess/games/{$code}/join")->assertStatus(409);
    });

    it('lets only the creator cancel, and only while waiting', function () {
        $one = chessUser('one');
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');

        $this->actingAs(chessUser('two'), 'sanctum')->postJson("/api/v1/chess/games/{$code}/cancel")->assertForbidden();
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/chess/games/{$code}/cancel")->assertOk()
            ->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.end_reason', 'cancelled');
        $this->actingAs($one, 'sanctum')->postJson("/api/v1/chess/games/{$code}/cancel")->assertStatus(409);
    });

    it('enforces the waiting and active limits on matchmaking', function () {
        $one = chessUser('one');
        ChessGame::factory()->count(3)->create(['creator_id' => $one->id, 'pace' => 'rapid']);
        $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->assertStatus(409);

        $two = chessUser('two');
        ChessGame::factory()->count(20)->create(['creator_id' => $two->id, 'white_id' => $two->id, 'black_id' => $one->id, 'status' => ChessGame::ACTIVE]);
        $this->actingAs($two, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'rapid'])->assertStatus(409);
        $this->actingAs($two, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->assertStatus(409);
    });

    it('refuses a banned account', function () {
        $user = chessUser('bad');
        $user->forceFill(['is_banned' => true])->save();

        $this->actingAs($user, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->assertForbidden();
    });
});

describe('moves', function () {
    beforeEach(function () {
        $this->white = chessUser('white_p');
        $this->black = chessUser('black_p');
        $this->code = chessStarted($this->white, $this->black);
    });

    it('plays a move and passes the turn', function () {
        chessPlay($this->code, $this->white, $this->black, 'e2e4')
            ->assertJsonPath('data.moves', ['e2e4'])
            ->assertJsonPath('data.turn', 'b')
            ->assertJsonPath('data.fen', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    });

    it('enforces the turn and refuses a spectator', function () {
        $this->actingAs($this->black, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/moves", ['move' => 'e7e5', 'ply' => 0])
            ->assertStatus(409)->assertJsonPath('message', 'ليس دورك');
        $this->actingAs(chessUser('watcher'), 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/moves", ['move' => 'e2e4', 'ply' => 0])
            ->assertForbidden();
    });

    it('refuses an illegal move with 422 and keeps the game', function (string $uci) {
        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/moves", ['move' => $uci, 'ply' => 0])
            ->assertStatus(422);
        expect(chessGame($this->code)->moves)->toBe('');
    })->with(['e2e5', 'e1e2', 'e7e5', 'b1d2', 'e2e4q', 'a1a3']);

    it('validates the move and the ply', function (array $body) {
        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/moves", $body)
            ->assertStatus(422);
    })->with([
        'no move' => [['ply' => 0]],
        'not UCI' => [['move' => 'e4', 'ply' => 0]],
        'bad promotion' => [['move' => 'e7e8k', 'ply' => 0]],
        'no ply' => [['move' => 'e2e4']],
        'negative ply' => [['move' => 'e2e4', 'ply' => -1]],
    ]);

    it('applies a double submit once: the second carries a stale ply', function () {
        chessPlay($this->code, $this->white, $this->black, 'e2e4');
        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/moves", ['move' => 'e2e4', 'ply' => 0])
            ->assertStatus(409)->assertJsonPath('message', 'تغيّرت المباراة منذ آخر تحديث، أعد المحاولة');
        expect(chessGame($this->code)->ply)->toBe(1);
    });

    it("ends the game on checkmate: fool's mate, rated +16 / -16 between equals", function () {
        chessPlay($this->code, $this->white, $this->black, 'f2f3 e7e5 g2g4 d8h4')
            ->assertJsonPath('data.status', 'finished')
            ->assertJsonPath('data.winner', 'b')
            ->assertJsonPath('data.end_reason', 'checkmate')
            ->assertJsonPath('data.rated', true)
            ->assertJsonPath('data.rating_change', ['white' => -16, 'black' => 16])
            ->assertJsonPath('data.turn_deadline_at', null)
            ->assertJsonPath('data.clock.running', null);

        expect(ChessPlayer::query()->find($this->black->id)->only(['rating', 'wins', 'games']))->toBe(['rating' => 1216, 'wins' => 1, 'games' => 1])
            ->and(ChessPlayer::query()->find($this->white->id)->only(['rating', 'losses', 'games']))->toBe(['rating' => 1184, 'losses' => 1, 'games' => 1]);
        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/moves", ['move' => 'a2a3', 'ply' => 4])
            ->assertStatus(409);
    });

    it('draws by threefold repetition', function () {
        chessPlay($this->code, $this->white, $this->black, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8')
            ->assertJsonPath('data.status', 'finished')
            ->assertJsonPath('data.winner', null)
            ->assertJsonPath('data.end_reason', 'threefold')
            ->assertJsonPath('data.rating_change', ['white' => 0, 'black' => 0]);
        expect(ChessPlayer::query()->find($this->white->id)->draws)->toBe(1);
    });

    it('draws by stalemate', function () {
        chessPlay($this->code, $this->white, $this->black, 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6')
            ->assertJsonPath('data.end_reason', 'stalemate')->assertJsonPath('data.winner', null);
    });

    it('plays castling, en passant and promotion', function () {
        chessPlay($this->code, $this->white, $this->black, 'e2e4 d7d5 e4e5 f7f5 e5f6 g8h6 f6g7 e8f7 g7h8n f7g8 g1f3 a7a6 f1e2 a6a5 e1g1')
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.fen', 'rnbq1bkN/1pp1p2p/7n/p2p4/8/5N2/PPPPBPPP/RNBQ1RK1 b - - 1 8');
    });

    it('lets a player resign: the opponent wins, rated', function () {
        chessPlay($this->code, $this->white, $this->black, 'e2e4 e7e5');
        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/resign")->assertOk()
            ->assertJsonPath('data.winner', 'b')->assertJsonPath('data.end_reason', 'resign')->assertJsonPath('data.rated', true);
    });

    it('aborts a game resigned before both sides moved: unrated and unrecorded', function () {
        chessPlay($this->code, $this->white, $this->black, 'e2e4');
        $this->actingAs($this->black, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/resign")->assertOk()
            ->assertJsonPath('data.end_reason', 'aborted')->assertJsonPath('data.winner', null)->assertJsonPath('data.rated', false);
        expect(ChessPlayer::query()->sum('games'))->toBe(0);
    });
});

describe('draw offers', function () {
    beforeEach(function () {
        $this->white = chessUser('white_p');
        $this->black = chessUser('black_p');
        $this->code = chessStarted($this->white, $this->black);
        chessPlay($this->code, $this->white, $this->black, 'e2e4 e7e5');
    });

    $draw = fn (User $user, string $code, string $action) => test()->actingAs($user, 'sanctum')
        ->postJson("/api/v1/chess/games/{$code}/draw", ['action' => $action]);

    it('offers a draw and lets the opponent accept it', function () use ($draw) {
        $draw($this->white, $this->code, 'offer')->assertOk()->assertJsonPath('data.draw_offer', 'w');
        $draw($this->white, $this->code, 'accept')->assertStatus(409)->assertJsonPath('message', 'لا يوجد عرض تعادل من خصمك');
        $draw($this->black, $this->code, 'accept')->assertOk()
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.end_reason', 'agreement')
            ->assertJsonPath('data.winner', null)->assertJsonPath('data.rated', true)->assertJsonPath('data.draw_offer', null);
    });

    it('treats a counter-offer as acceptance', function () use ($draw) {
        $draw($this->black, $this->code, 'offer')->assertOk();
        $draw($this->white, $this->code, 'offer')->assertOk()->assertJsonPath('data.end_reason', 'agreement');
    });

    it('declines an offer explicitly or by moving', function () use ($draw) {
        $draw($this->white, $this->code, 'offer');
        $draw($this->black, $this->code, 'decline')->assertOk()->assertJsonPath('data.draw_offer', null)->assertJsonPath('data.status', 'active');

        $draw($this->black, $this->code, 'offer');
        chessPlay($this->code, $this->white, $this->black, 'g1f3', 2)->assertJsonPath('data.draw_offer', null);
    });

    it('keeps the offerer\'s own offer when the offerer moves', function () use ($draw) {
        $draw($this->white, $this->code, 'offer');
        chessPlay($this->code, $this->white, $this->black, 'g1f3', 2)->assertJsonPath('data.draw_offer', 'w');
    });

    it('refuses a spectator and a finished game', function () use ($draw) {
        $draw(chessUser('watcher'), $this->code, 'offer')->assertForbidden();
        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$this->code}/resign");
        $draw($this->black, $this->code, 'offer')->assertStatus(409);
        $draw($this->black, $this->code, 'maybe')->assertStatus(422);
    });
});

describe('clocks', function () {
    beforeEach(function () {
        $this->freezeTime();
        $this->white = chessUser('white_p');
        $this->black = chessUser('black_p');
    });

    it('starts the banks after both first moves, then charges the time thought and adds the increment', function () {
        $code = chessStarted($this->white, $this->black);
        $this->travel(20)->seconds();
        chessPlay($code, $this->white, $this->black, 'e2e4')->assertJsonPath('data.clock', ['white_ms' => 300000, 'black_ms' => 300000, 'running' => null]);
        $this->travel(30)->seconds();
        chessPlay($code, $this->white, $this->black, 'e7e5', 1)->assertJsonPath('data.clock.running', 'w');
        $this->travel(10)->seconds();
        chessPlay($code, $this->white, $this->black, 'g1f3', 2)
            ->assertJsonPath('data.clock', ['white_ms' => 293000, 'black_ms' => 300000, 'running' => 'b']);

        $response = $this->getJson("/api/v1/chess/games/{$code}");
        expect(strtotime($response->json('data.turn_deadline_at')) - strtotime($response->json('data.server_now')))->toBe(300);
    });

    it('aborts a live game whose first move never came', function () {
        $code = chessStarted($this->white, $this->black);
        $this->travel(ChessGame::FIRST_MOVE_SECONDS + 1)->seconds();

        $this->getJson("/api/v1/chess/games/{$code}")->assertOk()
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.end_reason', 'aborted')
            ->assertJsonPath('data.rated', false);
    });

    it('settles a flag fall lazily when the game is read: the side to move loses', function () {
        $code = chessStarted($this->white, $this->black);
        chessPlay($code, $this->white, $this->black, 'e2e4 e7e5');
        $this->travel(301)->seconds();

        $this->getJson("/api/v1/chess/games/{$code}")->assertOk()
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.end_reason', 'timeout')
            ->assertJsonPath('data.winner', 'b')->assertJsonPath('data.clock.white_ms', 0);
        Event::assertDispatched(ChessGameUpdated::class, fn ($e) => $e->code === $code && $e->game['end_reason'] === 'timeout');
    });

    it('settles a flag fall before a late move, and refuses the move', function () {
        $code = chessStarted($this->white, $this->black);
        chessPlay($code, $this->white, $this->black, 'e2e4 e7e5');
        $this->travel(301)->seconds();

        $this->actingAs($this->white, 'sanctum')->postJson("/api/v1/chess/games/{$code}/moves", ['move' => 'g1f3', 'ply' => 2])
            ->assertStatus(409);
        expect(chessGame($code)->only(['status', 'end_reason', 'winner']))->toBe(['status' => 'finished', 'end_reason' => 'timeout', 'winner' => 'b']);
    });

    it('keeps the clock while there is time left', function () {
        $code = chessStarted($this->white, $this->black);
        chessPlay($code, $this->white, $this->black, 'e2e4 e7e5');
        $this->travel(299)->seconds();

        $this->getJson("/api/v1/chess/games/{$code}")->assertJsonPath('data.status', 'active');
    });

    it('draws a flag fall when the opponent could never mate', function (int $ply, string $fen, ?string $winner, string $reason) {
        $game = ChessGame::factory()->create([
            'creator_id' => $this->white->id, 'white_id' => $this->white->id, 'black_id' => $this->black->id,
            'status' => ChessGame::ACTIVE, 'moves' => 'e2e4', 'ply' => $ply, 'fen' => $fen,
            'white_ms' => 1000, 'black_ms' => 1000, 'turn_started_ms' => now()->getTimestampMs(),
        ]);
        ChessPlayer::factory()->for($this->white)->create();
        ChessPlayer::factory()->for($this->black)->create();
        $this->travel(2)->seconds();

        $this->getJson("/api/v1/chess/games/{$game->code}")->assertOk()
            ->assertJsonPath('data.winner', $winner)->assertJsonPath('data.end_reason', $reason)->assertJsonPath('data.rated', true);
    })->with([
        'white flags, black has a bare king' => [40, '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', null, 'timeout_insufficient'],
        'white flags, black has a lone knight' => [40, '4k3/8/8/2n5/8/8/8/R3K3 w - - 0 1', null, 'timeout_insufficient'],
        'black flags, white has a rook' => [41, '4k3/8/8/8/8/8/8/R3K3 b - - 0 1', 'w', 'timeout'],
        'white flags, black has a pawn' => [40, '4k3/4p3/8/8/8/8/8/R3K3 w - - 0 1', 'b', 'timeout'],
    ]);

    it('preserves clocks for existing daily games', function () {
        $code = ChessGame::factory()->create([
            'creator_id' => $this->white->id, 'white_id' => $this->white->id, 'black_id' => $this->black->id,
            'status' => ChessGame::ACTIVE, 'pace' => 'daily', 'initial_seconds' => 86400, 'increment_seconds' => 0,
            'white_ms' => 86400000, 'black_ms' => 86400000, 'turn_started_ms' => now()->getTimestampMs(),
            'turn_deadline_at' => now()->addDay(),
        ])->code;
        $this->travel(23)->hours();
        chessPlay($code, $this->white, $this->black, 'e2e4')->assertJsonPath('data.clock', ['white_ms' => 86400000, 'black_ms' => 86400000, 'running' => 'b']);
        $this->travel(23)->hours();
        chessPlay($code, $this->white, $this->black, 'e7e5', 1)->assertJsonPath('data.status', 'active');
        $this->travel(86401)->seconds();

        $this->getJson("/api/v1/chess/games/{$code}")->assertJsonPath('data.end_reason', 'timeout')->assertJsonPath('data.winner', 'b');
    });

    it('sweeps timed-out and expired games nobody reads', function () {
        $active = chessStarted($this->white, $this->black, 'rapid');
        chessPlay($active, $this->white, $this->black, 'e2e4 e7e5 g1f3');
        $waiting = $this->actingAs($this->white, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');

        $this->travel(602)->seconds();
        $fresh = $this->actingAs($this->black, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');

        $this->artisan('chess:sweep')->expectsOutput('Settled 2 chess games.')->assertSuccessful();

        expect(chessGame($active)->only(['status', 'end_reason', 'winner']))->toBe(['status' => 'finished', 'end_reason' => 'timeout', 'winner' => 'w'])
            ->and(chessGame($waiting)->only(['status', 'end_reason']))->toBe(['status' => 'cancelled', 'end_reason' => 'expired'])
            ->and(chessGame($fresh)->status)->toBe('waiting');
    });

    it('is scheduled every minute', function () {
        $events = collect(app(Schedule::class)->events())
            ->filter(fn ($event) => str_contains((string) $event->command, 'chess:sweep'));

        expect($events)->toHaveCount(1)->and($events->first()->expression)->toBe('* * * * *')
            ->and($events->first()->withoutOverlapping)->toBeTrue();
    });
});

describe('realtime', function () {
    it('broadcasts every change on the game channel', function () {
        $white = chessUser('white_p');
        $black = chessUser('black_p');
        $code = chessStarted($white, $black);
        chessPlay($code, $white, $black, 'e2e4');

        Event::assertDispatched(ChessGameUpdated::class, function (ChessGameUpdated $e) use ($code) {
            return $e->code === $code && $e->game['moves'] === ['e2e4'] && $e->game['version'] === 3
                && $e->broadcastAs() === 'chess.state'
                && $e->broadcastOn()[0]->name === "chess.game.{$code}"
                && array_keys($e->broadcastWith()) === ['game'];
        });
    });

    it('reports a failing broadcaster and still answers the move', function () {
        Event::swap(Event::getFacadeRoot()->dispatcher);
        Exceptions::fake();
        Broadcast::extend('chess-down', fn () => new class extends Broadcaster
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
        config(['broadcasting.default' => 'chess-down', 'broadcasting.connections.chess-down' => ['driver' => 'chess-down']]);

        $white = chessUser('white_p');
        $black = chessUser('black_p');
        $code = chessStarted($white, $black);

        $this->actingAs($white, 'sanctum')->postJson("/api/v1/chess/games/{$code}/moves", ['move' => 'e2e4', 'ply' => 0])
            ->assertOk()->assertJsonPath('data.moves', ['e2e4']);
        Exceptions::assertReported(fn (RuntimeException $e) => $e->getMessage() === 'reverb is down');
    });
});

describe('leaderboard and profiles', function () {
    it('orders rated players of good standing by rating, with competition ranks', function () {
        chessUser('top', ['rating' => 1500, 'games' => 10, 'wins' => 9]);
        chessUser('tie_a', ['rating' => 1300, 'games' => 5, 'wins' => 4]);
        chessUser('tie_b', ['rating' => 1300, 'games' => 5, 'wins' => 3]);
        chessUser('low', ['rating' => 1100, 'games' => 3]);
        chessUser('unrated', []);
        chessUser('arbaa_only');
        $banned = chessUser('banned', ['rating' => 2000, 'games' => 9]);
        $banned->forceFill(['is_banned' => true])->save();
        chessUser('gone', ['rating' => 1900, 'games' => 9])->delete();

        $this->getJson('/api/v1/chess/leaderboard')->assertOk()
            ->assertJsonPath('meta.pagination', ['current_page' => 1, 'last_page' => 1, 'per_page' => 50, 'total' => 4])
            ->assertJsonPath('data.*.handle', ['top', 'tie_a', 'tie_b', 'low'])
            ->assertJsonPath('data.*.rank', [1, 2, 2, 4]);

        $this->getJson('/api/v1/chess/players/TOP')->assertOk()
            ->assertJsonPath('data.player.handle', 'top')->assertJsonPath('data.player.rank', 1)
            ->assertJsonPath('data.recent', []);
        $this->getJson('/api/v1/chess/players/unrated')->assertOk()->assertJsonPath('data.player.rank', null);
        $this->getJson('/api/v1/chess/players/arbaa_only')->assertNotFound();
        $this->getJson('/api/v1/chess/players/banned')->assertNotFound();
        $this->getJson('/api/v1/chess/players/gone')->assertNotFound();
        $this->getJson('/api/v1/chess/leaderboard?page=0')->assertStatus(422);
    });

    it('shows a profile with its last finished games', function () {
        $white = chessUser('white_p');
        $black = chessUser('black_p');
        $code = chessStarted($white, $black);
        chessPlay($code, $white, $black, 'f2f3 e7e5 g2g4 d8h4');

        $this->getJson('/api/v1/chess/players/white_p')->assertOk()
            ->assertJsonPath('data.player.losses', 1)
            ->assertJsonPath('data.recent.0.code', $code);
    });
});

describe('pages', function () {
    it('renders the game, an online game, the leaderboard and a profile', function () {
        $one = chessUser('one', ['rating' => 1250, 'games' => 1, 'wins' => 1]);
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');
        app('auth')->forgetGuards();

        $this->get('/games/chess')->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Chess/Index'));
        $this->get("/games/chess/play/{$code}")->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Chess/Online')->where('game.code', $code));
        $this->get('/games/chess/leaderboard')->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Chess/Leaderboard')->has('players', 1)->where('players.0.handle', 'one'));
        $this->get('/games/chess/players/one')->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Chess/Player')->where('player.handle', 'one')->has('recent', 0));
    });

    it('answers 404 for an unknown game or handle', function () {
        $this->get('/games/chess/play/zzzzzzzz')->assertNotFound();
        $this->get('/games/chess/play/BAD')->assertNotFound();
        $this->get('/games/chess/players/nobody')->assertNotFound();
    });

    it('keeps games and profiles out of the index, and the leaderboard in it', function () {
        $one = chessUser('one', []);
        $code = $this->actingAs($one, 'sanctum')->postJson('/api/v1/chess/games', ['pace' => 'blitz'])->json('data.code');
        app('auth')->forgetGuards();

        expect($this->get("/games/chess/play/{$code}")->getContent())->toContain('noindex')
            ->and($this->get('/games/chess/players/one')->getContent())->toContain('noindex')
            ->and($this->get('/games/chess/leaderboard')->getContent())->not->toContain('noindex')
            ->and($this->get('/games/chess')->getContent())->not->toContain('noindex');
    });
});
