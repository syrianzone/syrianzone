<?php

use App\Support\Cards\IllegalAction;
use App\Support\Cards\Tarneeb;
use App\Support\Cards\TarneebAi;

/*
|--------------------------------------------------------------------------
| The server's tarneeb agrees with the offline game
|--------------------------------------------------------------------------
|
| tests/fixtures/tarneeb-parity.json is written by the TypeScript rules and
| computer player (resources/js/Pages/Games/_lib/tarneeb.parity.test.ts).
| Every round replays here step by step: the same legal bids and cards, the
| same computer choice, the same refusals, and the same score.
|
*/

/**
 * @return array<string, mixed>
 */
function tarneebParity(): array
{
    return json_decode((string) file_get_contents(base_path('tests/fixtures/tarneeb-parity.json')), true, flags: JSON_THROW_ON_ERROR);
}

/**
 * @param  array<string, mixed>  $round
 * @param  array{type: string, value?: int, suit?: string, card?: string}  $action
 * @return array<string, mixed>
 */
function tarneebApply(array $round, int $seat, array $action): array
{
    return match ($action['type']) {
        'bid' => Tarneeb::bid($round, $seat, $action['value']),
        'pass' => Tarneeb::pass($round, $seat),
        'trump' => Tarneeb::chooseTrump($round, $seat, $action['suit']),
        'play' => Tarneeb::playCard($round, $seat, $action['card']),
    };
}

/**
 * @param  array<string, mixed>  $round
 * @return array<string, mixed>
 */
function tarneebAiAction(array $round, int $seat): array
{
    return match ($round['phase']) {
        'bidding' => ($value = TarneebAi::chooseBid($round, $seat)) === null ? ['type' => 'pass'] : ['type' => 'bid', 'value' => $value],
        'trump' => ['type' => 'trump', 'suit' => TarneebAi::chooseTrump($round, $seat)],
        default => ['type' => 'play', 'card' => TarneebAi::choosePlay($round, $seat)],
    };
}

it('replays every round to the same options, computer choices, refusals and score', function () {
    $rounds = tarneebParity()['rounds'];
    expect(count($rounds))->toBeGreaterThanOrEqual(16);

    foreach ($rounds as $r => $case) {
        $round = Tarneeb::createRound($case['hands'], $case['dealer']);
        foreach ($case['steps'] as $s => $step) {
            $at = "round {$r} step {$s}";
            expect($round['turn'])->toBe($step['seat'], $at)
                ->and($round['phase'])->toBe($step['phase'], $at)
                ->and(Tarneeb::legalBids($round))->toBe($step['legal_bids'], $at)
                ->and(Tarneeb::legalPlays($round, $step['seat']))->toBe($step['legal_cards'], $at)
                ->and(tarneebAiAction($round, $step['seat']))->toBe($step['ai'], $at);

            foreach ($step['rejected'] as $attempt) {
                expect(fn () => tarneebApply($round, $attempt['seat'], $attempt['action']))
                    ->toThrow(IllegalAction::class);
            }
            $round = tarneebApply($round, $step['seat'], $step['action']);
        }

        $final = $case['final'];
        expect($round['phase'])->toBe('complete')
            ->and($round['declarer'])->toBe($final['declarer'], "round {$r}")
            ->and($round['auction']['high_bid'])->toBe($final['high_bid'])
            ->and($round['trump'])->toBe($final['trump'])
            ->and($round['tricks'])->toBe($final['tricks'])
            ->and(Tarneeb::isRedeal($round))->toBe($final['redeal'])
            ->and(Tarneeb::roundPoints($round))->toBe($final['points']);
    }
});

it('scores every contract like tarneebScore()', function () {
    foreach (tarneebParity()['scores'] as $case) {
        expect(Tarneeb::score($case['bid'], $case['declarer_team'], $case['tricks']))
            ->toBe($case['points'], json_encode($case));
    }
});

it('runs a match to 41 like applyRound()', function () {
    foreach (tarneebParity()['matches'] as $case) {
        $match = Tarneeb::createMatch();
        foreach ($case['points'] as $points) {
            $match = Tarneeb::applyRound($match, $points);
        }
        expect($match['scores'])->toBe($case['scores'])
            ->and($match['winner'])->toBe($case['winner'])
            ->and($match['dealer'])->toBe($case['dealer'])
            ->and($match['round'])->toBe($case['round']);
    }
});

it('refuses a card that is not in the hand', function () {
    $round = Tarneeb::createRound(array_chunk(App\Support\Cards\Cards::deck(), 13), 3);
    $round = Tarneeb::bid($round, 0, 7);
    foreach ([1, 2, 3] as $seat) {
        $round = Tarneeb::pass($round, $seat);
    }
    $round = Tarneeb::chooseTrump($round, 0, 'S');

    expect(fn () => Tarneeb::playCard($round, 0, 'H1'))->toThrow(IllegalAction::class)
        ->and(fn () => Tarneeb::chooseTrump($round, 0, 'X'))->toThrow(IllegalAction::class);
});
