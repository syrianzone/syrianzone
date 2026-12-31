<?php

use App\Support\Cards\IllegalAction;
use App\Support\Cards\Trix;
use App\Support\Cards\TrixAi;

/*
|--------------------------------------------------------------------------
| The server's Trix agrees with the offline game
|--------------------------------------------------------------------------
|
| tests/fixtures/trix-parity.json is written by the TypeScript rules and
| computer player (resources/js/Pages/Games/_lib/trix.parity.test.ts): two
| whole sessions, one with every player alone and one in partnerships. Each
| replays here: the contract the computer names, the cards it doubles, the
| legal cards, its card or pass, the refusals, each deal's points and the
| final standings.
|
*/

/**
 * @return array<string, mixed>
 */
function trixParity(): array
{
    return json_decode((string) file_get_contents(base_path('tests/fixtures/trix-parity.json')), true, flags: JSON_THROW_ON_ERROR);
}

/**
 * @param  array<string, mixed>  $deal
 * @return array<string, mixed>
 */
function trixApply(array $deal, int $seat, ?string $card): array
{
    return $card === null ? Trix::pass($deal, $seat) : Trix::playCard($deal, $seat, $card);
}

it('replays both sessions to the same options, computer choices, points and standings', function () {
    $sessions = trixParity()['sessions'];
    expect($sessions)->toHaveCount(2);

    foreach ($sessions as $n => $session) {
        $game = Trix::createGame($session['teams'], $session['first_king']);
        foreach ($session['deals'] as $d => $case) {
            $at = "session {$n} deal {$d}";
            $game = Trix::beginDeal($game, $case['hands']);
            expect(Trix::kingOf($game))->toBe($case['king'], $at)
                ->and($game['remaining'])->toBe($case['remaining'], $at)
                ->and(TrixAi::chooseContract($case['hands'][$case['king']], $game['remaining']))->toBe($case['ai_contract'], $at);

            $game = Trix::chooseContract($game, $case['contract']);
            $deal = $game['deal'];
            foreach ($case['doubling'] as $s => $step) {
                $here = "{$at} doubling {$s}";
                expect($deal['phase'])->toBe('doubling', $here)
                    ->and($deal['asked'][0])->toBe($step['seat'], $here)
                    ->and(Trix::doublable($deal, $step['seat']))->toBe($step['doublable'], $here)
                    ->and(TrixAi::chooseDoubles($deal, $step['seat']))->toBe($step['ai'], $here);
                foreach ($step['rejected'] as $attempt) {
                    expect(fn () => Trix::doubleCards($deal, $attempt['seat'], $attempt['cards']))->toThrow(IllegalAction::class);
                }
                $deal = Trix::doubleCards($deal, $step['seat'], $step['cards']);
            }
            foreach ($case['steps'] as $s => $step) {
                $here = "{$at} step {$s}";
                expect($deal['turn'])->toBe($step['seat'], $here)
                    ->and(Trix::legalPlays($deal, $step['seat']))->toBe($step['legal'], $here)
                    ->and(TrixAi::choosePlay($deal, $step['seat'], $session['teams']))->toBe($step['ai'], $here);
                foreach ($step['rejected'] as $attempt) {
                    expect(fn () => trixApply($deal, $attempt['seat'], $attempt['action']))->toThrow(IllegalAction::class);
                }
                $deal = trixApply($deal, $step['seat'], $step['action']);
            }

            expect($deal['phase'])->toBe('complete', $at)
                ->and(Trix::scoreDeal($deal))->toBe($case['points'], $at);
            $game = Trix::finishDeal([...$game, 'deal' => $deal]);
        }

        expect($game['complete'])->toBeTrue()
            ->and($game['scores'])->toBe($session['scores'])
            ->and(Trix::standings($game))->toBe($session['standings']);
    }
});

it('rates a hand for each contract like fit()', function () {
    foreach (trixParity()['fits'] as $case) {
        foreach ($case['fit'] as $contract => $value) {
            expect(TrixAi::fit($case['hand'], $contract))->toEqual((float) $value, "{$contract}: ".implode(' ', $case['hand']));
        }
    }
});

it('refuses a contract the kingdom already played', function () {
    $game = Trix::beginDeal(Trix::createGame(false, 0), array_chunk(App\Support\Cards\Cards::deck(), 13));
    $game = Trix::chooseContract($game, 'queens');

    expect(fn () => Trix::chooseContract($game, 'diamonds'))->toThrow(IllegalAction::class);
});
