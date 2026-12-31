<?php

namespace App\Support\Cards;

/**
 * Trix's rules on the server: the PHP side of _lib/trix.ts, with the avoidance
 * round (_lib/cardGames/avoidance.ts) and the Jack layout
 * (_lib/cardGames/shedding.ts) folded in. Same conventions: queens -25,
 * diamonds -10, tricks -15, king of hearts -75, and the trix contract paying
 * 200/150/100/50 by finish. Twenty deals: four kingdoms of five contracts.
 * The king of hearts and the queens may be doubled before the first card.
 * tests/fixtures/trix-parity.json keeps the two sides identical.
 *
 * A deal's layout keeps, per suit, the lowest and highest power laid and the
 * powers in the order they were played, like ShedLayout.
 *
 * @phpstan-type Play array{seat: int, card: string}
 * @phpstan-type Deal array{contract: string, phase: 'doubling'|'playing'|'complete', hands: list<list<string>>, turn: int, leader?: int, trick?: list<Play>, history?: list<array{plays: list<Play>, winner: int}>, collected?: list<list<string>>, asked?: list<int>, doubled?: list<Play>, runs?: array<string, array{lo: int, hi: int}>, laid?: array<string, list<int>>, out?: list<int>}
 * @phpstan-type Game array{teams: bool, first_king: int, scores: list<int>, kingdom: int, remaining: list<string>, hands: list<list<string>>|null, deal: Deal|null, complete: bool, history: list<array{contract: string, king: int, points: list<int>}>}
 */
final class Trix
{
    public const PLAYERS = 4;

    public const CONTRACTS = ['queens', 'diamonds', 'tricks', 'kingOfHearts', 'trix'];

    /** The layout's pivot: the Jack. */
    public const PIVOT = 11;

    public const POSITION_POINTS = [200, 150, 100, 50];

    // --- Deal --------------------------------------------------------------

    /**
     * Put a contract on dealt hands; `$leader` (the king) leads or opens.
     *
     * @param  list<list<string>>  $hands
     * @return Deal
     */
    public static function buildDeal(string $contract, array $hands, int $leader): array
    {
        if ($contract === 'trix') {
            return ['contract' => $contract, 'phase' => 'playing', 'hands' => $hands, 'turn' => $leader, 'runs' => [], 'laid' => [], 'out' => []];
        }

        $asked = array_values(array_filter(
            array_map(fn (int $step) => ($leader + $step) % self::PLAYERS, range(0, self::PLAYERS - 1)),
            fn (int $seat) => self::doublesIn($hands[$seat], $contract) !== [],
        ));

        return [
            'contract' => $contract, 'phase' => $asked === [] ? 'playing' : 'doubling', 'hands' => $hands, 'turn' => $leader,
            'leader' => $leader, 'trick' => [], 'history' => [], 'collected' => [[], [], [], []], 'asked' => $asked, 'doubled' => [],
        ];
    }

    /**
     * The cards of a hand its holder may double: only the king of شيخ الكبة and
     * the queens of البنات.
     *
     * @param  list<string>  $hand
     * @return list<string>
     */
    public static function doublesIn(array $hand, string $contract): array
    {
        if (! in_array($contract, ['kingOfHearts', 'queens'], true)) {
            return [];
        }

        return array_values(array_filter($hand, fn (string $card) => self::isPenalty($card, $contract)));
    }

    /**
     * The cards a seat may double now; empty once it has said, and for a seat that holds none.
     *
     * @param  Deal  $deal
     * @return list<string>
     */
    public static function doublable(array $deal, int $seat): array
    {
        if ($deal['phase'] !== 'doubling' || ! in_array($seat, $deal['asked'] ?? [], true)) {
            return [];
        }

        return self::doublesIn($deal['hands'][$seat], $deal['contract']);
    }

