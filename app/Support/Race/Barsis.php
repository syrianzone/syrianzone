<?php

namespace App\Support\Race;

use App\Support\Cards\IllegalAction;

/**
 * «برسيس» on the server: the PHP side of resources/js/Pages/Games/_lib/barsis.ts,
 * pinned to it by tests/fixtures/barsis-parity.json. Pure functions over the
 * same plain state; the shells are an argument, so BarsisGame throws them.
 *
 * A cross of four arms (three columns by eight squares) around the kitchen.
 * A piece enters down the middle of its own arm, goes once round anticlockwise
 * and comes back up the same middle into the kitchen: 83 steps. Positions:
 * -1 off the board, 0..82 on the way, 83 the kitchen; 7..75 is the shared
 * ring. A square is [arm, column, row from the kitchen].
 *
 * Mouths up on six cowries: 2, 3 and 4 move that many and end the throwing.
 * شكّة (0) 6, دست (1) 10 and a خال, بنج (5) 25 and a خال, بارا (6) 12, and each
 * of those throws again. The خال is a pool value of 1, and the only way in.
 */
final class Barsis
{
    public const KITCHEN = 83;

    public const RING_FIRST = 7;

    public const RING_LAST = 75;

    public const PIECES = 4;

    public const SHELLS = 6;

    public const MAX_THROWS = 12;

    public const THROW_STEPS = [6, 10, 2, 3, 4, 25, 12];

    public const KHAL = 1;

    private const REACH = [1, 2, 3, 4, 6, 10, 12, 25];

    public static function throwsAgain(int $up): bool
    {
        return in_array($up, [0, 1, 5, 6], true);
    }

    public static function hasKhal(int $up): bool
    {
        return $up === 1 || $up === 5;
    }

    public static function armOf(int $players, int $seat): int
    {
        return $players === 2 ? $seat * 2 : $seat;
    }

    /**
     * @return list<list<int>>
     */
    public static function units(int $players): array
    {
        return $players === 4 ? [[0, 2], [1, 3]] : [[0], [1]];
    }

    public static function unitOf(int $players, int $seat): int
    {
        return $players === 4 ? $seat % 2 : $seat;
    }

    /**
     * @return array{0: int, 1: int, 2: int}|null
     */
    public static function squareOf(int $arm, int $position): ?array
    {
        if ($position < 0 || $position >= self::KITCHEN) {
            return null;
        }
        if ($position <= 7) {
            return [$arm, 1, $position];
        }
        if ($position <= 15) {
            return [$arm, 2, 15 - $position];
        }
        if ($position <= 66) {
            $j = intdiv($position - 16, 17);
            $i = ($position - 16) % 17;
            $a = ($arm + 1 + $j) % 4;
            if ($i < 8) {
                return [$a, 0, $i];
            }

            return $i === 8 ? [$a, 1, 7] : [$a, 2, 16 - $i];
        }
        if ($position <= 74) {
            return [$arm, 0, $position - 67];
        }

        return $position === 75 ? [$arm, 1, 7] : [$arm, 1, 82 - $position];
    }

