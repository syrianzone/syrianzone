<?php

use App\Support\Cards\IllegalAction;
use App\Support\Race\Barsis;
use App\Support\Race\Ludo;

/*
|--------------------------------------------------------------------------
| The server referee agrees with the offline rules
|--------------------------------------------------------------------------
|
| tests/fixtures/{ludo,barsis}-parity.json are written by the TypeScript
| engines (resources/js/Pages/Games/_lib/race.parity.test.ts): whole games
| with chosen dice and shells. Replayed here, every action must be accepted or
| refused alike and leave the same state, the same legal moves and the same
| computer choice; the board squares must match too.
|
*/

/**
 * @return array{games: list<array{players: int, steps: list<array<string, mixed>>}>, squares: list<list<mixed>>}
 */
function raceFixture(string $name): array
{
    return json_decode((string) file_get_contents(base_path("tests/fixtures/{$name}-parity.json")), true, flags: JSON_THROW_ON_ERROR);
}

/** Keys sorted all the way down, so key order does not count. */
function raceSorted(mixed $value): mixed
{
    if (! is_array($value)) {
        return $value;
    }
    $value = array_map(raceSorted(...), $value);
    if (! array_is_list($value)) {
        ksort($value);
    }

    return $value;
}

/**
 * @param  Closure(int): array<string, mixed>  $create
 * @param  Closure(array<string, mixed>, array<string, mixed>): array<string, mixed>  $apply
 * @param  Closure(array<string, mixed>): list<array<string, int>>  $legal
 * @param  Closure(array<string, mixed>): (array<string, int>|null)  $bot
 */
function raceReplay(array $game, Closure $create, Closure $apply, Closure $legal, Closure $bot): void
{
    $state = $create($game['players']);
    foreach ($game['steps'] as $i => $step) {
        $refused = false;
        try {
            $state = $apply($state, $step['action']);
        } catch (IllegalAction) {
            $refused = true;
        }
        $where = "players {$game['players']}, step {$i}";
        expect($refused)->toBe($step['refused'], $where)
            ->and(raceSorted($state))->toBe(raceSorted($step['state']), $where)
            ->and(raceSorted($legal($state)))->toBe(raceSorted($step['legal']), $where)
            ->and(raceSorted($bot($state)))->toBe(raceSorted($step['bot']), $where);
    }
}

it('replays every ludo game step for step', function () {
    $fixture = raceFixture('ludo');
    expect($fixture['games'])->toHaveCount(3);

    foreach ($fixture['games'] as $game) {
        raceReplay(
            $game,
            Ludo::createGame(...),
            fn (array $s, array $a) => $a['type'] === 'roll' ? Ludo::roll($s, $a['value']) : Ludo::move($s, $a['piece']),
            Ludo::legalMoves(...),
            Ludo::chooseMove(...),
        );
    }
});

it('replays every barsis game step for step', function () {
    $fixture = raceFixture('barsis');
    expect($fixture['games'])->toHaveCount(3);

    foreach ($fixture['games'] as $game) {
        raceReplay(
            $game,
            Barsis::createGame(...),
            fn (array $s, array $a) => $a['type'] === 'roll' ? Barsis::roll($s, $a['ups']) : Barsis::move($s, $a['piece'], $a['index'] ?? 0),
            Barsis::legalMoves(...),
            Barsis::chooseMove(...),
        );
    }
});

it('maps positions to the same board squares', function () {
    foreach (raceFixture('ludo')['squares'] as $color => $squares) {
        foreach ($squares as $i => $square) {
            expect(Ludo::squareOf($color, $i - 1))->toBe($square);
        }
    }
    foreach (raceFixture('barsis')['squares'] as $arm => $squares) {
        foreach ($squares as $i => $square) {
            expect(Barsis::squareOf($arm, $i - 1))->toBe($square);
        }
    }
});

it('draws a whole turn of throws, ending on a 2, 3 or 4', function () {
    for ($n = 0; $n < 200; $n++) {
        $ups = Barsis::drawThrows();
        $last = $ups[count($ups) - 1];
        foreach (array_slice($ups, 0, -1) as $up) {
            expect(Barsis::throwsAgain($up))->toBeTrue();
        }
        expect(Barsis::throwsAgain($last) && count($ups) < Barsis::MAX_THROWS)->toBeFalse();
        // The rules accept what the server draws.
        expect(Barsis::roll(Barsis::createGame(2), $ups)['throws'])->toBe($ups);
    }
});
