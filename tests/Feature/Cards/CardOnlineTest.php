<?php

use App\Events\CardTableUpdated;
use App\Exceptions\Cards\CardActionException;
use App\Models\ArbaaPlayer;
use App\Models\CardPlayer;
use App\Models\CardTable;
use App\Models\User;
use App\Services\Cards\CardTables;
use App\Support\Cards\Cards;
use App\Support\Cards\TrixGame;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Event;

/*
|--------------------------------------------------------------------------
| Online «طرنيب» and «تركس»
|--------------------------------------------------------------------------
|
| Seats and the lobby, hidden hands, the server referee through the API, the
| computer in empty seats, turn clocks (away and reclaim), abandonment,
| ratings, the leaderboard, the pages and the realtime payload.
|
*/

/** A signed-in account with a games handle. */
function cardUser(string $handle): User
{
    $user = User::factory()->create();
    ArbaaPlayer::factory()->for($user)->handle($handle)->create();

    return $user;
}

/** Open a table as `$creator` (seat 0); answers its code. */
function cardTable(User $creator, string $game = 'tarneeb', array $body = []): string
{
    return test()->actingAs($creator, 'sanctum')->postJson("/api/v1/cards/{$game}/tables", $body)->assertCreated()->json('data.code');
}

function cardRow(string $code): CardTable
{
    return CardTable::query()->where('code', $code)->firstOrFail();
}

/**
 * Every card id in the JSON, as a quoted string.
 *
 * @return list<string>
 */
function cardIdsIn(string $json): array
{
    preg_match_all('/"([SHDC](?:1[0-3]|[1-9]))"/', $json, $m);

    return array_values(array_unique($m[1]));
}

/**
 * Play a whole table to its end through the service: the computer's choice
 * for every seat, people included, travelling past each due step.
 */
function cardPlayOut(string $code, array $users): CardTable
{
    $tables = app(CardTables::class);
    for ($i = 0; $i < 5000; $i++) {
        $table = cardRow($code);
        if ($table->status !== CardTable::ACTIVE) {
            return $table;
        }
        $engine = CardTables::engine($table->game);
        $seat = $engine->turn($table->state);
        $user = $seat === null ? null : ($users[$seat] ?? null);
        if ($user !== null && ! $table->isAway($seat)) {
            $tables->act($user, $table->game, $code, $table->step, $engine->bot($table->state, $seat));
        } else {
            test()->travelTo(Illuminate\Support\Carbon::createFromTimestampMs((int) $table->due_at_ms));
            $tables->show($table->game, $code);
        }
    }

    return cardRow($code);
}

beforeEach(function () {
    Event::fake([CardTableUpdated::class]);
});

describe('routes', function () {
    it('keeps every write behind sign-in', function (string $method, string $uri) {
        $this->json($method, $uri, ['step' => 0, 'type' => 'pass'])->assertStatus(401)->assertJsonPath('code', 'unauthenticated');
    })->with([
        ['GET', '/api/v1/cards/tarneeb/me'],
        ['PUT', '/api/v1/cards/trix/me'],
        ['POST', '/api/v1/cards/tarneeb/tables'],
        ['POST', '/api/v1/cards/tarneeb/tables/abcd1234/join'],
        ['POST', '/api/v1/cards/tarneeb/tables/abcd1234/leave'],
        ['POST', '/api/v1/cards/tarneeb/tables/abcd1234/start'],
        ['POST', '/api/v1/cards/trix/tables/abcd1234/actions'],
        ['POST', '/api/v1/cards/trix/tables/abcd1234/reclaim'],
        ['POST', '/api/v1/cards/trix/tables/abcd1234/cancel'],
    ]);

    it('knows only tarneeb and trix', function () {
        $this->getJson('/api/v1/cards/poker/tables')->assertNotFound();
        $this->getJson('/api/v1/cards/trix/tables')->assertOk()->assertJsonPath('data', []);
    });

    it('settles tables every minute', function () {
        $events = collect(app(Schedule::class)->events())->map(fn ($e) => $e->command ?? '')->filter(fn ($c) => str_contains($c, 'cards:sweep'));
        expect($events)->toHaveCount(1);
    });
});

