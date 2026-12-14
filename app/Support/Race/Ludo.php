<?php

namespace App\Support\Race;

use App\Support\Cards\IllegalAction;

/**
 * «لودو» on the server: the PHP side of resources/js/Pages/Games/_lib/ludo.ts,
 * pinned to it by tests/fixtures/ludo-parity.json. Pure functions over the
 * same plain state; the die is an argument, so LudoGame rolls it.
 *
 * Positions count from a colour's own start square: -1 in base, 0..50 on the
 * 52-square track, 51..55 in the home column, 56 home. Colour c starts on
 * track square 13c; two players take opposite colours.
 *
 * @phpstan-type LudoState array{players: int, pieces: list<list<int>>, turn: int, phase: string, roll: int|null, winner: int|null, last: array{seat: int, roll: int, piece: int|null, from: int|null, to: int|null, captured: list<int>}|null}
 */
final class Ludo
{
    public const TRACK = 52;

    public const LAST_TRACK = 50;

    public const HOME = 56;

    public const PIECES = 4;

    public const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];

    public static function colorOf(int $players, int $seat): int
    {
        return $players === 2 ? $seat * 2 : $seat;
    }

    public static function squareOf(int $color, int $position): ?int
    {
        return $position < 0 || $position > self::LAST_TRACK ? null : ($color * 13 + $position) % self::TRACK;
    }

    public static function isSafe(int $square): bool
    {
        return in_array($square, self::SAFE_SQUARES, true);
    }

    /**
     * @return array<string, mixed>
     */
    public static function createGame(int $players): array
    {
        return [
            'players' => $players,
            'pieces' => array_fill(0, $players, array_fill(0, self::PIECES, -1)),
            'turn' => 0,
            'phase' => 'roll',
            'roll' => null,
            'winner' => null,
            'last' => null,
        ];
    }

    public static function target(int $from, int $roll): ?int
    {
        if ($from < 0) {
            return $roll === 6 ? 0 : null;
        }

        return $from + $roll <= self::HOME ? $from + $roll : null;
    }

    /**
     * @param  array<string, mixed>  $state
     * @return list<array{piece: int, index: int, from: int, to: int}>
     */
    public static function legalMoves(array $state): array
    {
        if ($state['phase'] !== 'move' || $state['roll'] === null) {
            return [];
        }
        $moves = [];
        foreach ($state['pieces'][$state['turn']] as $k => $from) {
            $to = self::target($from, $state['roll']);
            if ($to !== null) {
                $moves[] = ['piece' => $state['turn'] * self::PIECES + $k, 'index' => 0, 'from' => $from, 'to' => $to];
            }
        }

        return $moves;
    }

    /**
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    private static function nextTurn(array $state, bool $again): array
    {
        return [...$state, 'turn' => $again ? $state['turn'] : ($state['turn'] + 1) % $state['players'], 'phase' => 'roll', 'roll' => null];
    }

    /**
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     *
     * @throws IllegalAction
     */
    public static function roll(array $state, int $value): array
    {
        if ($state['phase'] !== 'roll') {
            throw new IllegalAction('not the time to roll');
        }
        if ($value < 1 || $value > 6) {
            throw new IllegalAction('a die shows 1 to 6');
        }
        $rolled = [
            ...$state,
            'phase' => 'move',
            'roll' => $value,
            'last' => ['seat' => $state['turn'], 'roll' => $value, 'piece' => null, 'from' => null, 'to' => null, 'captured' => []],
        ];

        return self::legalMoves($rolled) !== [] ? $rolled : self::nextTurn($rolled, $value === 6);
    }

    /**
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     *
     * @throws IllegalAction
     */
    public static function move(array $state, int $piece): array
    {
        $chosen = null;
        foreach (self::legalMoves($state) as $m) {
            if ($m['piece'] === $piece) {
                $chosen = $m;
                break;
            }
        }
        if ($chosen === null) {
            throw new IllegalAction('illegal move');
        }
        $seat = $state['turn'];
        $pieces = $state['pieces'];
        $pieces[$seat][$piece - $seat * self::PIECES] = $chosen['to'];

        $captured = [];
        $square = self::squareOf(self::colorOf($state['players'], $seat), $chosen['to']);
        if ($square !== null && ! self::isSafe($square)) {
            foreach ($pieces as $other => $row) {
                if ($other === $seat) {
                    continue;
                }
                foreach ($row as $j => $position) {
                    if (self::squareOf(self::colorOf($state['players'], $other), $position) === $square) {
                        $pieces[$other][$j] = -1;
                        $captured[] = $other * self::PIECES + $j;
                    }
                }
            }
        }

        $last = ['seat' => $seat, 'roll' => $state['roll'], 'piece' => $piece, 'from' => $chosen['from'], 'to' => $chosen['to'], 'captured' => $captured];
        if (array_filter($pieces[$seat], fn (int $p) => $p !== self::HOME) === []) {
            return [...$state, 'pieces' => $pieces, 'phase' => 'over', 'roll' => null, 'winner' => $seat, 'last' => $last];
        }

        return self::nextTurn([...$state, 'pieces' => $pieces, 'last' => $last], $state['roll'] === 6);
    }

    /**
     * @param  array<string, mixed>  $state
     * @return list<int>
     */
    public static function totals(array $state): array
    {
        return array_map(fn (array $row) => array_sum($row) + count($row), $state['pieces']);
    }

    // ***** the computer *****

    /**
     * @param  array<string, mixed>  $state
     */
    private static function threatened(array $state, int $seat, int $square): bool
    {
        foreach ($state['pieces'] as $other => $row) {
            if ($other === $seat) {
                continue;
            }
            $color = self::colorOf($state['players'], $other);
            foreach ($row as $position) {
                if ($position < 0 || $position > self::LAST_TRACK) {
                    continue;
                }
                for ($d = 1; $d <= 6; $d++) {
                    if ($position + $d <= self::LAST_TRACK && self::squareOf($color, $position + $d) === $square) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    /**
     * The computer's move, as ludo.ts chooseMove() picks it.
     *
     * @param  array<string, mixed>  $state
     * @return array{piece: int, index: int, from: int, to: int}|null
     */
    public static function chooseMove(array $state): ?array
    {
        $seat = $state['turn'];
        $color = self::colorOf($state['players'], $seat);
        $best = null;
        $bestScore = PHP_INT_MIN;
        foreach (self::legalMoves($state) as $m) {
            $square = self::squareOf($color, $m['to']);
            $bonus = 0;
            if ($m['to'] === self::HOME) {
                $bonus += 100;
            }
            if ($m['from'] < 0) {
                $bonus += 60;
            }
            if ($square !== null && ! self::isSafe($square)) {
                $captures = false;
                foreach ($state['pieces'] as $other => $row) {
                    if ($other === $seat) {
                        continue;
                    }
                    foreach ($row as $p) {
                        if (self::squareOf(self::colorOf($state['players'], $other), $p) === $square) {
                            $captures = true;
                        }
                    }
                }
                if ($captures) {
                    $bonus += 80;
                } elseif (self::threatened($state, $seat, $square)) {
                    $bonus -= 40;
                }
            } else {
                $bonus += 30;
            }
            $from = self::squareOf($color, $m['from']);
            if ($from !== null && ! self::isSafe($from) && self::threatened($state, $seat, $from)) {
                $bonus += 20;
            }
            $score = $bonus * 100 + $m['to'];
            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $m;
            }
        }

        return $best;
    }
}
