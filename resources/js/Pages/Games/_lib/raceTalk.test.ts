import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';
import { raceEndTalk, raceTalk, readerWon } from './raceTalk';

const told = (talks: ReturnType<typeof raceTalk>): string[] => talks.map(({ seat, moment }) => `${seat} ${moment}`);

describe('what the computer players say over a race board', () => {
  it('lets whoever takes a piece speak, then whoever lost it, and never the reader', () => {
    const table = (turn: number, pieces: number[][]): ludo.LudoState => ({ ...ludo.createGame(4), turn, pieces });
    const none = [-1, -1, -1, -1];
    // Seat 1 on 3 (square 16) goes to 18, where seat 2 stands on its 44.
    const theirs = ludo.move(ludo.roll(table(1, [none, [3, -1, -1, -1], [44, -1, -1, -1], none]), 2), 4);
    expect(theirs.last?.captured).toEqual([8]);
    expect(told(raceTalk(theirs))).toEqual(['1 ate', '2 eaten']);
    // The reader takes seat 1's piece, then loses one of their own.
    const mine = ludo.move(ludo.roll(table(0, [[3, -1, -1, -1], [44, -1, -1, -1], none, none]), 2), 0);
    expect(told(raceTalk(mine))).toEqual(['1 eaten']);
    const lost = ludo.move(ludo.roll(table(1, [[16, -1, -1, -1], [1, -1, -1, -1], none, none]), 2), 4);
    expect(told(raceTalk(lost))).toEqual(['1 ate']);
  });

  it('lets a partner greet the reader and be pleased for them', () => {
    expect(told(raceTalk(barsis.createGame(4)))).toEqual(['2 hello']);
    expect(raceTalk(barsis.createGame(2))).toEqual([]);
  });

  it('says something about a throw that earns another, unless the reader threw it', () => {
    expect(raceTalk(barsis.roll(barsis.createGame(2), [5, 2]))).toEqual([]);
    expect(told(raceTalk(barsis.roll({ ...barsis.createGame(2), turn: 1 }, [5, 2])))).toEqual(['1 bigThrow']);
    expect(raceTalk(barsis.roll({ ...barsis.createGame(2), turn: 1 }, [2]))).toEqual([]);
  });

  it('names the place a piece reaches: the kitchen in برسيس, home in لودو', () => {
    const last = { seat: 1, piece: 4, captured: [] };
    expect(told(raceTalk({ ...barsis.createGame(2), last: { ...last, from: barsis.KITCHEN - 1, to: barsis.KITCHEN } }))).toEqual(['1 kitchen']);
    expect(told(raceTalk({ ...ludo.createGame(2), last: { ...last, roll: 1, from: ludo.HOME - 1, to: ludo.HOME } }))).toEqual(['1 pieceHome']);
  });

  it('knows whose match it was', () => {
    const over = (players: number, winner: number): barsis.BarsisState => ({ ...barsis.createGame(players), phase: 'over', winner });
    expect(readerWon(over(4, 0))).toBe(true);
    expect(told(raceEndTalk(over(4, 0)))).toEqual(['2 wonTogether']);
    expect(told(raceEndTalk(over(2, 1)))).toEqual(['1 wonMatch']);
    expect(told(raceEndTalk(over(2, 0)))).toEqual(['1 lostMatch']);
    expect(told(raceEndTalk({ ...ludo.createGame(3), phase: 'over', winner: 2 }))).toEqual(['2 wonMatch']);
  });
});
