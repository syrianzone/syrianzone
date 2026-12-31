import { describe, expect, it } from 'vitest';
import { replay } from './chess';
import { capturedStands, slidesOf } from './chessSlides';

const last = (moves: string[]) => {
  const move = replay(moves).history.at(-1);
  if (!move) throw new Error('no move');
  return move;
};

describe('what slides on the chess board', () => {
  it('brings a piece from where it stood, seen from either side', () => {
    const move = last(['g1f3']);
    expect([...slidesOf(move, 'w')]).toEqual([['f3', { x: 1, y: 2 }]]);
    expect([...slidesOf(move, 'b')]).toEqual([['f3', { x: -1, y: -2 }]]);
  });

  it('moves the rook with the king', () => {
    const castled = last(['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'e1g1']);
    expect([...slidesOf(castled, 'w').keys()]).toEqual(['g1', 'f1']);
    expect(slidesOf(castled, 'w').get('f1')).toEqual({ x: 2, y: 0 });
  });

  it('leaves a taken piece standing, but not a pawn taken in passing', () => {
    expect(capturedStands(last(['e2e4', 'd7d5', 'e4d5']))).toBe(true);
    expect(capturedStands(last(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']))).toBe(false);
  });
});
