<?php

namespace App\Support\Cards;

/**
 * Tarneeb's rules on the server: the PHP side of _lib/tarneeb.ts, with the
 * auction of _lib/cardGames/bidding.ts and the match of _lib/cardGames/match.ts
 * folded in. The same defaults: bid 7 to 13, play to 41, kaboot 26 / -16 with
 * double defence, a sweep bonus of 3. tests/fixtures/tarneeb-parity.json keeps
 * the two sides identical.
 *
 * A round is a plain array and every transition returns a new one. Seats 0 and
 * 2 are one team, 1 and 3 the other.
 *
 * @phpstan-type Play array{seat: int, card: string}
 * @phpstan-type Auction array{order: list<int>, turn: int, high_bid: int|null, high_seat: int|null, passed: list<int>, actions: list<array{seat: int, value?: int, pass?: true}>, complete: bool, declarer: int|null}
 * @phpstan-type Round array{dealer: int, hands: list<list<string>>, auction: Auction, phase: 'bidding'|'trump'|'playing'|'complete', trump: string|null, declarer: int|null, turn: int|null, trick: list<Play>, tricks: array{0: int, 1: int}, history: list<array{plays: list<Play>, winner: int}>}
 * @phpstan-type MatchState array{round: int, dealer: int, scores: array{0: int, 1: int}, winner: int|null}
 */
final class Tarneeb
{
    public const PLAYERS = 4;

    public const HAND = 13;

    public const TARGET = 41;

    public const MIN_BID = 7;

    public const MAX_BID = 13;

    public const KABOOT = 13;

    public const KABOOT_MADE = 26;

    public const KABOOT_LOSS = 16;

    public const KABOOT_DEFENCE = 2;

    public const SWEEP_BONUS = 3;

    public static function teamOf(int $seat): int
    {
        return $seat % 2;
    }

    // --- Round -------------------------------------------------------------

    /**
     * A round on dealt hands. Bidding opens to the dealer's left.
     *
     * @param  list<list<string>>  $hands
     * @return Round
     */
    public static function createRound(array $hands, int $dealer): array
    {
        $order = [];
        for ($i = 1; $i <= self::PLAYERS; $i++) {
            $order[] = ($dealer + $i) % self::PLAYERS;
        }

        return [
            'dealer' => $dealer,
            'hands' => $hands,
            'auction' => [
                'order' => $order, 'turn' => 0, 'high_bid' => null, 'high_seat' => null,
                'passed' => [], 'actions' => [], 'complete' => false, 'declarer' => null,
            ],
            'phase' => 'bidding',
            'trump' => null,
            'declarer' => null,
            'turn' => $order[0],
            'trick' => [],
            'tricks' => [0, 0],
            'history' => [],
        ];
    }

    /**
     * The bids the seat on turn may make; empty outside the auction.
     *
     * @param  Round  $round
     * @return list<int>
     */
    public static function legalBids(array $round): array
    {
        if ($round['phase'] !== 'bidding' || $round['auction']['complete']) {
            return [];
        }
        $floor = $round['auction']['high_bid'] ?? self::MIN_BID - 1;

        return $floor + 1 > self::MAX_BID ? [] : range($floor + 1, self::MAX_BID);
    }

    /**
     * @param  Round  $round
     * @return Round
     */
    public static function bid(array $round, int $seat, int $value): array
    {
        self::assertBidder($round, $seat);
        if (! in_array($value, self::legalBids($round), true)) {
            throw new IllegalAction("illegal bid {$value}");
        }
        $auction = $round['auction'];
        $auction['high_bid'] = $value;
        $auction['high_seat'] = $seat;
        $auction['actions'][] = ['seat' => $seat, 'value' => $value];

        return self::afterAuction($round, self::settle($auction));
    }

    /**
     * @param  Round  $round
     * @return Round
     */
    public static function pass(array $round, int $seat): array
    {
        self::assertBidder($round, $seat);
        $auction = $round['auction'];
        if ($seat === $auction['high_seat']) {
            throw new IllegalAction('the high bidder has nothing to pass');
        }
        $auction['passed'][] = $seat;
        $auction['actions'][] = ['seat' => $seat, 'pass' => true];

        return self::afterAuction($round, self::settle($auction));
    }

    /**
     * The declarer names trump and leads the first trick.
     *
     * @param  Round  $round
     * @return Round
     */
    public static function chooseTrump(array $round, int $seat, string $suit): array
    {
        if ($round['phase'] !== 'trump') {
            throw new IllegalAction('the trump is not being chosen');
        }
        if ($seat !== $round['declarer']) {
            throw new IllegalAction('only the declarer names trump');
        }
        if (! in_array($suit, Cards::SUITS, true)) {
            throw new IllegalAction("unknown suit {$suit}");
        }

        return [...$round, 'phase' => 'playing', 'trump' => $suit, 'turn' => $round['declarer']];
    }

    /**
     * @param  Round  $round
     * @return list<string>
     */
    public static function legalPlays(array $round, int $seat): array
    {
        if ($round['phase'] !== 'playing' || $seat !== $round['turn']) {
            return [];
        }

        return Cards::followSuit($round['hands'][$seat], $round['trick'] === [] ? null : Cards::suit($round['trick'][0]['card']));
    }