describe('seats', function () {
    it('needs a handle to open a table', function () {
        $this->actingAs(User::factory()->create(), 'sanctum')->postJson('/api/v1/cards/tarneeb/tables')
            ->assertStatus(409)->assertJsonPath('message', CardActionException::noHandle()->getMessage());
    });

    it('seats players, lets them move and leave, and starts when the fourth sits', function () {
        [$a, $b, $c, $d] = [cardUser('aa1'), cardUser('bb2'), cardUser('cc3'), cardUser('dd4')];
        $code = cardTable($a);

        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join", ['seat' => 2])
            ->assertOk()->assertJsonPath('data.my_seat', 2)->assertJsonPath('data.seats.2.player.handle', 'bb2');
        $this->actingAs($c, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join", ['seat' => 2])
            ->assertStatus(409)->assertJsonPath('message', CardActionException::seatTaken()->getMessage());
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join", ['seat' => 1])
            ->assertOk()->assertJsonPath('data.my_seat', 1)->assertJsonPath('data.seats.2.player', null);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/leave")->assertOk()->assertJsonPath('data.my_seat', null);
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/leave")->assertStatus(409)->assertJsonPath('message', CardActionException::creatorStays()->getMessage());

        foreach ([$b, $c] as $user) {
            $this->actingAs($user, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join")->assertOk()->assertJsonPath('data.status', 'waiting');
        }
        $this->actingAs($d, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join")
            ->assertOk()->assertJsonPath('data.status', 'active')->assertJsonPath('data.rated', true)->assertJsonCount(13, 'data.hand');
        $this->actingAs(cardUser('ee5'), 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join")
            ->assertStatus(409)->assertJsonPath('message', CardActionException::notWaiting()->getMessage());
    });

    it('lets only the creator start or cancel, and fills empty seats with the computer', function () {
        [$a, $b] = [cardUser('aa1'), cardUser('bb2')];
        $code = cardTable($a, 'trix', ['teams' => true]);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/join", ['seat' => 2])->assertOk();
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/start")->assertForbidden()->assertJsonPath('message', CardActionException::notCreator()->getMessage());

        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/start")->assertOk()
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.teams', true)
            ->assertJsonPath('data.seats.1.bot', true)
            ->assertJsonPath('data.seats.3.bot', true)
            ->assertJsonPath('data.seats.2.bot', false)
            // Partners on one team: nobody to be rated against.
            ->assertJsonPath('data.rated', false);
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/cancel")->assertStatus(409)->assertJsonPath('message', CardActionException::notWaiting()->getMessage());
    });

    it('expires a table nobody started, and limits open tables', function () {
        $a = cardUser('aa1');
        $code = cardTable($a);
        cardTable($a);
        $this->actingAs($a, 'sanctum')->postJson('/api/v1/cards/tarneeb/tables')->assertStatus(409)->assertJsonPath('message', CardActionException::tooManyWaiting(CardTables::MAX_WAITING)->getMessage());

        $this->travel(CardTables::WAITING_MS + 1000)->milliseconds();
        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertOk()
            ->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.end_reason', 'expired');
    });
});

describe('hidden hands', function () {
    it('sends each player its own hand and nobody else\'s, and spectators none', function (string $game) {
        [$a, $b] = [cardUser('aa1'), cardUser('bb2')];
        $code = cardTable($a, $game);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/{$game}/tables/{$code}/join", ['seat' => 1])->assertOk();
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/{$game}/tables/{$code}/start")->assertOk();

        $state = cardRow($code)->state;
        $engine = CardTables::engine($game);
        foreach ([0 => $a, 1 => $b] as $seat => $user) {
            $response = $this->actingAs($user, 'sanctum')->getJson("/api/v1/cards/{$game}/tables/{$code}")->assertOk();
            expect($response->json('data.hand'))->toBe($engine->hand($state, $seat))
                ->and(cardIdsIn($response->getContent()))->toEqualCanonicalizing($engine->hand($state, $seat));
            app('auth')->forgetGuards();
        }

        $spectator = $this->getJson("/api/v1/cards/{$game}/tables/{$code}")->assertOk();
        expect($spectator->json('data.hand'))->toBeNull()
            ->and($spectator->json('data.legal'))->toBeNull()
            ->and(cardIdsIn($spectator->getContent()))->toBe([])
            ->and($spectator->json('data.state.'.($game === 'trix' ? 'hand_sizes' : 'round.hand_sizes')))->toBe([13, 13, 13, 13]);

        // The page props are the viewer's own too.
        $this->get("/games/{$game}/play/{$code}")->assertOk()
            ->assertInertia(fn ($page) => $page->component('Games/Cards/Online')->where('table.hand', null));
    })->with(['tarneeb', 'trix']);

    it('broadcasts the version only', function () {
        $a = cardUser('aa1');
        $code = cardTable($a);
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/start")->assertOk();

        Event::assertDispatched(CardTableUpdated::class, function (CardTableUpdated $event) use ($code) {
            return $event->code === $code && $event->broadcastWith() === ['code' => $code, 'version' => $event->version]
                && $event->broadcastOn()[0]->name === "cards.table.{$code}";
        });
    });
});

describe('play', function () {
    it('refuses out of turn, stale and illegal actions, and applies a legal one', function () {
        [$a, $b] = [cardUser('aa1'), cardUser('bb2')];
        $code = cardTable($a);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join", ['seat' => 1])->assertOk();
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/start")->assertOk();

        // Dealer 0: bidding opens with seat 1.
        $table = cardRow($code);
        expect(CardTables::engine('tarneeb')->turn($table->state))->toBe(1);
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/actions", ['step' => 0, 'type' => 'bid', 'value' => 7])
            ->assertStatus(409)->assertJsonPath('message', CardActionException::notYourTurn()->getMessage());
        app('auth')->forgetGuards();
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/actions", ['step' => 3, 'type' => 'bid', 'value' => 7])
            ->assertStatus(409)->assertJsonPath('message', CardActionException::stale()->getMessage());
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/actions", ['step' => 0, 'type' => 'trump', 'suit' => 'S'])
            ->assertStatus(422)->assertJsonPath('message', CardActionException::illegalMove()->getMessage());
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/actions", ['step' => 0, 'type' => 'bid', 'value' => 14])
            ->assertStatus(422);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/actions", ['step' => 0, 'type' => 'bid', 'value' => 8])
            ->assertOk()->assertJsonPath('data.step', 1)->assertJsonPath('data.state.round.high_bid', 8)->assertJsonPath('data.turn', 2);
        // Double submit: the same step again is stale.
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/actions", ['step' => 0, 'type' => 'bid', 'value' => 9])
            ->assertStatus(409)->assertJsonPath('message', CardActionException::stale()->getMessage());
    });

    it('lets the computer act for an empty seat once its beat has passed', function () {
        $a = cardUser('aa1');
        $code = cardTable($a);
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/start")->assertOk()->assertJsonPath('data.turn', 1);

        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertJsonPath('data.step', 0);
        $this->travel(CardTables::BOT_MS * 3 + 10)->milliseconds();
        // Seats 1, 2 and 3 bid or pass; then it is the creator's turn and the table waits.
        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertJsonPath('data.step', 3)->assertJsonPath('data.turn', 0)
            ->assertJsonPath('data.state.round.phase', 'bidding');
    });

    it('hands a timed-out seat to the computer until its player comes back', function () {
        [$a, $b] = [cardUser('aa1'), cardUser('bb2')];
        $code = cardTable($a);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join", ['seat' => 1])->assertOk();
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/start")->assertOk();
        app('auth')->forgetGuards();

        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertJsonPath('data.turn', 1)->assertJsonPath('data.deadline_at', fn ($at) => $at !== null);
        $this->travel(CardTables::TURN_MS + 10)->milliseconds();
        $after = $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertOk()->assertJsonPath('data.seats.1.away', true);
        expect($after->json('data.step'))->toBeGreaterThanOrEqual(1);

        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/reclaim")->assertOk()->assertJsonPath('data.seats.1.away', false);
    });

    it('ends a table unrated when every player has been away for five minutes', function () {
        $a = cardUser('aa1');
        $code = cardTable($a);
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/start")->assertOk();
        app('auth')->forgetGuards();

        // The computer bids for seats 1-3, then seat 0 runs out of time.
        $this->travel(CardTables::BOT_MS * 3 + CardTables::TURN_MS + 100)->milliseconds();
        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertJsonPath('data.status', 'active')->assertJsonPath('data.seats.0.away', true);
        $step = cardRow($code)->step;
        $this->travel(CardTables::ABANDON_MS - 1000)->milliseconds();
        // Nobody is at the table, so nothing moves.
        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")->assertJsonPath('data.step', $step);
        $this->travel(2000)->milliseconds();
        $this->artisan('cards:sweep')->assertSuccessful();
        $this->getJson("/api/v1/cards/tarneeb/tables/{$code}")
            ->assertJsonPath('data.status', 'finished')->assertJsonPath('data.end_reason', 'abandoned')->assertJsonPath('data.rated', false);
    });
});

describe('results', function () {
    it('plays a rated tarneeb match to 41 and moves both ratings by the same amount', function () {
        [$a, $b] = [cardUser('aa1'), cardUser('bb2')];
        $code = cardTable($a);
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/join", ['seat' => 1])->assertOk();
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/tarneeb/tables/{$code}/start")->assertOk();

        $table = cardPlayOut($code, [0 => $a, 1 => $b]);
        expect($table->status)->toBe(CardTable::FINISHED)
            ->and($table->end_reason)->toBe('complete')
            ->and($table->rated)->toBeTrue()
            ->and(max($table->result['totals']))->toBeGreaterThanOrEqual(41);

        $winner = $table->result['winner'];
        [$won, $lost] = $winner === 0 ? [$a, $b] : [$b, $a];
        $changes = $table->rating_changes;
        expect($changes[0])->toBe(-$changes[1])
            ->and(CardPlayer::query()->where('user_id', $won->id)->first())->rating->toBe(1200 + abs($changes[0]))->wins->toBe(1)
            ->and(CardPlayer::query()->where('user_id', $lost->id)->first())->losses->toBe(1);

        $this->getJson('/api/v1/cards/tarneeb/leaderboard')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.rank', 1)
            ->assertJsonPath('meta.pagination', ['current_page' => 1, 'last_page' => 1, 'per_page' => 50, 'total' => 2]);
        $this->getJson('/api/v1/cards/trix/leaderboard')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/cards/tarneeb/players/AA1')->assertOk()->assertJsonPath('data.player.handle', 'aa1')->assertJsonCount(1, 'data.recent');
        $this->get('/games/tarneeb/leaderboard')->assertOk()->assertInertia(fn ($page) => $page->component('Games/Cards/Leaderboard')->where('game', 'tarneeb')->has('players', 2));
        $this->get('/games/tarneeb/players/aa1')->assertOk()->assertInertia(fn ($page) => $page->component('Games/Cards/Player')->where('player.handle', 'aa1'));
    });

    it('plays a whole trix session alone at a table with the computer, unrated', function () {
        $a = cardUser('aa1');
        $code = cardTable($a, 'trix');
        $this->actingAs($a, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/start")->assertOk()->assertJsonPath('data.rated', false);

        $table = cardPlayOut($code, [0 => $a]);
        expect($table->status)->toBe(CardTable::FINISHED)
            ->and($table->end_reason)->toBe('complete')
            ->and(count($table->state['history']))->toBe(20)
            ->and($table->rating_changes)->toBeNull()
            ->and(CardPlayer::query()->count())->toBe(0);
    });
});

describe('pages', function () {
    it('keeps tables and profiles out of the index, and the leaderboard in it', function () {
        $a = cardUser('aa1');
        $code = cardTable($a, 'trix');
        app('auth')->forgetGuards();

        expect($this->get("/games/trix/play/{$code}")->getContent())->toContain('noindex')
            ->and($this->get('/games/trix/leaderboard')->getContent())->not->toContain('noindex');
        $this->get('/games/trix/play/zzzzzzzz')->assertNotFound();
        $this->get("/games/tarneeb/play/{$code}")->assertNotFound();
        $this->get('/games/trix/players/nobody')->assertNotFound();
    });
});

it('shows the points of a trix deal as it goes, and those of the trix contract only once it ends', function () {
    $engine = new TrixGame;
    $opened = $engine->start([]);
    $named = fn (string $contract): array => $engine->act($opened, $engine->turn($opened), ['type' => 'contract', 'contract' => $contract]);

    $state = $named('tricks');
    expect($engine->view($state)['deal']['points'])->toBe([0, 0, 0, 0]);
    while ($engine->tricksPlayed($state) < 2) {
        $seat = $engine->turn($state);
        $state = $engine->act($state, $seat, $engine->bot($state, $seat));
    }
    $view = $engine->view($state)['deal'];
    expect($view['points'])->toBe(array_map(fn (int $taken) => -15 * $taken, $view['taken']))
        ->and(array_sum($view['points']))->toBe(-30)
        ->and($engine->view($named('trix'))['deal']['points'])->toBeNull();
});

describe('doubling in trix', function () {
    /** A trix table: `aa1` in seat 0 is the king, `bb2` sits in 1 and the computer in 2 and 3; `$holder` holds every heart. */
    function doublingTable(string $contract, int $holder = 1): array
    {
        [$a, $b] = [cardUser('aa1'), cardUser('bb2')];
        $code = cardTable($a, 'trix');
        test()->actingAs($b, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/join", ['seat' => 1])->assertOk();
        test()->actingAs($a, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/start")->assertOk();
        $table = cardRow($code);
        $hands = array_chunk(Cards::deck(), 13);
        [$hands[1], $hands[$holder]] = [$hands[$holder], $hands[1]];
        $table->state = [...$table->state, 'first_king' => 0, 'hands' => $hands];
        $table->save();
        test()->actingAs($a, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/actions", ['step' => 0, 'type' => 'contract', 'contract' => $contract])->assertOk();

        return [$code, $a, $b];
    }

    it('asks only the holder, and shows nobody else that anyone was asked or has said', function () {
        [$code, $a, $b] = doublingTable('kingOfHearts');
        $uri = "/api/v1/cards/trix/tables/{$code}";
        $seen = function (?User $viewer) use ($uri): array {
            app('auth')->forgetGuards();
            $viewer === null ?: $this->actingAs($viewer, 'sanctum');

            return Arr::except($this->getJson($uri)->assertOk()->json('data'), 'server_now');
        };

        $king = $seen($a);
        $watcher = $seen(null);
        expect($king['turn'])->toBeNull()->and($king['state']['deal']['phase'])->toBe('doubling')->and($king['legal']['doubles'])->toBe([])
            ->and(cardIdsIn(json_encode($king)))->toEqualCanonicalizing($king['hand']);
        $this->actingAs($a, 'sanctum')->postJson("{$uri}/actions", ['step' => 1, 'type' => 'double', 'cards' => []])
            ->assertStatus(409)->assertJsonPath('message', CardActionException::notYourTurn()->getMessage());

        $holder = $seen($b);
        expect($holder['legal']['doubles'])->toBe(['H13'])->and($holder['legal']['cards'])->toBe([])
            ->and($holder['deadline_at'])->not->toBeNull()
            ->and(Arr::except($holder, ['my_seat', 'hand', 'legal']))->toBe(Arr::except($watcher, ['my_seat', 'hand', 'legal']));

        $this->travel(5)->seconds();
        $say = fn (array $body) => $this->actingAs($b, 'sanctum')->postJson("{$uri}/actions", ['step' => 1, 'type' => 'double', ...$body]);
        $say([])->assertStatus(422)->assertJsonValidationErrors('cards');
        $say(['cards' => ['H99']])->assertStatus(422)->assertJsonValidationErrors('cards.0');
        $say(['cards' => ['H12']])->assertStatus(422)->assertJsonPath('message', CardActionException::illegalMove()->getMessage());
        $say(['cards' => ['H13', 'H13']])->assertStatus(422);
        Event::fake([CardTableUpdated::class]);
        $say(['cards' => ['H13']])->assertOk()->assertJsonPath('data.legal.doubles', []);
        $say(['cards' => []])->assertStatus(409);
        Event::assertNotDispatched(CardTableUpdated::class);
        expect($seen($a))->toBe($king)->and($seen(null))->toBe($watcher);

        $this->travel(CardTables::DOUBLING_MS)->milliseconds();
        $shown = $seen(null);
        expect($shown['state']['deal']['phase'])->toBe('playing')->and($shown['turn'])->toBe(0)
            ->and($shown['state']['deal']['doubled'])->toBe([['seat' => 1, 'card' => 'H13', 'held' => true]]);
    });

    it('gives the same time to say whoever holds the card, and does not call a silent holder away', function (int $holder) {
        $this->freezeTime();
        [$code] = doublingTable('kingOfHearts', $holder);
        $row = cardRow($code);
        expect($row->due_at_ms - now()->getTimestampMs())->toBe(CardTables::DOUBLING_MS)->and($row->step)->toBe(1);

        app('auth')->forgetGuards();
        $this->travel(CardTables::DOUBLING_MS)->milliseconds();
        $table = $this->getJson("/api/v1/cards/trix/tables/{$code}")->assertJsonPath('data.state.deal.phase', 'playing')->assertJsonPath('data.step', 2);
        expect(array_column($table->json('data.seats'), 'away'))->toBe([false, false, false, false]);
    })->with(['the king' => 0, 'another player' => 1, 'the computer' => 2]);

    it('keeps the window as it was when a player comes back during it', function () {
        [$code, , $b] = doublingTable('kingOfHearts');
        $table = cardRow($code);
        $table->away = [null, now()->getTimestampMs(), null, null];
        $table->save();
        $this->travel(5)->seconds();
        $this->actingAs($b, 'sanctum')->postJson("/api/v1/cards/trix/tables/{$code}/reclaim")->assertOk()->assertJsonPath('data.legal.doubles', ['H13']);
        expect(cardRow($code)->due_at_ms)->toBe($table->due_at_ms);
    });

    it('asks every holder at once, and keeps the doubled cards on show before a computer leads', function () {
        $engine = new TrixGame;
        $state = $engine->act([...$engine->start([]), 'first_king' => 2, 'hands' => array_chunk(Cards::deck(), 13)], 2, ['type' => 'contract', 'contract' => 'queens']);
        expect($engine->asked($state))->toBe([2, 3, 0, 1]);

        foreach ([3, 1, 0, 2] as $seat) {
            $state = $engine->act($state, $seat, ['type' => 'double', 'cards' => $seat === 3 ? ['C12'] : []]);
            expect($engine->turn($state))->toBeNull()->and($engine->legal($state, $seat)['doubles'])->toBe([])
                ->and($engine->tricksPlayed($state))->toBe(0)->and($engine->view($state)['deal']['doubled'])->toBe([]);
        }
        expect($engine->asked($state))->toBe([]);
        $state = $engine->advance($state);
        expect($engine->turn($state))->toBe(2)->and($engine->asked($state))->toBeNull()
            ->and($engine->tricksPlayed($state))->toBe(1)->and($engine->view($state)['deal']['doubled'])->toBe([['seat' => 3, 'card' => 'C12', 'held' => true]]);

        $led = $engine->act($state, 2, ['type' => 'play', 'card' => 'D1']);
        expect($engine->view($led)['deal']['doubled'][0]['held'])->toBeTrue();
        $thrown = $engine->act($led, 3, ['type' => 'play', 'card' => 'C12']);
        expect($engine->view($thrown)['deal']['doubled'])->toBe([['seat' => 3, 'card' => 'C12', 'held' => false]]);
    });

    it('lets the computer say for its own seats and for one that is away, and nobody for a player who said nothing', function () {
        [$code] = doublingTable('queens');
        $table = cardRow($code);
        $table->away = [null, now()->getTimestampMs(), null, null];
        $table->save();

        app('auth')->forgetGuards();
        $this->travel(CardTables::DOUBLING_MS)->milliseconds();
        $doubled = $this->getJson("/api/v1/cards/trix/tables/{$code}")->assertJsonPath('data.state.deal.phase', 'playing')->json('data.state.deal.doubled');
        expect(array_column($doubled, 'card'))->toBe(['H12', 'D12', 'C12']);
    });

    it('finishes a deal that was already open before cards could be doubled', function () {
        $engine = new TrixGame;
        $state = $engine->act([...$engine->start([]), 'first_king' => 0], 0, ['type' => 'contract', 'contract' => 'queens']);
        unset($state['deal']['asked'], $state['deal']['doubled']);
        $state['deal']['phase'] = 'playing';

        while (($seat = $engine->turn($state)) !== null) {
            $state = $engine->act($state, $seat, $engine->bot($state, $seat));
        }
        $deal = $engine->view($state)['deal'];
        expect($deal['phase'])->toBe('complete')->and($deal['doubled'])->toBe([])->and(array_sum($deal['points']))->toBe(-100);
    });
});

it('deals 52 distinct cards', function () {
    $hands = Cards::deal();
    expect($hands)->toHaveCount(4)->and(array_unique(array_merge(...$hands)))->toHaveCount(52);
});
