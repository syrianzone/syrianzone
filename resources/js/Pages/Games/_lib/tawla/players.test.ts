import { describe, expect, it } from 'vitest';
import type { Chance } from '../microbus/chance';
import { BAR, OFF, START, newBoard, other, playsOf, turnsFor, wonBy, type Board, type Kind, type Side, type Turn } from './board';
import { throwDice } from './dice';
import { chosenTurn, considered, judged, seen, worth, type Level } from './players';

function seeded(seed: number): Chance {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

type Player = (board: Board, side: Side, dice: readonly number[]) => Turn | null;

const computer = (level: Level, random: Chance): Player => (board, side, dice) => chosenTurn(board, side, dice, level, random);
const anything = (random: Chance): Player => (board, side, dice) => {
  const all = turnsFor(board, side, dice);
  return all[Math.floor(random() * all.length)] ?? null;
};

/** Who wins one game; null when it locks. */
function game(kind: Kind, players: readonly [Player, Player], begins: Side, random: Chance): Side | null {
  let board = newBoard(kind);
  let side = begins;
  for (let stuck = 0; stuck < 20; side = other(side)) {
    const turn = players[side](board, side, playsOf(throwDice(random)));
    stuck = turn ? 0 : stuck + 1;
    if (!turn) continue;
    board = turn.board;
    const won = wonBy(board);
    if (won) return won.by;
  }
  return null;
}

/** How many of `games` the first of them wins, each beginning half of them. */
function winsOf(kind: Kind, players: readonly [Player, Player], games: number, random: Chance): number {
  return Array.from({ length: games }, (_, i) => game(kind, players, (i % 2) as Side, random)).filter((won) => won === 0).length;
}

/** A board on which every checker not named has left. */
function boardOf(kind: Kind, ours: Record<number, number>, theirs: Record<number, number>): Board {
  const side = (some: Record<number, number>): number[] => {
    const at = Array<number>(BAR + 1).fill(0);
    for (const [point, count] of Object.entries(some)) at[Number(point)] = count;
    at[OFF] = 15 - at.reduce((sum, count) => sum + count, 0);
    return at;
  };
  return { kind, at: [side(ours), side(theirs)], held: [[], []] };
}

describe('what a board is worth', () => {
  it('is the same to either side of the same position', () => {
    for (const kind of ['mahbouseh', 'franjieh'] as const) {
      const board = newBoard(kind);
      expect(seen(board, 0)).toEqual(seen(board, 1));
      expect(worth(board, 0)).toBeCloseTo(worth(board, 1));
    }
  });

  it('is what was won, once it is won', () => {
    const won = boardOf('franjieh', {}, { 3: 2 });
    expect([worth(won, 0), worth(won, 1)]).toEqual([1, -1]);
    const mars = boardOf('franjieh', {}, { 3: 15 });
    expect([worth(mars, 0), worth(mars, 1)]).toEqual([2, -2]);
  });
});

describe('what the computer plays', () => {
  it('takes the last ones off when it can', () => {
    const board = boardOf('franjieh', { 2: 1, 1: 1 }, { 5: 2 });
    for (const level of [1, 2] as const) expect(wonBy(chosenTurn(board, 0, [4, 3], level, seeded(3))!.board)).toMatchObject({ by: 0 });
  });

  it('holds the last one at the start, which ends the game', () => {
    // Our last one still at the start; theirs is three steps from it.
    const board = boardOf('mahbouseh', { [START]: 1, 10: 14 }, { 4: 1, 20: 14 });
    expect(wonBy(considered(board, 1, [3, 2])[0].board)).toMatchObject({ by: 1, points: 2 });
  });

  it('is nothing when nothing can be played', () => {
    const shut = boardOf('franjieh', { [BAR]: 1 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2 });
    for (const level of [0, 1, 2] as const) expect(chosenTurn(shut, 0, [6, 3], level)).toBeNull();
  });

  it('is judged with the best first', () => {
    const all = judged(newBoard('franjieh'), 0, [3, 1]);
    expect(all.map((turn) => turn.worth)).toEqual([...all].map((turn) => turn.worth).sort((a, b) => b - a));
    // The point on the five, as every player at the café plays it.
    expect(considered(newBoard('franjieh'), 0, [3, 1])[0].board.at[0][5]).toBe(2);
  });
});

// Dozens of whole games: slower than the default five seconds on a busy runner.
describe('the levels', { timeout: 30_000 }, () => {
  it.each(['mahbouseh', 'franjieh'] as const)('of %s are each stronger than the one before', (kind) => {
    const random = seeded(41);
    expect(winsOf(kind, [computer(0, random), anything(random)], 14, random)).toBeGreaterThanOrEqual(11);
    expect(winsOf(kind, [computer(1, random), computer(0, random)], 14, random)).toBeGreaterThanOrEqual(11);
  });
});
