import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, legalUci, outcomeOf, replay, type Outcome } from './chess';

/**
 * The online game is refereed by the server (app/Support/Chess/), the board
 * and the local modes by chess.js through ./chess.ts. Both read this fixture
 * and must agree on every case: tests/Feature/Chess/ChessRulesParityTest.php
 * is the PHP side of this test.
 *
 * Regenerate the fixture (only when the cases change on purpose) with
 *   UPDATE_CHESS_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/chess.parity.test.ts
 */
const FIXTURE = resolve(__dirname, '../../../../../tests/fixtures/chess-parity.json');

interface GameCase {
  name: string;
  fen: string;
  moves: string[];
  /** The index of the first move that could not be played, or null. */
  illegal_at: number | null;
  /** The position after the moves that were played. */
  final_fen: string;
  in_check: boolean;
  legal_moves: string[];
  outcome: Outcome | null;
}

interface PerftCase {
  fen: string;
  depth: number;
  nodes: number;
}

interface Fixture {
  perft: PerftCase[];
  games: GameCase[];
}

function gameCase(name: string, moves: string[], fen: string = INITIAL_FEN): GameCase {
  const result = replay(moves, fen);
  return {
    name,
    fen,
    moves,
    illegal_at: result.illegalAt,
    final_fen: result.chess.fen(),
    in_check: result.chess.inCheck(),
    legal_moves: legalUci(result.chess),
    outcome: result.outcome,
  };
}

const words = (s: string) => s.split(' ').filter(Boolean);