    /**
     * A seat says which of its cards it doubles, or none; play begins once every seat asked has said.
     *
     * @param  Deal  $deal
     * @param  list<string>  $cards
     * @return Deal
     */
    public static function doubleCards(array $deal, int $seat, array $cards): array
    {
        $allowed = self::doublable($deal, $seat);
        if ($allowed === []) {
            throw new IllegalAction('nothing to double');
        }
        if (count(array_unique($cards)) < count($cards) || array_diff($cards, $allowed) !== []) {
            throw new IllegalAction('not a card to double');
        }
        $asked = array_values(array_diff($deal['asked'] ?? [], [$seat]));
        $doubled = [...($deal['doubled'] ?? []), ...array_map(fn (string $card) => ['seat' => $seat, 'card' => $card], $cards)];

        return [...$deal, 'asked' => $asked, 'doubled' => $doubled, 'phase' => $asked === [] ? 'playing' : 'doubling'];
    }

    /**
     * The cards a seat may play now; empty when it is not its turn.
     *
     * @param  Deal  $deal
     * @return list<string>
     */
    public static function legalPlays(array $deal, int $seat): array
    {
        if ($deal['phase'] !== 'playing' || $deal['turn'] !== $seat) {
            return [];
        }
        $hand = $deal['hands'][$seat];

        if ($deal['contract'] === 'trix') {
            return array_values(array_filter($hand, fn (string $card) => self::canLay($deal, $card)));
        }

        if ($deal['trick'] === []) {
            // In the king of hearts a heart may not be led unless it is all the seat holds.
            if ($deal['contract'] === 'kingOfHearts') {
                $other = array_values(array_filter($hand, fn (string $card) => Cards::suit($card) !== 'H'));
                if ($other !== []) {
                    return $other;
                }
            }

            return $hand;
        }

        return Cards::followSuit($hand, Cards::suit($deal['trick'][0]['card']));
    }

    /**
     * @param  Deal  $deal
     * @return Deal
     */
    public static function playCard(array $deal, int $seat, string $card): array
    {
        if ($deal['phase'] !== 'playing') {
            throw new IllegalAction('the deal is over');
        }
        if (! in_array($card, self::legalPlays($deal, $seat), true)) {
            throw new IllegalAction("illegal play {$card}");
        }
        $hands = $deal['hands'];
        $hands[$seat] = Cards::without($hands[$seat], $card);

        if ($deal['contract'] === 'trix') {
            $out = $hands[$seat] === [] ? [...$deal['out'], $seat] : $deal['out'];
            $complete = count($out) >= self::PLAYERS - 1;
            $suit = Cards::suit($card);
            $power = Cards::power($card);
            $run = $deal['runs'][$suit] ?? null;
            $runs = $deal['runs'];
            $runs[$suit] = $run === null ? ['lo' => $power, 'hi' => $power] : ['lo' => min($run['lo'], $power), 'hi' => max($run['hi'], $power)];
            $laid = $deal['laid'];
            $laid[$suit] = [...($laid[$suit] ?? []), $power];

            return [
                ...$deal,
                'hands' => $hands, 'runs' => $runs, 'laid' => $laid, 'out' => $out,
                'turn' => $complete ? $deal['turn'] : self::nextActive($seat, $out),
                'phase' => $complete ? 'complete' : 'playing',
            ];
        }

        $trick = [...$deal['trick'], ['seat' => $seat, 'card' => $card]];
        if (count($trick) < self::PLAYERS) {
            return [...$deal, 'hands' => $hands, 'trick' => $trick, 'turn' => ($seat + 1) % self::PLAYERS];
        }
        $winner = Cards::trickWinner($trick, null)['seat'];
        $collected = $deal['collected'];
        $collected[$winner] = [...$collected[$winner], ...array_column($trick, 'card')];
        $complete = self::isSettled($hands, $deal['contract']);

        return [
            ...$deal,
            'hands' => $hands, 'trick' => [], 'collected' => $collected,
            'history' => [...$deal['history'], ['plays' => $trick, 'winner' => $winner]],
            'leader' => $winner, 'turn' => $winner,
            'phase' => $complete ? 'complete' : 'playing',
        ];
    }

