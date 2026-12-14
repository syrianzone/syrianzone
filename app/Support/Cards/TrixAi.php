<?php

namespace App\Support\Cards;

/**
 * The computer Trix player on the server: the PHP side of _lib/trixAi.ts, so a
 * bot seat online picks the contract and the card the offline opponent would.
 * tests/fixtures/trix-parity.json pins every choice.
 *
 * @phpstan-import-type Deal from Trix
 */
final class TrixAi
{
    /**
     * The card to play, or null when the only move is to pass (trix contract).
     *
     * @param  Deal  $deal
     */
    public static function choosePlay(array $deal, int $seat, bool $teams): ?string
    {
        $legal = Trix::legalPlays($deal, $seat);
        if ($legal === []) {
            return null;
        }
        if ($deal['contract'] === 'trix') {
            return self::shedPlay($deal, $legal);
        }
        if ($deal['trick'] === []) {
            $safe = array_values(array_filter($legal, fn (string $card) => ! self::isPenalty($card, $deal['contract'])));

            return Cards::lowest($safe !== [] ? $safe : $legal);
        }

        $led = Cards::suit($deal['trick'][0]['card']);
        $current = Cards::trickWinner($deal['trick'], null);

        if (! Cards::hasSuit($deal['hands'][$seat], $led)) {
            if ($teams && $current['seat'] === ($seat + 2) % Trix::PLAYERS) {
                return Cards::lowest($legal);
            }
            $penalties = array_values(array_filter($legal, fn (string $card) => self::isPenalty($card, $deal['contract'])));

            return Cards::highest($penalties !== [] ? $penalties : $legal);
        }

        $ducks = array_values(array_filter(
            $legal,
            fn (string $card) => ! (Cards::suit($card) === $led && Cards::power($card) > Cards::power($current['card'])),
        ));

        return Cards::lowest($ducks !== [] ? $ducks : $legal);
    }

    /**
     * The contract the kingdom holder names for its hand.
     *
     * @param  list<string>  $hand
     * @param  list<string>  $remaining
     */
    public static function chooseContract(array $hand, array $remaining): string
    {
        $sorted = $remaining;
        usort($sorted, fn (string $a, string $b) => self::fit($hand, $b) <=> self::fit($hand, $a));

        return $sorted[0];
    }

    /**
     * How well a hand suits a contract.
     *
     * @param  list<string>  $hand
     */
    public static function fit(array $hand, string $contract): float
    {
        $groups = Cards::bySuit($hand);
        $rankSum = array_sum(array_map(Cards::power(...), $hand));

        return match ($contract) {
            'queens' => -25 * count(array_filter($hand, fn (string $c) => Cards::rank($c) === 12)) - $rankSum / 20,
            'diamonds' => -10 * count($groups['D']) - $rankSum / 20,
            'kingOfHearts' => (in_array('H13', $hand, true) ? -75 : 0) - count($groups['H']) * 2,
            'tricks' => -$rankSum / 4,
            default => 10 * array_sum(array_map(self::longestRun(...), $groups)) - $rankSum / 40,
        };
    }

    /**
     * @param  list<string>  $legal
     * @param  Deal  $deal
     */
    private static function shedPlay(array $deal, array $legal): string
    {
        $groups = Cards::bySuit($deal['hands'][$deal['turn']]);
        usort($legal, fn (string $a, string $b) => (count($groups[Cards::suit($b)]) - count($groups[Cards::suit($a)]))
            ?: (Cards::power($b) - Cards::power($a)));

        return $legal[0];
    }

    private static function isPenalty(string $card, string $contract): bool
    {
        return match ($contract) {
            'queens' => Cards::rank($card) === 12,
            'diamonds' => Cards::suit($card) === 'D',
            'kingOfHearts' => $card === 'H13',
            default => false,
        };
    }

    /**
     * The longest run of consecutive ranks in one suit.
     *
     * @param  list<string>  $cards
     */
    private static function longestRun(array $cards): int
    {
        $powers = array_values(array_unique(array_map(Cards::power(...), $cards)));
        sort($powers);
        $best = 0;
        $run = 0;
        $previous = -2;
        foreach ($powers as $power) {
            $run = $power === $previous + 1 ? $run + 1 : 1;
            $previous = $power;
            $best = max($best, $run);
        }

        return $best;
    }
}
