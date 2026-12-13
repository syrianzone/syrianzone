<?php

use App\Support\Arbaa\ArbaaRules;

/*
|--------------------------------------------------------------------------
| The server referee agrees with the offline rules
|--------------------------------------------------------------------------
|
| tests/fixtures/arbaa-parity.json is written by the TypeScript engine
| (resources/js/Pages/Games/_lib/arbaa.parity.test.ts). Every move list in it
| must replay here to the same outcome: legal or not, the winner, a draw, the
| side to move and the winning cells.
|
*/

/**
 * @return list<array{moves: string, valid: bool, winner: int|null, draw: bool, turn: int|null, line: list<int>}>
 */
function arbaaParityCases(): array
{
    return json_decode((string) file_get_contents(base_path('tests/fixtures/arbaa-parity.json')), true, flags: JSON_THROW_ON_ERROR);
}

it('replays every fixture case to the same outcome as the TypeScript engine', function () {
    $cases = arbaaParityCases();
    expect(count($cases))->toBeGreaterThan(60);

    foreach ($cases as $case) {
        $state = ArbaaRules::replay($case['moves']);
        $outcome = $state === null
            ? ['moves' => $case['moves'], 'valid' => false, 'winner' => null, 'draw' => false, 'turn' => null, 'line' => []]
            : [
                'moves' => $case['moves'],
                'valid' => true,
                'winner' => $state['winner'],
                'draw' => $state['draw'],
                'turn' => ArbaaRules::isOver($state) ? null : $state['turn'],
                'line' => $state['line'],
            ];

        expect($outcome)->toBe($case, "moves: '{$case['moves']}'");
    }
});

it('covers wins for both sides, a line of five, draws and invalid lists', function () {
    $cases = collect(arbaaParityCases());

    expect($cases->contains(fn ($c) => $c['winner'] === 1))->toBeTrue()
        ->and($cases->contains(fn ($c) => $c['winner'] === 2))->toBeTrue()
        ->and($cases->contains(fn ($c) => $c['draw']))->toBeTrue()
        ->and($cases->contains(fn ($c) => count($c['line']) > 4))->toBeTrue()
        ->and($cases->contains(fn ($c) => ! $c['valid']))->toBeTrue();
});

it('marks both lines when one disc finishes two at once', function () {
    $board = array_fill(0, ArbaaRules::CELLS, 0);
    // Bottom row (row 5): cells 35..41. Player 1 at 35,36,37 and the new disc at 38.
    foreach ([35, 36, 37, 38] as $cell) {
        $board[$cell] = 1;
    }
    // A vertical in column 3 (cells 17, 24, 31, 38).
    foreach ([17, 24, 31] as $cell) {
        $board[$cell] = 1;
    }

    expect(ArbaaRules::winningLine($board, 38))->toBe([17, 24, 31, 35, 36, 37, 38]);
});
