<?php

namespace App\Support\Cards;

/**
 * The shared playing-card kit on the server: the PHP side of
 * resources/js/Domain/games/cards.ts and _lib/cardGames/{hand,trick}.ts.
 *
 * A card is its id, suit then rank, ace low: `S1` is the ace of spades and
 * `H13` the king of hearts, the same ids the TypeScript deck uses. Hands keep
 * the order they were dealt in, and every helper that picks "the lowest" or
 * "the highest" keeps the first of equals, like the reduce() it ports, so the
 * server's bots choose exactly what the offline ones would.
 */
final class Cards
{
    public const SUITS = ['S', 'H', 'D', 'C'];

    public const CARD_PATTERN = '/^[SHDC](1[0-3]|[1-9])$/';

    /**
     * The 52 cards in createDeck() order: spades A..K, then hearts, diamonds, clubs.
     *
     * @return list<string>
     */
    public static function deck(): array
    {
        $deck = [];
        foreach (self::SUITS as $suit) {
            for ($rank = 1; $rank <= 13; $rank++) {
                $deck[] = $suit.$rank;
            }
        }

        return $deck;
    }

    /**
     * Fisher-Yates with a cryptographic source, so nobody can predict a deal.
     *
     * @template T
     *
     * @param  list<T>  $items
     * @return list<T>
     */
    public static function shuffle(array $items): array
    {
        for ($i = count($items) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$items[$i], $items[$j]] = [$items[$j], $items[$i]];
        }

        return $items;
    }

    /**
     * Shuffle a deck and deal it into four hands of 13.
     *
     * @return list<list<string>>
     */
    public static function deal(): array
    {
        return array_chunk(self::shuffle(self::deck()), 13);
    }

    public static function suit(string $card): string
    {
        return $card[0];
    }

    public static function rank(string $card): int
    {
        return (int) substr($card, 1);
    }

    /** Playing power, ace high: the ace is stored as rank 1 but beats the king. */
    public static function power(string $card): int
    {
        $rank = self::rank($card);

        return $rank === 1 ? 14 : $rank;
    }

    /**
     * @param  list<string>  $cards
     * @return array<string, list<string>> every suit, even when empty, in SUITS order
     */
    public static function bySuit(array $cards): array
    {
        $groups = array_fill_keys(self::SUITS, []);
        foreach ($cards as $card) {
            $groups[self::suit($card)][] = $card;
        }

        return $groups;
    }

    /**
     * @param  list<string>  $cards
     */
    public static function lowest(array $cards): string
    {
        $low = $cards[0] ?? throw new \LogicException('no cards to choose from');
        foreach ($cards as $card) {
            if (self::power($card) < self::power($low)) {
                $low = $card;
            }
        }

        return $low;
    }

    /**
     * @param  list<string>  $cards
     */
    public static function highest(array $cards): string
    {
        $high = $cards[0] ?? throw new \LogicException('no cards to choose from');
        foreach ($cards as $card) {
            if (self::power($card) > self::power($high)) {
                $high = $card;
            }
        }

        return $high;
    }

    /**
     * The run of sure tricks from the ace down: A, AK, AKQ...
     *
     * @param  list<string>  $cards
     */
    public static function topSequence(array $cards): int
    {
        $powers = array_flip(array_map(self::power(...), $cards));
        $run = 0;
        for ($wanted = 14; isset($powers[$wanted]); $wanted--) {
            $run++;
        }

        return $run;
    }

    /**
     * @param  list<string>  $hand
     */
    public static function hasSuit(array $hand, string $suit): bool
    {
        foreach ($hand as $card) {
            if (self::suit($card) === $suit) {
                return true;
            }
        }

        return false;
    }

    /**
     * Follow suit: a seat holding the led suit must play it; leading, or
     * holding none of it, leaves every card legal.
     *
     * @param  list<string>  $hand
     * @return list<string>
     */
    public static function followSuit(array $hand, ?string $led): array
    {
        if ($led === null || ! self::hasSuit($hand, $led)) {
            return $hand;
        }

        return array_values(array_filter($hand, fn (string $card) => self::suit($card) === $led));
    }

    /**
     * Whether `$challenger` beats `$incumbent` in a trick led with `$led`. A trump
     * beats any plain card; otherwise only a higher card of the led suit wins.
     */
    public static function beats(string $challenger, string $incumbent, string $led, ?string $trump): bool
    {
        $challengerTrumps = $trump !== null && self::suit($challenger) === $trump;
        $incumbentTrumps = $trump !== null && self::suit($incumbent) === $trump;
        if ($challengerTrumps !== $incumbentTrumps) {
            return $challengerTrumps;
        }
        if ($challengerTrumps) {
            return self::power($challenger) > self::power($incumbent);
        }
        if (self::suit($challenger) === $led && self::suit($incumbent) === $led) {
            return self::power($challenger) > self::power($incumbent);
        }

        return self::suit($challenger) === $led;
    }

    /**
     * @param  list<array{seat: int, card: string}>  $plays
     * @return array{seat: int, card: string}
     */
    public static function trickWinner(array $plays, ?string $trump): array
    {
        $best = $plays[0] ?? throw new \LogicException('a trick needs at least one card');
        $led = self::suit($best['card']);
        foreach ($plays as $play) {
            if (self::beats($play['card'], $best['card'], $led, $trump)) {
                $best = $play;
            }
        }

        return $best;
    }

    /**
     * A hand without one card, order kept.
     *
     * @param  list<string>  $hand
     * @return list<string>
     */
    public static function without(array $hand, string $card): array
    {
        return array_values(array_filter($hand, fn (string $c) => $c !== $card));
    }
}
