import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chooseMove, evaluate, perft } from './chessAi';
import { legalUci } from './chess';

/** A small deterministic generator, so the tests repeat. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('the computer opponent', () => {
  it('scores the initial position as even', () => {
    expect(evaluate(new Chess().fen())).toBe(0);
  });

  it('mates in one when it can', () => {
    expect(chooseMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'medium', lcg(1))).toBe('a1a8');
    expect(chooseMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'hard', lcg(2))).toBe('a1a8');
  });

  it('takes a hanging queen', () => {
    expect(chooseMove('4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1', 'medium', lcg(3))).toBe('e4d5');
  });

  it('answers null when there is no move', () => {
    expect(chooseMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'hard')).toBeNull();
  });

  it('generates the same moves as chess.js (the perft counts of the parity fixture)', () => {
    const fixture = JSON.parse(readFileSync(resolve(__dirname, '../../../../../tests/fixtures/chess-parity.json'), 'utf8')) as {
      perft: { fen: string; depth: number; nodes: number }[];
    };
    for (const { fen, depth, nodes } of fixture.perft) expect(perft(fen, depth), fen).toBe(nodes);
  }, 30_000);

  it('answers quickly at the hardest level', () => {
    const started = Date.now();
    chooseMove('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'hard', lcg(5));
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('only ever plays legal moves', () => {
    const random = lcg(7);
    const chess = new Chess();
    for (let i = 0; i < 40 && !chess.isGameOver(); i++) {
      const level = (['easy', 'medium', 'hard'] as const)[i % 3];
      const uci = chooseMove(chess.fen(), level, random);
      expect(uci && legalUci(chess)).toContain(uci);
      chess.move({ from: uci!.slice(0, 2), to: uci!.slice(2, 4), promotion: uci![4] });
    }
  }, 30_000);
});
