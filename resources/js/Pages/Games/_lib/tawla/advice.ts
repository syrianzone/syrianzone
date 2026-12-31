import { oneOf, type Chance } from '../microbus/chance';
import { nameOf, playsOf, type Board, type Side, type Turn } from './board';
import type { Match } from './match';
import { considered, judged } from './players';

/** What each of the two watchers would play, in the order they sit. */
export type Advice = readonly [Turn, Turn];

/** One of them sees the best there is; the other is as sure of something from the worse half. Null when nothing can be played. */
export function adviceFor(board: Board, side: Side, dice: readonly number[], knower: Side, random: Chance = Math.random): Advice | null {
  const all = considered(board, side, dice);
  if (all.length === 0) return null;
  const [best] = all;
  const worse = all.length === 1 ? best : oneOf(all.slice(Math.ceil(all.length / 2)), random);
  return knower === 0 ? [best, worse] : [worse, best];
}

/** How far from the best a turn is, in glasses, and still a good one or already a bad one. */
const GOOD = 0.04;
const BAD = 0.22;
/** With fewer ways than these there was nothing to choose. */
const CHOICES = 4;

/** What a watcher who understands thinks of the turn just played, or null when there is nothing to say. */
export function verdictOn({ phase, before, dice, turn, board }: Match): 'praise' | 'scold' | null {
  const start = before[0];
  if (phase !== 'played' || !start || !dice) return null;
  const all = judged(start.board, turn, playsOf(dice));
  const mine = all.find((one) => nameOf(one.board) === nameOf(board));
  if (!mine || all.length < CHOICES) return null;
  const lost = all[0].worth - mine.worth;
  if (lost <= GOOD) return 'praise';
  return lost >= BAD ? 'scold' : null;
}
