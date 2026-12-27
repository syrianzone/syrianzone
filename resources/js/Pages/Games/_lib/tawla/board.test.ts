import { describe, expect, it } from 'vitest';
import {
  BAR,
  CHECKERS,
  OFF,
  START,
  across,
  caughtBy,
  isLocked,
  landing,
  mayLeave,
  moved,
  movesFor,
  newBoard,
  other,
  pips,
  playsOf,
  turnsFor,
  walksFrom,
  without,
  wonBy,
  type Board,
  type Kind,
  type Side,
} from './board';
import { THROWS, callOf, throwDice } from './dice';

type Places = Record<number, number>;

/** A board with checkers only where they are named; the rest of each side is off. */
function boardOf(kind: Kind, mine: Places, theirs: Places, held: Board['held'] = [[], []]): Board {
  const side = (places: Places): number[] => {
    const at = Array<number>(BAR + 1).fill(0);
    for (const [point, count] of Object.entries(places)) at[Number(point)] = count;
    at[OFF] = CHECKERS - at.reduce((sum, count) => sum + count, 0);
    return at;
  };
  return { kind, at: [side(mine), side(theirs)], held };
}

const total = (board: Board, side: Side): number => board.at[side].reduce((sum, count) => sum + count, 0);
const froms = (board: Board, dice: number[], side: Side = 0): string[] => movesFor(board, side, dice).map(({ from, to, die }) => `${from}>${to}:${die}`);

