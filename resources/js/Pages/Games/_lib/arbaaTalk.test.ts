import { describe, expect, it } from 'vitest';
import { newGame, play, undo, type ArbaaState } from './arbaa';
import { arbaaTalk } from './arbaaTalk';

const after = (cols: number[]): ArbaaState => cols.reduce((state, col) => play(state, col) ?? state, newGame());
const moments = (cols: number[], human: 1 | 2 = 1): string[] => arbaaTalk(after(cols.slice(0, -1)), after(cols), human).map(({ moment }) => moment);

describe('arbaaTalk', () => {
  it('greets the reader in a new game', () => {
    expect(arbaaTalk(null, newGame(), 1).map(({ moment }) => moment)).toEqual(['rival']);
  });

  it('is quiet about an ordinary disc', () => {
    expect(moments([3])).toEqual([]);
    expect(moments([3, 3])).toEqual([]);
  });

  it('notices who has stopped a row of four', () => {
    // Three of the first player's in column 0, then the second player on top.
    expect(moments([0, 1, 0, 1, 0, 0], 1)).toEqual(['blocked']);
    expect(moments([0, 1, 0, 1, 0, 0], 2)).toEqual(['robbed']);
  });

  it('has the last word, whoever won', () => {
    const four = [0, 1, 0, 1, 0, 1, 0];
    expect(moments(four, 1)).toEqual(['lostMatch']);
    expect(moments(four, 2)).toEqual(['wonMatch']);
  });

  it('says nothing about a move taken back', () => {
    const state = after([0, 1, 0, 1, 0, 0]);
    expect(arbaaTalk(state, undo(state), 1)).toEqual([]);
  });
});