    /**
     * The trix contract's only other action, legal only when nothing can be laid.
     *
     * @param  Deal  $deal
     * @return Deal
     */
    public static function pass(array $deal, int $seat): array
    {
        if ($deal['contract'] !== 'trix' || $deal['phase'] !== 'playing' || $deal['turn'] !== $seat) {
            throw new IllegalAction('not a passable turn');
        }
        if (self::legalPlays($deal, $seat) !== []) {
            throw new IllegalAction('a card can still be laid');
        }

        return [...$deal, 'turn' => self::nextActive($seat, $deal['out'])];
    }

    /**
     * Points per seat for a finished deal.
     *
     * @param  Deal  $deal
     * @return list<int>
     */
    public static function scoreDeal(array $deal): array
    {
        $points = [0, 0, 0, 0];
        if ($deal['contract'] === 'trix') {
            $order = $deal['out'];
            foreach (range(0, self::PLAYERS - 1) as $seat) {
                if (count($order) < self::PLAYERS && ! in_array($seat, $order, true)) {
                    $order[] = $seat;
                }
            }
            foreach ($order as $place => $seat) {
                $points[$seat] = self::POSITION_POINTS[$place] ?? 0;
            }

            return $points;
        }

        for ($seat = 0; $seat < self::PLAYERS; $seat++) {
            $cards = $deal['collected'][$seat];
            $points[$seat] = match ($deal['contract']) {
                'queens' => -25 * count(array_filter($cards, fn (string $c) => Cards::rank($c) === 12)),
                'diamonds' => -10 * count(array_filter($cards, fn (string $c) => Cards::suit($c) === 'D')),
                'tricks' => -15 * count(array_filter($deal['history'], fn (array $t) => $t['winner'] === $seat)),
                default => in_array('H13', $cards, true) ? -75 : 0,
            };
        }

        return self::settleDoubles($deal, $points);
    }

    /**
     * The taker of a doubled card pays for it twice, and its plain value goes to
     * whoever doubled it; taken back by its doubler, to whoever led that trick.
     *
     * @param  Deal  $deal
     * @param  list<int>  $points
     * @return list<int>
     */
    private static function settleDoubles(array $deal, array $points): array
    {
        $worth = $deal['contract'] === 'queens' ? 25 : 75;
        foreach ($deal['doubled'] ?? [] as ['seat' => $seat, 'card' => $card]) {
            foreach ($deal['history'] as ['plays' => $plays, 'winner' => $winner]) {
                if (in_array($card, array_column($plays, 'card'), true)) {
                    $points[$winner] -= $worth;
                    $points[$winner === $seat ? $plays[0]['seat'] : $seat] += $worth;
                }
            }
        }

        return $points;
    }

    // --- Game --------------------------------------------------------------

    /**
     * A session whose first kingdom opens with `$firstKing`: online, the seat
     * dealt the 7 of hearts in a throwaway deal, as in createGame().
     *
     * @return Game
     */
    public static function createGame(bool $teams, int $firstKing): array
    {
        return [
            'teams' => $teams, 'first_king' => $firstKing, 'scores' => [0, 0, 0, 0], 'kingdom' => 0,
            'remaining' => self::CONTRACTS, 'hands' => null, 'deal' => null, 'complete' => false, 'history' => [],
        ];
    }

    /** The seat holding the 7 of hearts in a fresh deal. */
    public static function drawFirstKing(): int
    {
        return intdiv((int) array_search('H7', Cards::shuffle(Cards::deck()), true), 13);
    }

    /**
     * @param  Game  $game
     */
    public static function kingOf(array $game): int
    {
        return ($game['first_king'] + $game['kingdom']) % self::PLAYERS;
    }

    /**
     * Deal the hands the king will choose a contract for.
     *
     * @param  Game  $game
     * @param  list<list<string>>  $hands
     * @return Game
     */
    public static function beginDeal(array $game, array $hands): array
    {
        if ($game['complete']) {
            throw new IllegalAction('the session is over');
        }
        if ($game['deal'] !== null || $game['hands'] !== null) {
            throw new IllegalAction('a deal is already open');
        }

        return [...$game, 'hands' => $hands];
    }

