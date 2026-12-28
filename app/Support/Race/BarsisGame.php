<?php

namespace App\Support\Race;

use App\Support\Cards\CardGame;
use App\Support\Cards\IllegalAction;

/**
 * «برسيس» as an online table plays it (App\Services\Cards\CardTables): the
 * rules in Barsis, the cowries thrown here with a cryptographic source.
 * Options: `players`, 2 (one against one) or 4 (partners facing each other).
 * The state is public.
 */
final class BarsisGame implements CardGame
{
    public function start(array $options): array
    {
        return Barsis::createGame(self::players($options));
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
            'roll' => Barsis::roll($state, Barsis::drawThrows()),
            'move' => Barsis::move($state, (int) ($action['piece'] ?? -1), (int) ($action['index'] ?? 0)),
            default => throw new IllegalAction("barsis has no {$action['type']} action"),
        };
    }

    public function bot(array $state, int $seat): array
    {
        $move = $state['phase'] === 'move' ? Barsis::chooseMove($state) : null;

        return $move === null ? ['type' => 'roll'] : ['type' => 'move', 'piece' => $move['piece'], 'index' => $move['index']];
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
        return Barsis::units(self::players($options));
    }

    public function result(array $state): array
    {
        return ['totals' => Barsis::totals($state), 'winner' => $state['winner']];
    }

    public function hand(array $state, int $seat): array
    {
        return [];
    }

    public function legal(array $state, int $seat): array
    {
        $mine = ! $this->isOver($state) && $state['turn'] === $seat;
        $moves = $mine ? Barsis::legalMoves($state) : [];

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
        return (int) ($options['players'] ?? 4) === 2 ? 2 : 4;
    }
}