/** Numbers that look random and are the same every time. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

describe('the start', () => {
  it('puts all of them on one point in «المحبوسة»', () => {
    const board = newBoard('mahbouseh');
    expect(board.at[0][START]).toBe(CHECKERS);
    expect(pips(board, 0)).toBe(360);
  });

  it('sets «الفرنجية» as everywhere', () => {
    const board = newBoard('franjieh');
    expect([24, 13, 8, 6].map((point) => board.at[1][point])).toEqual([2, 5, 3, 5]);
    expect(pips(board, 1)).toBe(167);
  });
});

describe('«المحبوسة»', () => {
  it('holds a checker that stands alone, and the holder has the point', () => {
    const board = boardOf('mahbouseh', { 10: 2 }, { [across(7)]: 1, 20: 3 });
    expect(caughtBy(board, 0, 7)).toBe('held');
    const after = moved(board, 0, { from: 10, to: 7 });
    expect(after.held).toEqual([[], [across(7)]]);
    expect(after.at[1][across(7)]).toBe(1);
    // It cannot leave, and nobody can come to free it, though one alone stands on it.
    expect(landing(after, 1, across(7), 3)).toBeNull();
    expect(landing(after, 1, 20, 20 - across(7))).toBeNull();
  });

  it('lets go when the last one on top leaves', () => {
    const board = boardOf('mahbouseh', { 7: 2 }, { [across(7)]: 1, 24: 2 }, [[], [across(7)]]);
    const one = moved(board, 0, { from: 7, to: 5 });
    expect(one.held[1]).toEqual([across(7)]);
    expect(moved(one, 0, { from: 7, to: 4 }).held[1]).toEqual([]);
  });

  it('never holds one that is held already a second time', () => {
    const board = boardOf('mahbouseh', { 7: 1, 9: 1 }, { [across(7)]: 1, 24: 2 }, [[], [across(7)]]);
    expect(caughtBy(board, 0, 7)).toBeNull();
    expect(moved(board, 0, { from: 9, to: 7 }).held[1]).toEqual([across(7)]);
  });

  it('closes a point with two of the rival on it', () => {
    const board = boardOf('mahbouseh', { 10: 1 }, { [across(7)]: 2 });
    expect(landing(board, 0, 10, 3)).toBeNull();
    expect(landing(board, 0, 10, 4)).toBe(6);
  });

  it('keeps everyone on the board while one of them is held at home', () => {
    const free = boardOf('mahbouseh', { 3: 2, 2: 1 }, { 20: 2 });
    expect(mayLeave(free, 0)).toBe(true);
    const caught: Board = { ...free, held: [[2], []] };
    expect(mayLeave(caught, 0)).toBe(false);
    expect(landing(caught, 0, 3, 3)).toBeNull();
  });

  it('is over, for two, when the last one at the start is held', () => {
    const board = boardOf('mahbouseh', { 4: 1, 10: 2 }, { [START]: 1, 9: 5 });
    const after = moved(board, 0, { from: 4, to: across(START) });
    expect(wonBy(after)).toEqual({ by: 0, points: 2, how: 'mother' });
    // Two of them there are safe.
    expect(landing(boardOf('mahbouseh', { 4: 1 }, { [START]: 2 }), 0, 4, 3)).toBeNull();
  });

  it('sees when nobody can move any more', () => {
    expect(isLocked(newBoard('mahbouseh'))).toBe(false);
    // Each has everyone but one on its last point, and the one is held.
    const board = boardOf('mahbouseh', { 1: 14, 23: 1 }, { 1: 14, 23: 1 }, [[23], [23]]);
    expect(isLocked(board)).toBe(true);
  });
});

describe('«الفرنجية»', () => {
  it('sends a checker that stands alone back, and it comes in before anything else moves', () => {
    const board = boardOf('franjieh', { 10: 1 }, { [across(7)]: 1, 8: 2, 6: 2 });
    expect(caughtBy(board, 0, 7)).toBe('hit');
    const after = moved(board, 0, { from: 10, to: 7 });
    expect(after.at[1][BAR]).toBe(1);
    expect(total(after, 1)).toBe(CHECKERS);
    expect(froms(after, [3, 2], 1)).toEqual(['25>22:3', '25>23:2']);
  });

  it('lets nobody move when the way in is closed', () => {
    const closed = Object.fromEntries([19, 20, 21, 22, 23, 24].map((point) => [across(point), 2]));
    const board = boardOf('franjieh', { [BAR]: 1, 6: 3 }, closed);
    expect(movesFor(board, 0, [4, 2])).toEqual([]);
    expect(turnsFor(board, 0, [4, 2])).toEqual([]);
  });

  it('knows the thirty-one opens of a first 3 and 1 are all different', () => {
    const boards = turnsFor(newBoard('franjieh'), 0, [3, 1]);
    expect(new Set(boards.map(({ board }) => board.at[0].join())).size).toBe(boards.length);
    // Making the five point is one of them.
    expect(boards.some(({ board }) => board.at[0][5] === 2 && board.at[0][8] === 2 && board.at[0][6] === 4)).toBe(true);
  });
});

describe('the dice', () => {
  it('plays the same number twice four times', () => {
    expect(playsOf([4, 4])).toEqual([4, 4, 4, 4]);
    expect(playsOf([4, 2])).toEqual([4, 2]);
    expect(without([4, 2, 4], 4)).toEqual([2, 4]);
  });

  it('asks for both to be played when there is a way to', () => {
    // From 10 the 1 leaves the 6 without a move, so the 1 is for the other checker.
    const board = boardOf('franjieh', { 10: 1, 5: 1 }, { [across(3)]: 2 });
    expect(froms(board, [6, 1])).toEqual(['10>4:6', '5>4:1']);
    expect(turnsFor(board, 0, [6, 1])).toHaveLength(1);
  });

  it('asks for the larger one when only one can be played', () => {
    // From 12: a 5 to 7, a 3 to 9, and neither can follow the other onto 4.
    const board = boardOf('franjieh', { 12: 1 }, { [across(4)]: 2 });
    expect(froms(board, [5, 3])).toEqual(['12>7:5']);
  });

  it('plays the smaller one when the larger has no move', () => {
    const board = boardOf('franjieh', { 12: 1 }, { [across(7)]: 2, [across(4)]: 2 });
    expect(froms(board, [5, 3])).toEqual(['12>9:3']);
  });

  it('takes the farthest one off with a die that is too large, and nobody else', () => {
    const board = boardOf('franjieh', { 4: 2, 2: 1 }, { 6: 2 });
    expect(landing(board, 0, 4, 6)).toBe(OFF);
    expect(landing(board, 0, 2, 6)).toBeNull();
    expect(landing(board, 0, 2, 2)).toBe(OFF);
    // Walking inside is allowed too.
    expect(landing(board, 0, 4, 1)).toBe(3);
  });

  it('keeps everyone on until all are home', () => {
    const board = boardOf('franjieh', { 7: 1, 3: 2 }, { 6: 2 });
    expect(landing(board, 0, 3, 3)).toBeNull();
  });

  it('ends with the last checker, though a die is left', () => {
    const board = boardOf('franjieh', { 2: 1 }, { 6: 2 });
    expect(froms(board, [6, 1])).toEqual(expect.arrayContaining(['2>0:6']));
    const after = moved(board, 0, { from: 2, to: OFF });
    expect(wonBy(after)).toEqual({ by: 0, points: 1, how: 'off' });
    expect(movesFor(after, 1, [6, 1])).toEqual([]);
  });

  it('counts two when the other side took nobody off', () => {
    const board = moved(boardOf('franjieh', { 2: 1 }, { 6: 15 }), 0, { from: 2, to: OFF });
    expect(wonBy(board)).toEqual({ by: 0, points: 2, how: 'mars' });
  });

  it('calls a throw by its name', () => {
    expect(callOf([5, 6])).toBe('شيش بيش');
    expect(callOf([1, 4])).toBe('جهار يك');
    expect(callOf([6, 6])).toBe('دوشيش');
    expect(new Set(THROWS.map(({ dice }) => callOf(dice))).size).toBe(21);
    expect(THROWS.reduce((sum, { often }) => sum + often, 0)).toBe(36);
  });
});

describe('a whole turn', () => {
  it('wins when that is the only way to play it, and stops nowhere else', () => {
    // A 6 brings the one on 9 down on the last one in the start; any other way leaves a die without a move.
    const theirs = { 1: 9, 2: 2, 19: 1, 21: 1, 22: 1, 24: 1 };
    const board = boardOf('mahbouseh', theirs, { 2: 10, 3: 2, 4: 1, 5: 1, 23: 1 }, [[21, 22], [23]]);
    const all = turnsFor(board, 1, [6, 3]);
    expect(new Set(all.map(({ moves: [first] }) => `${first.from}>${first.to}:${first.die}`))).toEqual(new Set(froms(board, [6, 3], 1)));
  });
});

describe('one checker walked by both dice', () => {
  it('ends on either die or on both', () => {
    const board = boardOf('franjieh', { 20: 1, 6: 2 }, { 6: 2 });
    expect(walksFrom(board, 0, [5, 2], 20).map(({ to }) => to).sort((a, b) => a - b)).toEqual([13, 15, 18]);
  });

  it('goes the way that catches somebody', () => {
    const board = boardOf('franjieh', { 20: 1, 6: 2 }, { [across(15)]: 1, 6: 2 });
    const both = walksFrom(board, 0, [2, 5], 20).find(({ to }) => to === 13);
    expect(both?.moves.map(({ to }) => to)).toEqual([15, 13]);
  });

  it('walks up to four times with the same number twice', () => {
    const board = boardOf('mahbouseh', { 24: 15 }, { 1: 1 });
    expect(walksFrom(board, 0, playsOf([3, 3]), 24).map(({ to }) => to)).toEqual([21, 18, 15, 12]);
  });
});

describe('whole games of chance', () => {
  it.each(['mahbouseh', 'franjieh'] as const)('%s offers one move at a time what whole turns begin with', (kind) => {
    const random = seeded(3);
    let board = newBoard(kind);
    let side: Side = 0;
    for (let turn = 0; turn < 150 && !wonBy(board); turn += 1) {
      const dice = playsOf(throwDice(random));
      const all = turnsFor(board, side, dice);
      const offered = new Set(froms(board, dice, side));
      for (const { moves: [first] } of all) expect(offered).toContain(`${first.from}>${first.to}:${first.die}`);
      expect(offered.size > 0).toBe(all.length > 0);
      if (all.length > 0) board = all[Math.floor(random() * all.length)].board;
      side = other(side);
    }
  });

  it.each(['mahbouseh', 'franjieh'] as const)('%s ends, and loses nobody on the way', (kind) => {
    const random = seeded(7);
    for (let game = 0; game < 40; game += 1) {
      let board = newBoard(kind);
      let side: Side = game % 2 === 0 ? 0 : 1;
      let turns = 0;
      while (!wonBy(board) && !isLocked(board) && turns < 3_000) {
        const all = turnsFor(board, side, playsOf(throwDice(random)));
        if (all.length > 0) board = all[Math.floor(random() * all.length)].board;
        for (const one of [0, 1] as const) {
          expect(total(board, one)).toBe(CHECKERS);
          // Whoever is held is alone, and somebody stands on it.
          for (const point of board.held[one]) {
            expect(board.at[one][point]).toBe(1);
            expect(board.at[other(one)][across(point)]).toBeGreaterThan(0);
          }
          for (let point = 1; point <= START; point += 1) {
            const both = board.at[one][point] > 0 && board.at[other(one)][across(point)] > 0;
            if (both) expect(board.held[one].includes(point) || board.held[other(one)].includes(across(point))).toBe(true);
          }
        }
        side = other(side);
        turns += 1;
      }
      expect(turns).toBeLessThan(3_000);
    }
  });
});