/** A small deterministic generator, so the fixture is the same on every run. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PERFT: [string, number][] = [
  [INITIAL_FEN, 3],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3],
];

function buildFixture(): Fixture {
  const games: GameCase[] = [
    gameCase('start', []),
    gameCase("fool's mate", words('f2f3 e7e5 g2g4 d8h4')),
    gameCase("scholar's mate", words('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7')),
    gameCase('move after mate', words('f2f3 e7e5 g2g4 d8h4 a2a3')),
    gameCase(
      'ten-move stalemate',
      words('e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'),
    ),
    gameCase('threefold by knights', words('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8')),
    gameCase('twice is not threefold', words('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1')),
    gameCase('en passant', words('e2e4 a7a6 e4e5 d7d5 e5d6')),
    gameCase('en passant only at once', words('e2e4 a7a6 e4e5 d7d5 a2a3 h7h6 e5d6')),
    gameCase('double push with no capturer', words('e2e4 e7e5')),
    gameCase('en passant pinned', words('e2e4'), '8/8/8/4k3/3p4/8/1B2P3/4K3 w - - 0 1'),
    gameCase('en passant pinned on the rank', words('e2e4'), '8/8/8/8/k2p3R/8/4P3/4K3 w - - 0 1'),
    gameCase('en passant out of check', words('c7c5 d5c6'), '4k3/2p5/8/3P4/3K4/8/8/8 b - - 0 1'),
    gameCase('castle both ways', words('e1g1 e8c8'), 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'),
    gameCase('castle long white', words('e1c1'), 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'),
    gameCase('castle through check', words('e1g1'), '4k3/8/8/8/8/5r2/8/R3K2R w KQ - 0 1'),
    gameCase('castle out of check', words('e1g1'), '4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1'),
    gameCase('castle long, b1 attacked', words('e1c1'), '1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'),
    gameCase('castle long, d1 attacked', words('e1c1'), '3rk3/8/8/8/8/8/8/R3K2R w KQ - 0 1'),
    gameCase('castle after the king moved', words('e1f1 e8d8 f1e1 d8e8 e1g1'), 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'),
    gameCase('castle after the rook moved', words('h1h2 e8d8 h2h1 d8e8 e1g1'), 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'),
    gameCase('castle after the rook was taken', words('a1a8 e8e7'), 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'),
    gameCase('castling with a blocked square', words('e1c1'), 'r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1'),
    gameCase('promote to a queen', words('a7a8q'), '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'),
    gameCase('promote to a knight with check', words('f7f8n'), '8/5P1k/8/8/8/8/8/K7 w - - 0 1'),
    gameCase('promotion needs its piece', words('a7a8'), '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'),
    gameCase('promote by capture', words('b7a8r'), 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1'),
    gameCase('promotion that stalemates', words('g7g8q'), '8/6P1/8/8/8/8/2K5/k7 w - - 0 1'),
    gameCase('underpromotion avoids stalemate', words('g7g8r'), '8/6P1/8/8/8/8/2K5/k7 w - - 0 1'),
    gameCase('capture to bare kings', words('e1e2'), '8/8/8/8/8/8/4q3/k3K3 w - - 0 1'),
    gameCase('king and bishop', [], '8/8/8/8/8/8/8/k1B1K3 w - - 0 1'),
    gameCase('king and knight', [], '8/8/8/8/8/8/8/k1N1K3 w - - 0 1'),
    gameCase('bishops on one colour', [], '8/8/8/8/8/8/1b6/k1B1K3 w - - 0 1'),
    gameCase('bishops on both colours', [], '8/8/8/8/8/8/b7/k1B1K3 w - - 0 1'),
    gameCase('two knights are enough', [], '8/8/8/8/8/8/8/kNN1K3 w - - 0 1'),
    gameCase('fifty moves', words('a1a2'), 'k7/8/8/8/8/8/8/R3K3 w - - 99 80'),
    gameCase('fifty moves reset by a capture', words('a1a8'), 'r6k/8/8/8/8/8/8/R3K3 w - - 99 80'),
    gameCase('mate on the hundredth half-move', words('a1a8'), '7k/6pp/8/8/8/8/8/R3K3 w - - 99 80'),
    gameCase('into check is illegal', words('e1e2'), '4k3/8/8/8/8/8/3r4/4K3 w - - 0 1'),
    gameCase('pinned piece cannot move', words('e2d3'), '4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1'),
    gameCase('wrong side to move', words('e7e5')),
    gameCase('not a move', words('e2e9')),
    gameCase('empty square', words('e3e4')),
  ];

  const random = lcg(20261214);
  for (let n = 0; n < 20; n++) {
    const chess = new Chess();
    const moves: string[] = [];
    const stopAt = n < 8 ? 300 : Math.floor(random() * 80);
    while (moves.length < stopAt) {
      const options = legalUci(chess);
      if (outcomeOf(chess)) break;
      const uci = options[Math.floor(random() * options.length)];
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      moves.push(uci);
    }
    games.push(gameCase(`random ${n + 1}`, moves));
  }

  const perft = PERFT.map(([fen, depth]) => ({ fen, depth, nodes: new Chess(fen).perft(depth) }));
  return { perft, games };
}

function readFixture(): Fixture {
  return JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
}

describe('chess rules parity fixture', () => {
  it('matches chess.js on every case', () => {
    if (process.env.UPDATE_CHESS_PARITY) {
      writeFileSync(FIXTURE, `${JSON.stringify(buildFixture(), null, 1)}\n`);
    }
    const fixture = readFixture();
    expect(fixture.games.length).toBeGreaterThan(50);
    for (const entry of fixture.games) {
      expect(gameCase(entry.name, entry.moves, entry.fen), entry.name).toEqual(entry);
    }
  }, 60_000);

  it('matches the perft counts of chess.js', () => {
    for (const { fen, depth, nodes } of readFixture().perft) {
      expect(new Chess(fen).perft(depth), fen).toBe(nodes);
    }
  }, 30_000);

  it('covers every ending, illegal moves and unfinished games', () => {
    const { games } = readFixture();
    const reasons = new Set(games.map((g) => g.outcome?.reason).filter(Boolean));
    expect([...reasons].sort()).toEqual(['checkmate', 'fifty', 'insufficient', 'stalemate', 'threefold']);
    expect(games.some((g) => g.outcome?.winner === 'w')).toBe(true);
    expect(games.some((g) => g.outcome?.winner === 'b')).toBe(true);
    expect(games.some((g) => g.illegal_at !== null)).toBe(true);
    expect(games.some((g) => g.illegal_at === null && g.outcome === null && g.moves.length > 0)).toBe(true);
  });

  it('names the endings of the hand-written cases', () => {
    const byName = new Map(readFixture().games.map((g) => [g.name, g]));
    const reason = (name: string) => byName.get(name)?.outcome?.reason ?? null;
    const illegal = (name: string) => byName.get(name)?.illegal_at ?? null;
    expect(reason("fool's mate")).toBe('checkmate');
    expect(byName.get("fool's mate")?.outcome?.winner).toBe('b');
    expect(reason('ten-move stalemate')).toBe('stalemate');
    expect(reason('threefold by knights')).toBe('threefold');
    expect(reason('twice is not threefold')).toBeNull();
    expect(illegal('en passant')).toBeNull();
    expect(illegal('en passant only at once')).toBe(6);
    expect(illegal('en passant pinned')).toBeNull();
    expect(byName.get('en passant pinned')?.legal_moves).not.toContain('d4e3');
    expect(illegal('castle both ways')).toBeNull();
    expect(illegal('castle through check')).toBe(0);
    expect(illegal('castle out of check')).toBe(0);
    expect(illegal('castle long, b1 attacked')).toBeNull();
    expect(illegal('castle long, d1 attacked')).toBe(0);
    expect(illegal('castle after the king moved')).toBe(4);
    expect(illegal('castle after the rook moved')).toBe(4);
    expect(illegal('promotion needs its piece')).toBe(0);
    expect(reason('promotion that stalemates')).toBe('stalemate');
    expect(reason('underpromotion avoids stalemate')).toBeNull();
    expect(reason('capture to bare kings')).toBe('insufficient');
    expect(reason('bishops on one colour')).toBe('insufficient');
    expect(reason('bishops on both colours')).toBeNull();
    expect(reason('two knights are enough')).toBeNull();
    expect(reason('fifty moves')).toBe('fifty');
    expect(reason('fifty moves reset by a capture')).toBeNull();
    expect(reason('mate on the hundredth half-move')).toBe('checkmate');
    expect(illegal('into check is illegal')).toBe(0);
    expect(illegal('pinned piece cannot move')).toBe(0);
    expect(illegal('wrong side to move')).toBe(0);
    expect(illegal('move after mate')).toBe(4);
  });
});
