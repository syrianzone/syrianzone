<?php

namespace App\Support\Cards;

/**
 * Trix as an online table plays it: the twenty-deal session in Trix, the
 * computer in TrixAi. The first king holds the 7 of hearts in a throwaway deal,
 * as offline. Options: `teams` (partners opposite) or every player alone.
 *
 * Doubling is closed: every seat holding a card to double is asked at once, and
 * neither who they are nor what they doubled shows until the time to say is over.
 *
 * State: Trix's game (every hand included) plus `last_deal`, the summary of
 * the deal just scored.
 */
final class TrixGame implements CardGame
{
    public function start(array $options): array
    {
        $game = Trix::createGame((bool) ($options['teams'] ?? false), Trix::drawFirstKing());

        return [...Trix::beginDeal($game, Cards::deal()), 'last_deal' => null];
    }

    public function turn(array $state): ?int
    {
        if ($state['complete']) {
            return null;
        }
        if ($state['hands'] !== null) {
            return Trix::kingOf($state);
        }
        $deal = $state['deal'];

        return ($deal['phase'] ?? null) === 'playing' ? $deal['turn'] : null;
    }

    public function asked(array $state): ?array
    {
        return ($state['deal']['phase'] ?? null) === 'doubling' ? $state['deal']['asked'] : null;
    }

    public function act(array $state, int $seat, array $action): array
    {
        if ($action['type'] === 'contract') {
            if ($state['hands'] === null || $seat !== Trix::kingOf($state)) {
                throw new IllegalAction('only the king names the contract');
            }

            return Trix::chooseContract($state, (string) ($action['contract'] ?? ''));
        }
        if ($state['deal'] === null) {
            throw new IllegalAction('no deal is being played');
        }
        $deal = match ($action['type']) {
            'play' => Trix::playCard($state['deal'], $seat, (string) ($action['card'] ?? '')),
            'pass' => Trix::pass($state['deal'], $seat),
            // Play waits for advance(): starting with the last answer would tell how soon it came.
            'double' => [...Trix::doubleCards($state['deal'], $seat, $action['cards'] ?? []), 'phase' => 'doubling'],
            default => throw new IllegalAction("trix has no {$action['type']} action"),
        };

        return [...$state, 'deal' => $deal];
    }

    public function bot(array $state, int $seat): array
    {
        if ($state['hands'] !== null) {
            return ['type' => 'contract', 'contract' => TrixAi::chooseContract($state['hands'][$seat], $state['remaining'])];
        }
        if ($state['deal']['phase'] === 'doubling') {
            return ['type' => 'double', 'cards' => TrixAi::chooseDoubles($state['deal'], $seat)];
        }
        $card = TrixAi::choosePlay($state['deal'], $seat, $state['teams']);

        return $card === null ? ['type' => 'pass'] : ['type' => 'play', 'card' => $card];
    }

    public function advance(array $state): array
    {
        $deal = $state['deal'];
        if ($deal['phase'] === 'doubling') {
            return [...$state, 'deal' => [...$deal, 'asked' => [], 'phase' => 'playing']];
        }
        $last = ['contract' => $deal['contract'], 'king' => Trix::kingOf($state), 'points' => Trix::scoreDeal($deal)];
        $next = Trix::finishDeal($state);
        if (! $next['complete']) {
            $next = Trix::beginDeal($next, Cards::deal());
        }

        return [...$next, 'last_deal' => $last];
    }

    public function isOver(array $state): bool
    {
        return $state['complete'];
    }

    public function tricksPlayed(array $state): int
    {
        return count($state['deal']['history'] ?? []) + count($this->shownDoubles($state['deal']));
    }

    public function units(array $options): array
    {
        return Trix::units((bool) ($options['teams'] ?? false));
    }

    public function result(array $state): array
    {
        return Trix::standings($state);
    }

    public function hand(array $state, int $seat): array
    {
        if ($state['hands'] !== null) {
            return $state['hands'][$seat];
        }

        return $state['deal']['hands'][$seat] ?? [];
    }

    public function legal(array $state, int $seat): array
    {
        $none = ['cards' => [], 'doubles' => [], 'bids' => [], 'contracts' => [], 'pass' => false, 'trump' => false];
        if ($this->asked($state) !== null) {
            return [...$none, 'doubles' => Trix::doublable($state['deal'], $seat)];
        }
        if ($this->turn($state) !== $seat) {
            return $none;
        }
        if ($state['hands'] !== null) {
            return [...$none, 'contracts' => $state['remaining']];
        }
        $cards = Trix::legalPlays($state['deal'], $seat);

        return [...$none, 'cards' => $cards, 'pass' => $state['deal']['contract'] === 'trix' && $cards === []];
    }

    /**
     * @return array{teams: bool, kingdom: int, king: int, scores: list<int>, remaining: list<string>, choosing: bool, history: list<array{contract: string, king: int, points: list<int>}>, deal: array{contract: string, phase: string, turn: int, trick: list<array{seat: int, card: string}>, last_trick: array{plays: list<array{seat: int, card: string}>, winner: int}|null, taken: list<int>, doubled: list<array{seat: int, card: string, held: bool}>, laid: array<string, list<int>>, out: list<int>, points: list<int>|null}|null, hand_sizes: list<int>, last_deal: array{contract: string, king: int, points: list<int>}|null}
     */
    public function view(array $state): array
    {
        $deal = $state['deal'];
        $dealView = null;
        if ($deal !== null) {
            $history = $deal['history'] ?? [];
            $taken = [0, 0, 0, 0];
            foreach ($history as $trick) {
                $taken[$trick['winner']]++;
            }
            $dealView = [
                'contract' => $deal['contract'],
                'phase' => $deal['phase'],
                'turn' => $deal['turn'],
                'trick' => $deal['trick'] ?? [],
                'last_trick' => $history === [] ? null : $history[count($history) - 1],
                'taken' => $taken,
                'doubled' => array_map(
                    fn (array $doubled) => [...$doubled, 'held' => in_array($doubled['card'], $deal['hands'][$doubled['seat']], true)],
                    $this->shownDoubles($deal),
                ),
                'laid' => (object) ($deal['laid'] ?? []),
                'out' => $deal['out'] ?? [],
                // Tricks are public, so an avoidance deal is scored as it goes; التركس only once it ends.
                'points' => $deal['contract'] === 'trix' && $deal['phase'] === 'playing' ? null : Trix::scoreDeal($deal),
            ];
        }
        $hands = $state['hands'] ?? ($deal['hands'] ?? [[], [], [], []]);

        return [
            'teams' => $state['teams'],
            'kingdom' => $state['kingdom'],
            'king' => Trix::kingOf($state),
            'scores' => $state['scores'],
            'remaining' => $state['remaining'],
            'choosing' => $state['hands'] !== null,
            'history' => $state['history'],
            'deal' => $dealView,
            'hand_sizes' => array_map('count', $hands),
            'last_deal' => $state['last_deal'],
        ];
    }

    /**
     * The doubled cards everyone may see: none until the time to say is over.
     *
     * @param  array<string, mixed>|null  $deal
     * @return list<array{seat: int, card: string}>
     */
    private function shownDoubles(?array $deal): array
    {
        return ($deal['phase'] ?? null) === 'doubling' ? [] : ($deal['doubled'] ?? []);
    }
}