    /**
     * @param  array{0: int, 1: int, 2: int}  $square
     */
    public static function isSafe(array $square): bool
    {
        return $square[1] !== 1 && $square[2] === 5;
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
            'throws' => [],
            'pool' => [],
            'winner' => null,
            'last' => null,
        ];
    }

    /**
     * @param  array<string, mixed>  $state
     * @return list<int>
     */
    private static function movers(array $state): array
    {
        $seat = $state['turn'];
        foreach ($state['pieces'][$seat] as $p) {
            if ($p !== self::KITCHEN) {
                return [$seat];
            }
        }

        return $state['players'] === 4 ? [($seat + 2) % 4] : [];
    }

    /**
     * @param  array<string, mixed>  $state
     * @param  array{0: int, 1: int, 2: int}  $square
     * @return list<int>
     */
    private static function opponentsOn(array $state, int $seat, array $square): array
    {
        $found = [];
        foreach ($state['pieces'] as $other => $row) {
            if (self::unitOf($state['players'], $other) === self::unitOf($state['players'], $seat)) {
                continue;
            }
            foreach ($row as $k => $position) {
                if (self::squareOf(self::armOf($state['players'], $other), $position) === $square) {
                    $found[] = $other * self::PIECES + $k;
                }
            }
        }

        return $found;
    }

    /**
     * @param  array<string, mixed>  $state
     */
    private static function destination(array $state, int $owner, int $from, int $value): ?int
    {
        if ($from === self::KITCHEN) {
            return null;
        }
        if ($from < 0) {
            return $value === self::KHAL ? 0 : null;
        }
        $to = $from + $value;
        if ($to > self::KITCHEN) {
            return null;
        }
        $square = self::squareOf(self::armOf($state['players'], $owner), $to);
        if ($square !== null && self::isSafe($square) && self::opponentsOn($state, $owner, $square) !== []) {
            return null;
        }

        return $to;
    }

    /**
     * @param  array<string, mixed>  $state
     * @return list<array{piece: int, index: int, value: int, from: int, to: int}>
     */
    public static function legalMoves(array $state): array
    {
        if ($state['phase'] !== 'move') {
            return [];
        }
        $moves = [];
        $seen = [];
        foreach ($state['pool'] as $index => $value) {
            if (isset($seen[$value])) {
                continue;
            }
            $seen[$value] = true;
            foreach (self::movers($state) as $owner) {
                foreach ($state['pieces'][$owner] as $k => $from) {
                    $to = self::destination($state, $owner, $from, $value);
                    if ($to !== null) {
                        $moves[] = ['piece' => $owner * self::PIECES + $k, 'index' => $index, 'value' => $value, 'from' => $from, 'to' => $to];
                    }
                }
            }
        }

        return $moves;
    }

    /**
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    private static function endTurn(array $state): array
    {
        return [...$state, 'turn' => ($state['turn'] + 1) % $state['players'], 'phase' => 'roll', 'pool' => []];
    }

    /**
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     */
    private static function settle(array $state): array
    {
        return $state['phase'] === 'move' && self::legalMoves($state) === [] ? self::endTurn($state) : $state;
    }

    /**
     * @param  array<string, mixed>  $state
     * @param  list<int>  $ups
     * @return array<string, mixed>
     *
     * @throws IllegalAction
     */
    public static function roll(array $state, array $ups): array
    {
        // A table saved before a rule closed its last move has none left: the player throws again.
        if ($state['phase'] === 'over' || self::legalMoves($state) !== []) {
            throw new IllegalAction('not the time to throw');
        }
        $count = count($ups);
        if ($count === 0 || $count > self::MAX_THROWS) {
            throw new IllegalAction('bad throws');
        }
        $pool = [];
        foreach (array_values($ups) as $i => $up) {
            if ($up < 0 || $up > self::SHELLS) {
                throw new IllegalAction('bad throw');
            }
            if (($i === $count - 1) !== (! self::throwsAgain($up) || $i === self::MAX_THROWS - 1)) {
                throw new IllegalAction('bad throw sequence');
            }
            $pool[] = self::THROW_STEPS[$up];
            if (self::hasKhal($up)) {
                $pool[] = self::KHAL;
            }
        }
        $ups = array_values($ups);

        return self::settle([...$state, 'phase' => 'move', 'throws' => $ups, 'pool' => $pool, 'last' => ['seat' => $state['turn'], 'ups' => $ups]]);
    }

    /**
     * One turn's throws from six fair shells, drawn with a cryptographic source.
     *
     * @return list<int>
     */
    public static function drawThrows(): array
    {
        $ups = [];
        do {
            $up = 0;
            for ($i = 0; $i < self::SHELLS; $i++) {
                $up += random_int(0, 1);
            }
            $ups[] = $up;
        } while (self::throwsAgain($up) && count($ups) < self::MAX_THROWS);

        return $ups;
    }

    /**
     * @param  array<string, mixed>  $state
     * @return array<string, mixed>
     *
     * @throws IllegalAction
     */
    public static function move(array $state, int $piece, int $index): array
    {
        $value = $state['pool'][$index] ?? null;
        $owner = intdiv($piece, self::PIECES);
        $k = $piece % self::PIECES;
        if ($value === null || $piece < 0 || $state['phase'] !== 'move' || ! in_array($owner, self::movers($state), true)) {
            throw new IllegalAction('illegal move');
        }
        $from = $state['pieces'][$owner][$k] ?? null;
        $to = $from === null ? null : self::destination($state, $owner, $from, $value);
        if ($to === null) {
            throw new IllegalAction('illegal move');
        }

        $pieces = $state['pieces'];
        $pieces[$owner][$k] = $to;
        $square = self::squareOf(self::armOf($state['players'], $owner), $to);
        $captured = $square !== null && ! self::isSafe($square) && $to >= self::RING_FIRST && $to <= self::RING_LAST
            ? self::opponentsOn($state, $owner, $square)
            : [];
        foreach ($captured as $id) {
            $pieces[intdiv($id, self::PIECES)][$id % self::PIECES] = -1;
        }

        $pool = $state['pool'];
        array_splice($pool, $index, 1);
        $last = ['seat' => $state['turn'], 'piece' => $piece, 'value' => $value, 'from' => $from, 'to' => $to, 'captured' => $captured];
        $unit = self::unitOf($state['players'], $owner);
        $done = true;
        foreach (self::units($state['players'])[$unit] as $seat) {
            foreach ($pieces[$seat] as $p) {
                $done = $done && $p === self::KITCHEN;
            }
        }
        if ($done) {
            return [...$state, 'pieces' => $pieces, 'pool' => [], 'phase' => 'over', 'winner' => $unit, 'last' => $last];
        }
        $next = [...$state, 'pieces' => $pieces, 'pool' => $pool, 'last' => $last];

        return $pool === [] ? self::endTurn($next) : self::settle($next);
    }

    /**
     * @param  array<string, mixed>  $state
     * @return list<int>
     */
    public static function totals(array $state): array
    {
        return array_map(function (array $side) use ($state) {
            $sum = 0;
            foreach ($side as $seat) {
                $sum += array_sum($state['pieces'][$seat]) + count($state['pieces'][$seat]);
            }

            return $sum;
        }, self::units($state['players']));
    }

    // ***** the computer *****

    /**
     * @param  array<string, mixed>  $state
     * @param  array{0: int, 1: int, 2: int}  $square
     */
    private static function threatened(array $state, int $owner, array $square): bool
    {
        foreach ($state['pieces'] as $other => $row) {
            if (self::unitOf($state['players'], $other) === self::unitOf($state['players'], $owner)) {
                continue;
            }
            $arm = self::armOf($state['players'], $other);
            foreach ($row as $position) {
                if ($position < 0 || $position >= self::KITCHEN) {
                    continue;
                }
                foreach (self::REACH as $d) {
                    if ($position + $d <= self::RING_LAST && self::squareOf($arm, $position + $d) === $square) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    /**
     * The computer's move, as barsis.ts chooseMove() picks it.
     *
     * @param  array<string, mixed>  $state
     * @return array{piece: int, index: int, value: int, from: int, to: int}|null
     */
    public static function chooseMove(array $state): ?array
    {
        $best = null;
        $bestScore = PHP_INT_MIN;
        foreach (self::legalMoves($state) as $m) {
            $owner = intdiv($m['piece'], self::PIECES);
            $arm = self::armOf($state['players'], $owner);
            $square = self::squareOf($arm, $m['to']);
            $bonus = 0;
            if ($m['to'] === self::KITCHEN) {
                $bonus += 100;
            }
            if ($m['from'] < 0) {
                $bonus += 60;
            }
            if ($square === null || $m['to'] < self::RING_FIRST || $m['to'] > self::RING_LAST || self::isSafe($square)) {
                $bonus += 30;
            } elseif (self::opponentsOn($state, $owner, $square) !== []) {
                $bonus += 80;
            } elseif (self::threatened($state, $owner, $square)) {
                $bonus -= 40;
            }
            $at = self::squareOf($arm, $m['from']);
            if ($at !== null && $m['from'] >= self::RING_FIRST && $m['from'] <= self::RING_LAST && ! self::isSafe($at) && self::threatened($state, $owner, $at)) {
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
