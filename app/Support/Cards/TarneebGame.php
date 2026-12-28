<?php

namespace App\Support\Cards;

/**
 * Tarneeb as an online table plays it: a match of rounds to 41, the round
 * rules in Tarneeb and the computer in TarneebAi. Dealer 0 deals first, as
 * offline.
 *
 * State: `match` (round, dealer, scores, winner), `round` (Tarneeb's round,
 * every hand included) and `last_round`, the summary of the deal just scored.
 */
final class TarneebGame implements CardGame
{
    public function start(array $options): array
    {
        $match = Tarneeb::createMatch();

        return ['match' => $match, 'round' => Tarneeb::createRound(Cards::deal(), $match['dealer']), 'last_round' => null];
    }

    public function turn(array $state): ?int
    {
        return $this->isOver($state) ? null : $state['round']['turn'];
    }

    public function asked(array $state): ?array
    {
        return null;
    }

    public function act(array $state, int $seat, array $action): array
    {
        $round = $state['round'];
        $round = match ($action['type']) {
            'bid' => Tarneeb::bid($round, $seat, (int) ($action['value'] ?? 0)),
            'pass' => Tarneeb::pass($round, $seat),
            'trump' => Tarneeb::chooseTrump($round, $seat, (string) ($action['suit'] ?? '')),
            'play' => Tarneeb::playCard($round, $seat, (string) ($action['card'] ?? '')),
            default => throw new IllegalAction("tarneeb has no {$action['type']} action"),
        };

        return [...$state, 'round' => $round];
    }

    public function bot(array $state, int $seat): array
    {
        $round = $state['round'];

        return match ($round['phase']) {
            'bidding' => ($value = TarneebAi::chooseBid($round, $seat)) === null ? ['type' => 'pass'] : ['type' => 'bid', 'value' => $value],
            'trump' => ['type' => 'trump', 'suit' => TarneebAi::chooseTrump($round, $seat)],
            default => ['type' => 'play', 'card' => TarneebAi::choosePlay($round, $seat)],
        };
    }

    public function advance(array $state): array
    {
        $round = $state['round'];
        $points = Tarneeb::roundPoints($round);
        $match = Tarneeb::applyRound($state['match'], $points);
        $last = [
            'dealer' => $round['dealer'],
            'declarer' => $round['declarer'],
            'bid' => $round['auction']['high_bid'],
            'trump' => $round['trump'],
            'tricks' => $round['tricks'],
            'points' => $points,
            'redeal' => Tarneeb::isRedeal($round),
        ];
        if ($match['winner'] !== null) {
            return [...$state, 'match' => $match, 'last_round' => $last];
        }

        return ['match' => $match, 'round' => Tarneeb::createRound(Cards::deal(), $match['dealer']), 'last_round' => $last];
    }

    public function isOver(array $state): bool
    {
        return $state['match']['winner'] !== null;
    }

    public function tricksPlayed(array $state): int
    {
        return count($state['round']['history']);
    }

    public function units(array $options): array
    {
        return [[0, 2], [1, 3]];
    }

    public function result(array $state): array
    {
        return ['totals' => $state['match']['scores'], 'winner' => $state['match']['winner']];
    }

    public function hand(array $state, int $seat): array
    {
        return $state['round']['hands'][$seat];
    }

    public function legal(array $state, int $seat): array
    {
        $round = $state['round'];
        $none = ['cards' => [], 'bids' => [], 'contracts' => [], 'pass' => false, 'trump' => false];
        if ($this->isOver($state) || $round['turn'] !== $seat) {
            return $none;
        }

        return match ($round['phase']) {
            'bidding' => [...$none, 'bids' => Tarneeb::legalBids($round), 'pass' => true],
            'trump' => [...$none, 'trump' => true],
            'playing' => [...$none, 'cards' => Tarneeb::legalPlays($round, $seat)],
            default => $none,
        };
    }

    /**
     * @return array{match: array{round: int, dealer: int, scores: array{0: int, 1: int}, winner: int|null, target: int}, round: array{dealer: int, phase: string, trump: string|null, declarer: int|null, turn: int|null, high_bid: int|null, high_seat: int|null, actions: list<array{seat: int, value?: int, pass?: true}>, trick: list<array{seat: int, card: string}>, last_trick: array{plays: list<array{seat: int, card: string}>, winner: int}|null, tricks: array{0: int, 1: int}, hand_sizes: list<int>}, last_round: array{dealer: int, declarer: int|null, bid: int|null, trump: string|null, tricks: array{0: int, 1: int}, points: array{0: int, 1: int}, redeal: bool}|null}
     */
    public function view(array $state): array
    {
        $round = $state['round'];
        $history = $round['history'];

        return [
            'match' => [...$state['match'], 'target' => Tarneeb::TARGET],
            'round' => [
                'dealer' => $round['dealer'],
                'phase' => $round['phase'],
                'trump' => $round['trump'],
                'declarer' => $round['declarer'],
                'turn' => $round['turn'],
                'high_bid' => $round['auction']['high_bid'],
                'high_seat' => $round['auction']['high_seat'],
                'actions' => $round['auction']['actions'],
                'trick' => $round['trick'],
                'last_trick' => $history === [] ? null : $history[count($history) - 1],
                'tricks' => $round['tricks'],
                'hand_sizes' => array_map('count', $round['hands']),
            ],
            'last_round' => $state['last_round'],
        ];
    }
}
