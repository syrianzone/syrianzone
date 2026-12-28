import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';
import { crowdOffset, progressOf, raceView } from './raceView';

describe('a race board as its viewer sees it', () => {
  it('gives the viewer the bottom right corner, whichever seat they have', () => {
    for (const viewer of [0, 1, 2, 3]) {
      for (const game of ['ludo', 'barsis'] as const) {
        const view = raceView(game, 4, viewer);
        expect(view.corner(viewer)).toBe(0);
        expect(new Set([0, 1, 2, 3].map(view.corner)).size).toBe(4);
        const { x, y } = view.spot(viewer, 0, -1);
        expect(x).toBeGreaterThan(0.5);
        expect(y).toBeGreaterThan(0.5);
      }
    }
  });

  it('puts two players across from each other', () => {
    expect(raceView('ludo', 2, 0).corner(1)).toBe(2);
    expect(raceView('barsis', 2, 1).corner(0)).toBe(2);
  });

  it('names each corner after where its pieces wait', () => {
    for (const game of ['ludo', 'barsis'] as const) {
      const view = raceView(game, 4, 1);
      for (const seat of [0, 1, 2, 3]) {
        const { x, y } = view.spot(seat, 0, -1);
        const corner = view.corner(seat);
        expect(x > 0.5).toBe(corner < 2);
        expect(y > 0.5).toBe(corner === 0 || corner === 3);
      }
    }
  });
});

describe('progress', () => {
  it('goes from nothing to all the way', () => {
    const start = ludo.createGame(2);
    expect(progressOf(start, 0)).toBe(0);
    expect(progressOf({ ...start, pieces: [[56, 56, 56, 56], [0, -1, -1, -1]] }, 0)).toBe(1);
    expect(progressOf({ ...barsis.createGame(2), pieces: [[83, 83, -1, -1], [-1, -1, -1, -1]] }, 0)).toBe(0.5);
  });
});

describe('pieces sharing a place', () => {
  it('never stand on top of each other', () => {
    for (const count of [2, 3, 4, 7]) {
      const spots = Array.from({ length: count }, (_, i) => crowdOffset(i, count));
      expect(new Set(spots.map(({ x, y }) => `${x},${y}`)).size).toBe(count);
    }
    expect(crowdOffset(0, 1)).toEqual({ x: 0, y: 0 });
  });
});