    /**
     * @param  Game  $game
     * @return Game
     */
    public static function chooseContract(array $game, string $contract): array
    {
        if ($game['complete'] || $game['deal'] !== null || $game['hands'] === null) {
            throw new IllegalAction('no contract to choose');
        }
        if (! in_array($contract, $game['remaining'], true)) {
            throw new IllegalAction("{$contract} is not available");
        }

        return [...$game, 'hands' => null, 'deal' => self::buildDeal($contract, $game['hands'], self::kingOf($game))];
    }

    /**
     * Score the finished deal, then move to the next contract or kingdom.
     *
     * @param  Game  $game
     * @return Game
     */
    public static function finishDeal(array $game): array
    {
        $deal = $game['deal'];
        if ($deal === null || $deal['phase'] !== 'complete') {
            throw new \LogicException('the deal is not finished');
        }
        $points = self::scoreDeal($deal);
        $scores = array_map(fn (int $score, int $add) => $score + $add, $game['scores'], $points);
        $history = [...$game['history'], ['contract' => $deal['contract'], 'king' => self::kingOf($game), 'points' => $points]];
        $remaining = array_values(array_diff($game['remaining'], [$deal['contract']]));

        if ($remaining !== []) {
            return [...$game, 'scores' => $scores, 'remaining' => $remaining, 'deal' => null, 'history' => $history];
        }
        $kingdom = $game['kingdom'] + 1;
        $complete = $kingdom >= self::PLAYERS;

        return [
            ...$game,
            'scores' => $scores, 'kingdom' => $kingdom, 'complete' => $complete,
            'remaining' => $complete ? [] : self::CONTRACTS, 'deal' => null, 'history' => $history,
        ];
    }

    /**
     * The scoring units: partners in teams, otherwise every seat alone.
     *
     * @return list<list<int>>
     */
    public static function units(bool $teams): array
    {
        return $teams ? [[0, 2], [1, 3]] : [[0], [1], [2], [3]];
    }

    /**
     * Totals per unit, and the winning unit (null on a tie for first).
     *
     * @param  Game  $game
     * @return array{totals: list<int>, winner: int|null}
     */
    public static function standings(array $game): array
    {
        $totals = array_map(
            fn (array $unit) => array_sum(array_map(fn (int $seat) => $game['scores'][$seat], $unit)),
            self::units($game['teams']),
        );
        $leaders = array_keys($totals, max($totals), true);

        return ['totals' => $totals, 'winner' => count($leaders) === 1 ? $leaders[0] : null];
    }

    /** Whether taking this card is what the contract makes you pay for. In tricks it is the trick, not a card. */
    public static function isPenalty(string $card, string $contract): bool
    {
        return match ($contract) {
            'queens' => Cards::rank($card) === 12,
            'diamonds' => Cards::suit($card) === 'D',
            'kingOfHearts' => $card === 'H13',
            default => false,
        };
    }

    // --- Internals ---------------------------------------------------------

    /**
     * After a trick: no hand holds anything that can still cost a point.
     *
     * @param  list<list<string>>  $hands
     */
    private static function isSettled(array $hands, string $contract): bool
    {
        $costs = fn (string $card) => $contract === 'tricks' || self::isPenalty($card, $contract);

        return array_filter(array_merge(...$hands), $costs) === [];
    }

    /**
     * A card may open a suit only at the Jack, or extend an open run by one.
     *
     * @param  Deal  $deal
     */
    private static function canLay(array $deal, string $card): bool
    {
        $power = Cards::power($card);
        $run = $deal['runs'][Cards::suit($card)] ?? null;
        if ($run === null) {
            return $power === self::PIVOT;
        }

        return $power === $run['hi'] + 1 || $power === $run['lo'] - 1;
    }

    /**
     * @param  list<int>  $out
     */
    private static function nextActive(int $seat, array $out): int
    {
        $next = ($seat + 1) % self::PLAYERS;
        while (in_array($next, $out, true)) {
            $next = ($next + 1) % self::PLAYERS;
        }

        return $next;
    }
}
