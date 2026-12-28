import { describe, expect, it } from 'vitest';
import { replay, type Colour } from './chess';
import { chessTalk } from './chessTalk';

function moments(moves: string[], human: Colour = 'w'): string[] {
  const { history, outcome } = replay(moves);
  return chessTalk(history.at(-1), outcome, human).map(({ moment }) => moment);
}

describe('chessTalk', () => {
  it('greets the reader in a new game', () => {
    expect(moments([])).toEqual(['rival']);
  });

  it('is quiet about an ordinary move and a taken pawn', () => {
    expect(moments(['e2e4'])).toEqual([]);
    expect(moments(['e2e4', 'd7d5', 'e4d5'])).toEqual([]);
  });

  it('notices whose piece was taken', () => {
    const queenTaken = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'a7a6', 'c3d5'];
    expect(moments(queenTaken, 'w')).toEqual(['eaten']);
    expect(moments(queenTaken, 'b')).toEqual(['ate']);
  });

  it('notices a check from either side', () => {
    const check = ['e2e4', 'f7f6', 'd1h5'];
    expect(moments(check, 'w')).toEqual(['checked']);
    expect(moments(check, 'b')).toEqual(['check']);
  });

  it('has the last word, whoever won', () => {
    const mate = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    expect(moments(mate, 'w')).toEqual(['wonMatch']);
    expect(moments(mate, 'b')).toEqual(['lostMatch']);
  });
});
