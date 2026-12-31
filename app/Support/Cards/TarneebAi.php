<?php

namespace App\Support\Cards;

/**
 * The computer tarneeb player on the server: the PHP side of _lib/tarneebAi.ts,
 * line for line, so a bot seat online plays what the offline opponent would.
 * tests/fixtures/tarneeb-parity.json pins every choice.
 *
 * @phpstan-import-type Round from Tarneeb
 */
final class TarneebAi
{
    /**
     * Tricks a hand can plausibly take with `$trump`: every trump, plus the run
     * from the ace in each other suit.
     *
     * @param  list<string>  $hand
     */
    public static function estimateTricks(array $hand, string $trump): int
    {
        $tricks = 0;
        foreach (Cards::bySuit($hand) as $suit => $cards) {
            $tricks += $suit === $trump ? count($cards) : Cards::topSequence($cards);
        }

        return min(Tarneeb::HAND, $tricks);
    }

    /**
     * @param  list<string>  $hand
     * @return array{trump: string, tricks: int}
     */
    public static function bestTrump(array $hand): array
    {
        $groups = Cards::bySuit($hand);
        $best = null;
        foreach (Cards::SUITS as $trump) {
            $tricks = self::estimateTricks($hand, $trump);
            // A higher estimate wins; on a tie the longer suit is the better trump.
            if ($best === null || $tricks > $best['tricks']
                || ($tricks === $best['tricks'] && count($groups[$trump]) > count($groups[$best['trump']]))) {
                $best = ['trump' => $trump, 'tricks' => $tricks];
            }
        }

        return $best;
    }

    /**
     * A bid for the seat on turn, or null to pass: the lowest that stands, while the hand is worth it.
     * A partner's bid is left alone: raising it only makes the same side promise more.
     *
     * @param  Round  $round
     */
    public static function chooseBid(array $round, int $seat): ?int
    {
        $highSeat = $round['auction']['high_seat'];
        if ($highSeat !== null && Tarneeb::teamOf($highSeat) === Tarneeb::teamOf($seat)) {
            return null;
        }

        $allowed = Tarneeb::legalBids($round);
        if ($allowed === []) {
            return null;
        }

        return self::bestTrump($round['hands'][$seat])['tricks'] >= $allowed[0] ? $allowed[0] : null;
    }

    /**
     * @param  Round  $round
     */
    public static function chooseTrump(array $round, int $seat): string
    {
        return self::bestTrump($round['hands'][$seat])['trump'];
    }

    /**
     * @param  Round  $round
     */
    public static function choosePlay(array $round, int $seat): string
    {
        $legal = Tarneeb::legalPlays($round, $seat);
        if ($legal === []) {
            throw new \LogicException("seat {$seat} has no legal play");
        }
        if (count($legal) === 1) {
            return $legal[0];
        }
        $trump = $round['trump'];

        if ($round['trick'] === []) {
            return self::lead($legal, $trump);
        }

        $led = Cards::suit($round['trick'][0]['card']);
        $current = Cards::trickWinner($round['trick'], $trump);
        $partner = ($seat + 2) % Tarneeb::PLAYERS;
        $partnerSafe = $current['seat'] === $partner
            && (Cards::suit($current['card']) === $trump || Cards::power($current['card']) >= 12);
        if ($partnerSafe) {
            return Cards::lowest($legal);
        }

        $winning = array_values(array_filter($legal, fn (string $card) => Cards::beats($card, $current['card'], $led, $trump)));

        return Cards::lowest($winning !== [] ? $winning : $legal);
    }

    /**
     * @param  list<string>  $legal
     */
    private static function lead(array $legal, ?string $trump): string
    {
        foreach ($legal as $card) {
            if (Cards::rank($card) === 1 && Cards::suit($card) !== $trump) {
                return $card;
            }
        }
        $plain = array_values(array_filter($legal, fn (string $card) => Cards::suit($card) !== $trump));

        return Cards::lowest($plain !== [] ? $plain : $legal);
    }
}
