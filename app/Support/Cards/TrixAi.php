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
    /** What the thirteen cards of an ordinary hand add up to. */
    private const ORDINARY_HAND = 104;

    /** Small cards of its suit behind a card before doubling it, and with another suit nearly empty. */
    private const SAFE_BEHIND = 3;

    private const ENOUGH_WITH_A_SHORT_SUIT = 2;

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
            $safe = array_values(array_filter($legal, fn (string $card) => ! Trix::isPenalty($card, $deal['contract'])));

            return Cards::lowest($safe !== [] ? $safe : $legal);
        }

        $led = Cards::suit($deal['trick'][0]['card']);
        $current = Cards::trickWinner($deal['trick'], null);

        if (! Cards::hasSuit($deal['hands'][$seat], $led)) {
            if ($teams && $current['seat'] === ($seat + 2) % Trix::PLAYERS) {
                return Cards::lowest($legal);
            }
            $penalties = array_values(array_filter($legal, fn (string $card) => Trix::isPenalty($card, $deal['contract'])));

            return Cards::highest($penalties !== [] ? $penalties : $legal);
        }

        $ducks = array_values(array_filter(
            $legal,
            fn (string $card) => ! (Cards::suit($card) === $led && Cards::power($card) > Cards::power($current['card'])),
        ));

        return Cards::lowest($ducks !== [] ? $ducks : $legal);
    }

    /**
     * The cards the computer doubles.
     *
     * @param  Deal  $deal
     * @return list<string>
     */
    public static function chooseDoubles(array $deal, int $seat): array
    {
        $hand = $deal['hands'][$seat];

        return array_values(array_filter(Trix::doublable($deal, $seat), fn (string $card) => self::worthDoubling($hand, $card)));
    }

    /**
     * Whether a card in this hand is likely to end with somebody else, so
     * doubling it pays. `_lib/trixAi.ts` says where the numbers come from.
     *
     * @param  list<string>  $hand
     */
    private static function worthDoubling(array $hand, string $card): bool
    {
        $suits = Cards::bySuit($hand);
        $suit = Cards::suit($card);
        $behind = count(array_filter($suits[$suit], fn (string $other) => Cards::power($other) < Cards::power($card)));
        $shortest = min(array_map('count', array_diff_key($suits, [$suit => true])));

        return $behind >= self::SAFE_BEHIND || ($behind >= self::ENOUGH_WITH_A_SHORT_SUIT && $shortest <= 1);
    }

    /**
     * The twos and threes, the last cards to go down in التركس.
     *
     * @param  list<string>  $hand
     */
    private static function smallCards(array $hand): int
    {
        return count(array_filter($hand, fn (string $card) => Cards::power($card) <= 3));
    }

    /**
     * The contract the kingdom holder names for its hand. With all five still to
     * name, التركس waits unless the hand has no small card at all: on points alone
     * it would open one kingdom in three.
     *
     * @param  list<string>  $hand
     * @param  list<string>  $remaining
     */
    public static function chooseContract(array $hand, array $remaining): string
    {
        $waits = count($remaining) === count(Trix::CONTRACTS) && self::smallCards($hand) > 0;
        $sorted = array_values($waits ? array_diff($remaining, ['trix']) : $remaining);
        usort($sorted, fn (string $a, string $b) => self::fit($hand, $b) <=> self::fit($hand, $a));

        return $sorted[0];
    }

    /**
     * The points a hand is likely to bring its king over an ordinary hand under
     * the same contract. `_lib/trixAi.ts` has the same numbers and says where
     * they come from.
     *
     * @param  list<string>  $hand
     */
    public static function fit(array $hand, string $contract): float
    {
        $above = array_sum(array_map(Cards::power(...), $hand)) - self::ORDINARY_HAND;
        $count = fn (callable $is): int => count(array_filter($hand, $is));
        $doubled = count(array_filter(Trix::doublesIn($hand, $contract), fn (string $card) => self::worthDoubling($hand, $card)));

        return match ($contract) {
            'queens' => -1.3 * $above - 9 * ($count(fn (string $c) => Cards::rank($c) === 12) - 1) + 34 * ($doubled - 0.5),
            'diamonds' => -1.35 * $above + 5 * ($count(fn (string $c) => Cards::suit($c) === 'D') - 3.25),
            'tricks' => -2 * $above,
            'kingOfHearts' => -1.1 * $above + (in_array('H13', $hand, true) ? 8 + 88 * $doubled : -19),
            default => 32 * (2 - self::smallCards($hand)),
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
}
