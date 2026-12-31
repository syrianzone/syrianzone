// The computer players of «طاولة الزهر». A board is judged by what a player at the café would look at: who is ahead,
// who stands alone, who is held, how many points are closed. How much each of these counts was learned from the
// computer playing itself, tens of thousands of games of each kind.
import type { Chance } from '../microbus/chance';
import { BAR, CHECKERS, OFF, START, across, other, pips, playsOf, turnsFor, wonBy, type Board, type Side, type Turn } from './board';
import { THROWS } from './dice';
import { WEIGHTS } from './weights';

/** In the order the reader is offered them. */
export type Level = 0 | 1 | 2;

const HOME = 6;
const THIRD = 19;

const homeClosed = (at: readonly number[]): number => [1, 2, 3, 4, 5, 6].filter((point) => at[point] > 1).length;

/** The longest wall of closed points: a rival behind six of them stays there. */
function longestWall(at: readonly number[]): number {
  let best = 0;
  let run = 0;
  for (let point = 1; point <= START; point += 1) {
    run = at[point] > 1 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return Math.min(best, 6);
}

/** For every point of `side`, how many of the thirty-six throws bring a rival onto it. */
function reached(board: Board, side: Side): number[] {
  const foe = other(side);
  const mine = board.at[side];
  const theirs = board.at[foe];
  const count = Array<number>(BAR + 1).fill(0);
  const starts: number[] = [];
  for (let point = 1; point <= BAR; point += 1) {
    if (theirs[point] > 0 && !board.held[foe].includes(point) && (theirs[BAR] === 0 || point === BAR)) starts.push(point);
  }
  const free = (point: number): boolean => point > 0 && mine[across(point)] < 2 && !board.held[foe].includes(point);
  for (const { dice, often } of THROWS) {
    const here = new Set<number>();
    const [a, b] = dice;
    for (const from of starts) {
      if (a === b) {
        for (let to = from - a, step = 0; step < 4 && free(to); to -= a, step += 1) here.add(to);
        continue;
      }
      const first = free(from - a);
      const second = free(from - b);
      if (first) here.add(from - a);
      if (second) here.add(from - b);
      if ((first || second) && free(from - a - b)) here.add(from - a - b);
    }
    for (const to of here) count[across(to)] += often;
  }
  return count;
}

/** What may happen to those of `side` who stand alone: how likely it is, times how far it sets them back. The last one at the start is told apart. */
function danger(board: Board, side: Side): { alone: number; mother: number } {
  const mine = board.at[side];
  const throws = reached(board, side);
  let alone = 0;
  let mother = 0;
  for (let point = 1; point <= START; point += 1) {
    if (mine[point] !== 1 || board.held[side].includes(point) || board.at[other(side)][across(point)] > 0) continue;
    const chance = throws[point] / 36;
    if (board.kind === 'franjieh') alone += (chance * across(point)) / START;
    else if (point === START) mother = chance;
    else alone += (chance * point) / START;
  }
  return { alone, mother };
}

const sum = (list: readonly number[]): number => list.reduce((total, one) => total + one, 0);

/** What there is to see on one side of a board, each about as large as the others. */
function seenOn(board: Board, side: Side): number[] {
  const at = board.at[side];
  const foe = other(side);
  const closed = homeClosed(at);
  const wall = longestWall(at);
  const { alone, mother } = danger(board, side);
  const caught = board.at[foe][BAR] + board.held[foe].length;
  return [
    pips(board, side) / 100,
    at[OFF] / CHECKERS,
    at[BAR],
    closed / HOME,
    (wall / HOME) ** 2,
    alone,
    mother,
    sum(board.held[side]) / START,
    board.held[side].length,
    sum(at.slice(THIRD, BAR)) / CHECKERS,
    at.slice(THIRD, BAR).filter((count) => count > 1).length / HOME,
    sum(at.slice(1, BAR).map((count) => Math.max(count - 4, 0))) / CHECKERS,
    (caught * closed) / HOME,
    sum(at.slice(1, 4)) / CHECKERS,
  ];
}

/** Everything there is to see when `side` has played and the other is about to throw. */
export const seen = (board: Board, side: Side): number[] => [1, ...seenOn(board, side), ...seenOn(board, other(side))];

/** What a board is worth to `side` once it has played: from two when it wins «مارس» to minus two. */
export function worth(board: Board, side: Side, weights: readonly number[] = WEIGHTS[board.kind]): number {
  const won = wonBy(board);
  if (won) return won.by === side ? won.points : -won.points;
  return 2 * Math.tanh(seen(board, side).reduce((total, value, i) => total + value * weights[i], 0));
}

export interface Judged extends Turn {
  worth: number;
}

/** Every way to play these dice, the best first, judged by the board it leaves. */
export function judged(board: Board, side: Side, dice: readonly number[]): Judged[] {
  return turnsFor(board, side, dice)
    .map((turn) => ({ ...turn, worth: worth(turn.board, side) }))
    .sort((a, b) => b.worth - a.worth);
}

/** How many of the best are looked at again. */
const AGAIN = 4;

/** What a board is worth after the best answer to each of the thirty-six throws. */
function afterAnswers(board: Board, side: Side): number {
  if (wonBy(board)) return worth(board, side);
  const foe = other(side);
  return (
    THROWS.reduce((total, { dice, often }) => {
      const answers = turnsFor(board, foe, playsOf(dice)).map((turn) => worth(turn.board, foe));
      return total - often * (answers.length > 0 ? Math.max(...answers) : -worth(board, side));
    }, 0) / 36
  );
}

/** The same, the few best of them judged by what the other side can do about them. */
export function considered(board: Board, side: Side, dice: readonly number[]): Judged[] {
  const all = judged(board, side, dice);
  if (all.length < 2) return all;
  const best = all
    .slice(0, AGAIN)
    .map((turn) => ({ ...turn, worth: afterAnswers(turn.board, side) }))
    .sort((a, b) => b.worth - a.worth);
  return [...best, ...all.slice(AGAIN)];
}

/** How far a level is from seeing what a move is worth: the first plays by luck, the second misses the finer points. */
const BLUR: Record<Level, number> = { 0: 1.5, 1: 0.3, 2: 0 };

/** What the computer plays, or null when it can play nothing. */
export function chosenTurn(board: Board, side: Side, dice: readonly number[], level: Level, random: Chance = Math.random): Turn | null {
  if (level === 2) return considered(board, side, dice)[0] ?? null;
  const all = judged(board, side, dice).map((turn) => ({ turn, score: turn.worth + BLUR[level] * (random() + random() - 1) }));
  return all.reduce<(typeof all)[number] | null>((best, one) => (best && best.score >= one.score ? best : one), null)?.turn ?? null;
}
