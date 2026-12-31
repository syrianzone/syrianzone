<?php

namespace App\Support\Race;

use App\Support\Cards\CardGame;
use App\Support\Cards\IllegalAction;

/**
 * «لودو» as an online table plays it (App\Services\Cards\CardTables): the
 * rules in Ludo, the die rolled here with a cryptographic source. Options:
 * `players`, 2 to 4 seats. Every seat plays alone; the state is public.
 */
final class LudoGame implements CardGame
{
    public function start(array $options): array
    {
        return Ludo::createGame(self::players($options));
    }

    public function turn(array $state): ?int
    {
        return $this->isOver($state) ? null : $state['turn'];
    }

    public function asked(array $state): ?array
    {
        return null;
    }

    public function act(array $state, int $seat, array $action): array
    {
        return match ($action['type']) {
            'roll' => Ludo::roll($state, random_int(1, 6)),
            'move' => Ludo::move($state, (int) ($action['piece'] ?? -1)),
            default => throw new IllegalAction("ludo has no {$action['type']} action"),
        };
    }

    public function bot(array $state, int $seat): array
    {
        $move = $state['phase'] === 'move' ? Ludo::chooseMove($state) : null;

        return $move === null ? ['type' => 'roll'] : ['type' => 'move', 'piece' => $move['piece']];
    }

    public function advance(array $state): array
    {
        return $state;
    }

    public function isOver(array $state): bool
    {
        return $state['phase'] === 'over';
    }

    public function tricksPlayed(array $state): int
    {
        return 0;
    }

    public function units(array $options): array
    {
        return array_map(fn (int $seat) => [$seat], range(0, self::players($options) - 1));
    }

    public function result(array $state): array
    {
        return ['totals' => Ludo::totals($state), 'winner' => $state['winner']];
    }

    public function hand(array $state, int $seat): array
    {
        return [];
    }

    public function legal(array $state, int $seat): array
    {
        $mine = ! $this->isOver($state) && $state['turn'] === $seat;
        $moves = $mine ? Ludo::legalMoves($state) : [];

        return ['roll' => $mine && $moves === [], 'moves' => $moves];
    }

    public function view(array $state): array
    {
        return $state;
    }

    /**
     * @param  array<string, mixed>  $options
     */
    public static function players(array $options): int
    {
        $players = (int) ($options['players'] ?? 4);

        return in_array($players, [2, 3, 4], true) ? $players : 4;
    }
}
