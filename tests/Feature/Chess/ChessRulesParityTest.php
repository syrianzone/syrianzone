<?php

use App\Support\Chess\ChessPosition;
use App\Support\Chess\ChessRules;

/*
|--------------------------------------------------------------------------
| The server referee agrees with chess.js
|--------------------------------------------------------------------------
|
| tests/fixtures/chess-parity.json is written from chess.js by
| resources/js/Pages/Games/_lib/chess.parity.test.ts. Every case must replay
| here to the same result: where the moves stop being legal, the final FEN,
| check, the sorted legal moves and how the board ended the game. The perft
| counts prove the move generator on the standard test positions.
|
*/

/**
 * @return array{perft: list<array{fen: string, depth: int, nodes: int}>, games: list<array<string, mixed>>}
 */
function chessParityFixture(): array
{
    return json_decode((string) file_get_contents(base_path('tests/fixtures/chess-parity.json')), true, flags: JSON_THROW_ON_ERROR);
}

/**
 * Replay a case the way chess.ts does: stop at the first move that is
 * illegal or that follows the end of the game.
 *
 * @param  array{name: string, fen: string, moves: list<string>}  $case
 * @return array<string, mixed>
 */
function chessReplayCase(array $case): array
{
    $position = ChessPosition::fromFen($case['fen']);
    expect($position)->not->toBeNull($case['name']);
    $counts = [$position->repetitionKey() => 1];
    $outcome = ChessRules::outcome($position, 1);
    $illegalAt = null;

    foreach ($case['moves'] as $i => $uci) {
        $next = $outcome === null ? $position->play($uci) : null;
        if ($next === null) {
            $illegalAt = $i;
            break;
        }
        $position = $next;
        $key = $position->repetitionKey();
        $counts[$key] = ($counts[$key] ?? 0) + 1;
        $outcome = ChessRules::outcome($position, $counts[$key]);
    }

    return [
        'name' => $case['name'],
        'fen' => $case['fen'],
        'moves' => $case['moves'],
        'illegal_at' => $illegalAt,
        'final_fen' => $position->fen(),
        'in_check' => $position->inCheck(),
        'legal_moves' => $position->legalMoves(),
        'outcome' => $outcome,
    ];
}

it('replays every fixture case to the same result as chess.js', function () {
    $games = chessParityFixture()['games'];
    expect(count($games))->toBeGreaterThan(50);

    foreach ($games as $case) {
        expect(chessReplayCase($case))->toBe($case, $case['name']);
    }
});

it('counts the same perft nodes as chess.js on the standard positions', function () {
    foreach (chessParityFixture()['perft'] as $case) {
        expect(ChessPosition::fromFen($case['fen'])?->perft($case['depth']))->toBe($case['nodes'], $case['fen']);
    }
});

it('replays a whole game from the initial position and refuses moves after the end', function () {
    $mate = ChessRules::replay(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect($mate['outcome'])->toBe(['winner' => 'b', 'reason' => 'checkmate'])
        ->and(ChessRules::replay(['f2f3', 'e7e5', 'g2g4', 'd8h4', 'a2a3']))->toBeNull()
        ->and(ChessRules::replay(['e2e5']))->toBeNull()
        ->and(ChessRules::replay(['e2e4q']))->toBeNull()
        ->and(ChessRules::replay([])['outcome'])->toBeNull();
});

it('reads only well-formed FEN', function (string $fen) {
    expect(ChessPosition::fromFen($fen))->toBeNull();
})->with([
    'too few ranks' => ['8/8/8/8/8/8/4K2k w - - 0 1'],
    'a rank too long' => ['9/8/8/8/8/8/8/4K2k w - - 0 1'],
    'no black king' => ['8/8/8/8/8/8/8/4K3 w - - 0 1'],
    'two white kings' => ['8/8/8/8/8/8/8/K3K2k w - - 0 1'],
    'bad side' => ['8/8/8/8/8/8/8/4K2k x - - 0 1'],
    'bad castling' => ['8/8/8/8/8/8/8/4K2k w X - 0 1'],
    'bad en passant' => ['8/8/8/8/8/8/8/4K2k w - e5 0 1'],
    'a stray letter' => ['8/8/8/8/8/8/7x/4K2k w - - 0 1'],
]);

it('knows which side can still mate, for a flag fall', function (string $fen, bool $white, bool $black) {
    $position = ChessPosition::fromFen($fen);

    expect($position?->hasMatingMaterial('w'))->toBe($white)
        ->and($position?->hasMatingMaterial('b'))->toBe($black);
})->with([
    'bare kings' => ['4k3/8/8/8/8/8/8/4K3 w - - 0 1', false, false],
    'a lone knight' => ['4k3/8/8/8/8/8/8/1N2K3 w - - 0 1', false, false],
    'a lone bishop against a pawn' => ['4k3/4p3/8/8/8/8/8/2B1K3 w - - 0 1', false, true],
    'a rook' => ['4k3/8/8/8/8/8/8/R3K3 w - - 0 1', true, false],
    'two knights' => ['4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1', true, false],
]);
