import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';
import { raceCast, raceNews, raceResult } from './raceEnd';

const HOME = Array(4).fill(ludo.HOME);
const IN = Array(4).fill(barsis.KITCHEN);

describe('who sits at a race board', () => {
  it('seats Makdous across from the reader, also when they are only two', () => {
    expect(raceCast(ludo.createGame(4))).toEqual([0, 1, 2, 3]);
    expect(raceCast(ludo.createGame(2))).toEqual([0, 2]);
    expect(raceCast(barsis.createGame(2))).toEqual([0, 2]);
  });
});

describe('the end of a race', () => {
  it('counts the pieces each player brought home', () => {
    const state = { ...ludo.createGame(3), pieces: [HOME, [ludo.HOME, 3, -1, -1], [2, 5, -1, -1]], phase: 'over' as const, winner: 0 };
    const { title, result } = raceResult(state);
    expect(title).toBe('فزت!');
    expect(result.headline).toBe('سبقت الكل!');
    expect(result.sides.map(({ total, won }) => [total, won])).toEqual([['4/4', true], ['1/4', false], ['0/4', false]]);
  });

  it('names whoever won against the reader', () => {
    const state = { ...ludo.createGame(2), pieces: [[-1, -1, -1, 4], HOME], phase: 'over' as const, winner: 1 };
    expect(raceResult(state).title).toBe('الفوز لمكدوس');
    expect(raceResult(state).result.won).toBe(false);
  });

  it('tells the last move and who won', () => {
    const last = { ...ludo.createGame(2), pieces: [[-1, -1, -1, 4], [55, ludo.HOME, ludo.HOME, ludo.HOME]], turn: 1 };
    const thrown = ludo.roll(last, 1);
    const won = ludo.move(thrown, 4);
    expect(won.phase).toBe('over');
    expect(raceNews(thrown, won, ['أنت', 'مكدوس'])).toBe('قطعة مكدوس وصلت إلى النهاية، الفوز لمكدوس');
    expect(raceNews(last, thrown, ['أنت', 'مكدوس'])).toBe('رمية مكدوس: 1');
  });

  it('counts partners together', () => {
    const state = { ...barsis.createGame(4), pieces: [IN, [barsis.KITCHEN, 4, -1, -1], IN, [-1, -1, -1, -1]], phase: 'over' as const, winner: 0 };
    const { title, result } = raceResult(state);
    expect(title).toBe('فزتم بالمباراة!');
    expect(result.headline).toBe('غلبنا هادي ونور!');
    expect(result.sides.map(({ total }) => total)).toEqual(['8/8', '1/8']);
  });
});
