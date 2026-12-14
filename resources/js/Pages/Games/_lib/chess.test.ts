import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { describeMove, isPromotion, kingSquare, movePairs, outcomeText, playUci, replay } from './chess';

describe('chess rules helpers', () => {
  it('plays exact UCI moves and refuses a guessed or stray promotion', () => {
    const chess = new Chess();
    expect(playUci(chess, 'e2e4q')).toBeNull();
    expect(playUci(chess, 'e2e5')).toBeNull();
    expect(playUci(chess, 'e2e4')?.san).toBe('e4');

    const promote = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(playUci(promote, 'a7a8')).toBeNull();
    expect(isPromotion(promote, 'a7', 'a8')).toBe(true);
    expect(playUci(promote, 'a7a8n')?.san).toBe('a8=N');
  });

  it('replays to the first illegal move and reports the ending', () => {
    const mate = replay(['f2f3', 'e7e5', 'g2g4', 'd8h4', 'a2a3']);
    expect(mate.illegalAt).toBe(4);
    expect(mate.outcome).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(outcomeText(mate.outcome!)).toContain('الأسود');
    expect(kingSquare(mate.chess, 'w')).toBe('e1');
  });

  it('numbers the moves in pairs', () => {
    const { history } = replay(['e2e4', 'e7e5', 'g1f3']);
    expect(movePairs(history)).toEqual([
      { number: 1, white: 'e4', black: 'e5' },
      { number: 2, white: 'Nf3', black: null },
    ]);
  });

  it('describes moves in Arabic for the live region', () => {
    const { history } = replay(['e2e4', 'd7d5', 'e4d5']);
    expect(describeMove(history[2])).toBe('الأبيض: البيدق من e4 إلى d5، يأكل البيدق.');
    const castle = replay(['e1g1'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').history[0];
    expect(describeMove(castle)).toBe('الأبيض: تبييت قصير.');
    const check = replay(['a1a8'], '4k3/8/8/8/8/8/8/R3K3 w - - 0 1').history[0];
    expect(describeMove(check)).toContain('كش');
  });
});
