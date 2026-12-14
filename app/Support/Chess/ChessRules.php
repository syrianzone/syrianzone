<?php

namespace App\Support\Chess;

/**
 * A whole game of chess as a list of UCI moves from the initial position:
 * replay it, play one more move, and decide whether the board ended it.
 *
 * The board ends a game on checkmate (the mated side loses), then stalemate,
 * insufficient material, the third occurrence of a position, and 50 moves by
 * each side without a capture or a pawn move (all draws), in that order, so
 * a mate on the hundredth quiet half-move still wins. The repetition and
 * fifty-move draws apply at once, without a claim, as chess.js reports them.
 */
final class ChessRules
{
    /** The longest game the server keeps (plies); reaching it ends the game drawn. */
    public const MAX_PLIES = 1200;

    /**
     * Replay `$moves` from the initial position (or `$fen`). Null when any
     * move is not legal where it is played, or when a move follows the end of
     * the game.
     *
     * @param  list<string>  $moves
     * @return array{position: ChessPosition, counts: array<string, int>, outcome: array{winner: 'w'|'b'|null, reason: string}|null}|null
     */
    public static function replay(array $moves, ?string $fen = null): ?array
    {
        $position = $fen === null ? ChessPosition::initial() : ChessPosition::fromFen($fen);
        if ($position === null) {
            return null;
        }
        $counts = [$position->repetitionKey() => 1];
        $outcome = self::outcome($position, 1);

        foreach ($moves as $uci) {
            if ($outcome !== null) {
                return null;
            }
            $position = $position->play($uci);
            if ($position === null) {
                return null;
            }
            $key = $position->repetitionKey();
            $counts[$key] = ($counts[$key] ?? 0) + 1;
            $outcome = self::outcome($position, $counts[$key]);
        }

        return ['position' => $position, 'counts' => $counts, 'outcome' => $outcome];
    }

    /**
     * Play `$uci` after the stored game `$moves`, which are trusted (the
     * server wrote them). Null when the move is not legal there.
     *
     * @param  list<string>  $moves
     * @return array{position: ChessPosition, outcome: array{winner: 'w'|'b'|null, reason: string}|null}|null
     */
    public static function advance(array $moves, string $uci): ?array
    {
        $position = ChessPosition::initial();
        $counts = [$position->repetitionKey() => 1];
        foreach ($moves as $move) {
            $position = $position->play($move);
            if ($position === null) {
                return null;
            }
            $key = $position->repetitionKey();
            $counts[$key] = ($counts[$key] ?? 0) + 1;
        }

        $next = $position->play($uci);
        if ($next === null) {
            return null;
        }
        $key = $next->repetitionKey();

        return ['position' => $next, 'outcome' => self::outcome($next, ($counts[$key] ?? 0) + 1)];
    }

    /**
     * How the board ends the game at `$position`, or null while it goes on.
     * `$occurrences` is how many times this position has stood so far.
     *
     * @return array{winner: 'w'|'b'|null, reason: 'checkmate'|'stalemate'|'insufficient'|'threefold'|'fifty'}|null
     */
    public static function outcome(ChessPosition $position, int $occurrences): ?array
    {
        if ($position->legalMoves() === []) {
            return $position->inCheck()
                ? ['winner' => $position->turn === ChessPosition::WHITE ? ChessPosition::BLACK : ChessPosition::WHITE, 'reason' => 'checkmate']
                : ['winner' => null, 'reason' => 'stalemate'];
        }
        if ($position->isInsufficientMaterial()) {
            return ['winner' => null, 'reason' => 'insufficient'];
        }
        if ($occurrences >= 3) {
            return ['winner' => null, 'reason' => 'threefold'];
        }
        if ($position->halfmove >= 100) {
            return ['winner' => null, 'reason' => 'fifty'];
        }

        return null;
    }

    /**
     * Split a stored move list ("e2e4 e7e5") into moves.
     *
     * @return list<string>
     */
    public static function split(string $moves): array
    {
        return $moves === '' ? [] : explode(' ', $moves);
    }
}
