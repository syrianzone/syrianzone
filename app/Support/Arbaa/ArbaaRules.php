<?php

namespace App\Support\Arbaa;

/**
 * «الأربعة تربح»: four in a row on a 7 × 6 board. The server's referee for
 * online games, a port of resources/js/Pages/Games/_lib/arbaa.ts (the offline
 * modes' rules). tests/fixtures/arbaa-parity.json holds move lists both sides
 * must agree on; ArbaaRulesParityTest and arbaa.parity.test.ts check them.
 *
 * The board is a flat list read row by row, top row first, so `row * COLS +
 * col` is a cell. A disc falls to the lowest empty cell of its column. A game
 * is its move list: the columns played as the digits 1-7 (column + 1).
 */
final class ArbaaRules
{
    public const COLS = 7;

    public const ROWS = 6;

    public const CELLS = self::COLS * self::ROWS;

    /** The four directions a line can run; the opposite four are walked by negating. */
    private const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];

    /**
     * The empty game: player 1 to move.
     *
     * @return array{board: list<int>, moves: string, turn: int, winner: int|null, line: list<int>, draw: bool}
     */
    public static function newGame(): array
    {
        return [
            'board' => array_fill(0, self::CELLS, 0),
            'moves' => '',
            'turn' => 1,
            'winner' => null,
            'line' => [],
            'draw' => false,
        ];
    }

    /**
     * @param  array{winner: int|null, draw: bool}  $state
     */
    public static function isOver(array $state): bool
    {
        return $state['winner'] !== null || $state['draw'];
    }

    /**
     * The row a disc dropped in `col` would land on, or -1 when the column is
     * full or not a column.
     *
     * @param  list<int>  $board
     */
    public static function landingRow(array $board, int $col): int
    {
        if ($col < 0 || $col >= self::COLS) {
            return -1;
        }
        for ($row = self::ROWS - 1; $row >= 0; $row--) {
            if ($board[$row * self::COLS + $col] === 0) {
                return $row;
            }
        }

        return -1;
    }

    /**
     * The cells of every line of four or more through `index` (the last disc),
     * sorted; empty when there is none. One disc can finish two lines at once.
     *
     * @param  list<int>  $board
     * @return list<int>
     */
    public static function winningLine(array $board, int $index): array
    {
        $player = $board[$index] ?? 0;
        if ($player === 0) {
            return [];
        }
        $row0 = intdiv($index, self::COLS);
        $col0 = $index % self::COLS;
        $found = [];

        foreach (self::DIRECTIONS as [$dr, $dc]) {
            $line = [$index];
            foreach ([1, -1] as $sign) {
                $r = $row0 + $dr * $sign;
                $c = $col0 + $dc * $sign;
                while ($r >= 0 && $r < self::ROWS && $c >= 0 && $c < self::COLS && $board[$r * self::COLS + $c] === $player) {
                    $line[] = $r * self::COLS + $c;
                    $r += $dr * $sign;
                    $c += $dc * $sign;
                }
            }
            if (count($line) >= 4) {
                array_push($found, ...$line);
            }
        }

        $found = array_values(array_unique($found));
        sort($found);

        return $found;
    }

    /**
     * The state after the side to move drops a disc in `col` (0-based), or
     * null when it cannot: the game is over, or the column is full or unknown.
     *
     * @param  array{board: list<int>, moves: string, turn: int, winner: int|null, line: list<int>, draw: bool}  $state
     * @return array{board: list<int>, moves: string, turn: int, winner: int|null, line: list<int>, draw: bool}|null
     */
    public static function play(array $state, int $col): ?array
    {
        if (self::isOver($state)) {
            return null;
        }
        $row = self::landingRow($state['board'], $col);
        if ($row === -1) {
            return null;
        }

        $index = $row * self::COLS + $col;
        $board = $state['board'];
        $board[$index] = $state['turn'];
        $moves = $state['moves'].($col + 1);
        $line = self::winningLine($board, $index);
        $winner = $line !== [] ? $state['turn'] : null;

        return [
            'board' => $board,
            'moves' => $moves,
            'turn' => self::other($state['turn']),
            'winner' => $winner,
            'line' => $line,
            'draw' => $winner === null && strlen($moves) === self::CELLS,
        ];
    }

    /**
     * The game a move list describes, or null when it is not a legal game:
     * anything but the digits 1-7, more than 42 moves, a move into a full
     * column or a move after the game ended.
     *
     * @return array{board: list<int>, moves: string, turn: int, winner: int|null, line: list<int>, draw: bool}|null
     */
    public static function replay(string $moves): ?array
    {
        if (strlen($moves) > self::CELLS || preg_match('/^[1-7]*$/', $moves) !== 1) {
            return null;
        }

        $state = self::newGame();
        foreach (str_split($moves) as $digit) {
            if ($digit === '') {
                continue;
            }
            $state = self::play($state, (int) $digit - 1);
            if ($state === null) {
                return null;
            }
        }

        return $state;
    }

    public static function other(int $player): int
    {
        return $player === 1 ? 2 : 1;
    }
}