    /**
     * @param  Round  $round
     * @return Round
     */
    public static function playCard(array $round, int $seat, string $card): array
    {
        if ($round['phase'] !== 'playing') {
            throw new IllegalAction('not in the playing phase');
        }
        if ($seat !== $round['turn']) {
            throw new IllegalAction("seat {$seat} is not on turn");
        }
        if (! in_array($card, self::legalPlays($round, $seat), true)) {
            throw new IllegalAction("illegal play {$card}");
        }

        $hands = $round['hands'];
        $hands[$seat] = Cards::without($hands[$seat], $card);
        $trick = [...$round['trick'], ['seat' => $seat, 'card' => $card]];

        if (count($trick) < self::PLAYERS) {
            return [...$round, 'hands' => $hands, 'trick' => $trick, 'turn' => ($seat + 1) % self::PLAYERS];
        }

        $winner = Cards::trickWinner($trick, $round['trump'])['seat'];
        $tricks = $round['tricks'];
        $tricks[self::teamOf($winner)]++;
        $complete = array_sum(array_map('count', $hands)) === 0;

        return [
            ...$round,
            'hands' => $hands,
            'trick' => [],
            'tricks' => $tricks,
            'history' => [...$round['history'], ['plays' => $trick, 'winner' => $winner]],
            'phase' => $complete ? 'complete' : 'playing',
            'turn' => $complete ? null : $winner,
        ];
    }

    /**
     * True when everyone passed and the deal is thrown in.
     *
     * @param  Round  $round
     */
    public static function isRedeal(array $round): bool
    {
        return $round['phase'] === 'complete' && $round['declarer'] === null;
    }

    /**
     * Points per team for a contract: tarneebScore() in tarneeb.ts.
     *
     * @param  array{0: int, 1: int}  $tricks
     * @return array{0: int, 1: int}
     */
    public static function score(int $bid, int $declarerTeam, array $tricks): array
    {
        $points = [0, 0];
        $defenders = $declarerTeam === 0 ? 1 : 0;
        $taken = $tricks[$declarerTeam];
        $kaboot = $bid >= self::KABOOT;
        $paid = fn (int $count): int => $count >= self::HAND ? $count + self::SWEEP_BONUS : $count;

        if ($taken >= $bid) {
            $points[$declarerTeam] = $kaboot ? self::KABOOT_MADE : $paid($taken);
        } elseif ($kaboot) {
            $points[$declarerTeam] = -self::KABOOT_LOSS;
            $points[$defenders] = self::KABOOT_DEFENCE * $tricks[$defenders];
        } else {
            $points[$declarerTeam] = -$bid;
            $points[$defenders] = $paid($tricks[$defenders]);
        }

        return $points;
    }

    /**
     * The finished round's points per team: zero for a thrown-in deal.
     *
     * @param  Round  $round
     * @return array{0: int, 1: int}
     */
    public static function roundPoints(array $round): array
    {
        if ($round['phase'] !== 'complete') {
            throw new \LogicException('the round is not finished');
        }
        if (self::isRedeal($round)) {
            return [0, 0];
        }

        return self::score((int) $round['auction']['high_bid'], self::teamOf((int) $round['declarer']), $round['tricks']);
    }

    // --- Match -------------------------------------------------------------

    /**
     * @return MatchState
     */
    public static function createMatch(int $dealer = 0): array
    {
        return ['round' => 0, 'dealer' => $dealer, 'scores' => [0, 0], 'winner' => null];
    }

    /**
     * Add a round's points and rotate the deal: applyRound() in match.ts. A team
     * that reaches the target wins; both reaching it, the higher score; an exact
     * tie leaves the match open.
     *
     * @param  MatchState  $match
     * @param  array{0: int, 1: int}  $points
     * @return MatchState
     */
    public static function applyRound(array $match, array $points): array
    {
        $scores = [$match['scores'][0] + $points[0], $match['scores'][1] + $points[1]];
        $winner = $match['winner'];
        if ($winner === null) {
            $reached = array_filter($scores, fn (int $score) => $score >= self::TARGET);
            if ($reached !== []) {
                $leaders = array_keys($reached, max($reached), true);
                if (count($leaders) === 1) {
                    $winner = $leaders[0];
                }
            }
        }

        return [
            'round' => $match['round'] + 1,
            'dealer' => ($match['dealer'] + 1) % self::PLAYERS,
            'scores' => $scores,
            'winner' => $winner,
        ];
    }

    // --- Internals ---------------------------------------------------------

    /**
     * @param  Round  $round
     */
    private static function assertBidder(array $round, int $seat): void
    {
        if ($round['phase'] !== 'bidding' || $round['auction']['complete']) {
            throw new IllegalAction('not in the auction');
        }
        $auction = $round['auction'];
        if ($seat !== $auction['order'][$auction['turn']]) {
            throw new IllegalAction("seat {$seat} is not on turn");
        }
    }

    /**
     * Move to the next seat still bidding, or close the auction: settle() in
     * bidding.ts.
     *
     * @param  Auction  $auction
     * @return Auction
     */
    private static function settle(array $auction): array
    {
        $order = $auction['order'];
        $active = array_values(array_diff($order, $auction['passed']));
        if ($auction['high_seat'] !== null && count($active) <= 1) {
            return [...$auction, 'complete' => true, 'declarer' => $auction['high_seat']];
        }
        if ($auction['high_seat'] === null && $active === []) {
            return [...$auction, 'complete' => true, 'declarer' => null];
        }
        $turn = $auction['turn'];
        do {
            $turn = ($turn + 1) % count($order);
        } while (in_array($order[$turn], $auction['passed'], true));

        return [...$auction, 'turn' => $turn];
    }

    /**
     * @param  Round  $round
     * @param  Auction  $auction
     * @return Round
     */
    private static function afterAuction(array $round, array $auction): array
    {
        if (! $auction['complete']) {
            return [...$round, 'auction' => $auction, 'turn' => $auction['order'][$auction['turn']]];
        }
        if ($auction['declarer'] === null) {
            return [...$round, 'auction' => $auction, 'phase' => 'complete', 'turn' => null];
        }

        return [...$round, 'auction' => $auction, 'phase' => 'trump', 'declarer' => $auction['declarer'], 'turn' => $auction['declarer']];
    }
}
