import { describe, expect, it } from 'vitest';
import type { Tile } from './engine2048';
import type { Level } from './levels';
import { readRun, shelf, stageOf, type Run } from './use2048';

/** A tray from its rows, 0 for an empty place. */
const triples = (rows: number[][]): Array<[number, number, number]> =>
  rows.flatMap((row, r) => row.map((value, c): [number, number, number] => [value, r, c])).filter(([value]) => value > 0);

const STUCK = triples([
  [2, 4, 2, 4],
  [4, 2, 4, 2],
  [2, 4, 2, 4],
  [4, 2, 4, 2],
]);

const run = (tiles: Array<[number, number, number]>, past = false, level: Level = 'medium'): Run => ({
  level,
  tiles: tiles.map(([value, row, col], id): Tile => ({ id, value, row, col, fresh: false, merged: false, moved: false, merges: 0 })),
  score: 0,
  past,
});

describe('stageOf', () => {
  it('tells 2048 once, and lets the game go on past it', () => {
    const tiles = triples([[2048, 2]]);
    expect(stageOf(run(tiles))).toBe('made');
    expect(stageOf(run(tiles, true))).toBe('playing');
  });

  it('is stuck when the tray is full and no two neighbours match', () => {
    expect(stageOf(run(STUCK))).toBe('stuck');
    expect(stageOf(run(STUCK.slice(1)))).toBe('playing');
  });

  it('tells 2048 first when the last place is filled by it', () => {
    expect(stageOf(run([[2048, 0, 0], ...STUCK.slice(1)]))).toBe('made');
  });
});

describe('the levels', () => {
  it('call a tray full by the places it has', () => {
    expect(stageOf(run(STUCK, false, 'easy'))).toBe('playing');
    // The place in the corner is the stone's.
    expect(stageOf(run(STUCK.slice(1), false, 'hard'))).toBe('stuck');
  });

  it('keep their games apart, and take one from before there were levels for the middle one', () => {
    const wide = { v: 1, level: 'easy', tiles: [[2, 4, 4]], score: 8 };
    expect(readRun(wide, 'easy')).toMatchObject({ level: 'easy', score: 8 });
    expect(readRun(wide)).toBeNull();
    expect(readRun({ v: 1, tiles: [[2, 0, 1]], score: 0 }, 'hard')).toBeNull();
    expect(readRun({ v: 1, tiles: [[2, 0, 1]], score: 0 })).toMatchObject({ level: 'medium' });
    // Nothing can lie on the stone.
    expect(readRun({ v: 1, level: 'hard', tiles: [[2, 0, 0]], score: 0 }, 'hard')).toBeNull();
  });
});

describe('shelf', () => {
  it('holds the way to 2048, then always one more bar to make', () => {
    expect(shelf(0)).toEqual([128, 256, 512, 1024, 2048]);
    expect(shelf(1024)).toEqual([128, 256, 512, 1024, 2048]);
    expect(shelf(2048)).toEqual([256, 512, 1024, 2048, 4096]);
    expect(shelf(8192)).toEqual([1024, 2048, 4096, 8192, 16384]);
  });
});

describe('readRun', () => {
  const saved = { v: 1, tiles: [[2, 0, 0], [4, 1, 3]], score: 120, keepPlaying: true };

  it('goes on with a saved game', () => {
    expect(readRun(saved)).toMatchObject({ score: 120, past: true, tiles: [{ value: 2, row: 0, col: 0 }, { value: 4, row: 1, col: 3 }] });
  });

  it('gives every bar an id of its own', () => {
    const [a, b] = readRun(saved)?.tiles ?? [];
    expect(a.id).not.toBe(b.id);
  });

  it.each([
    ['nothing saved', null],
    ['another version', { ...saved, v: 2 }],
    ['a score that is no number', { ...saved, score: '120' }],
    ['a score below nothing', { ...saved, score: -4 }],
    ['a bar that cannot be', { ...saved, tiles: [[3, 0, 0]] }],
    ['two bars in one place', { ...saved, tiles: [[2, 0, 0], [2, 0, 0]] }],
    ['a tray with no move left', { ...saved, tiles: STUCK }],
  ])('begins anew from %s', (_name, value) => {
    expect(readRun(value)).toBeNull();
  });
});
