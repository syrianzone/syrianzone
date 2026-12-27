import { oneOf, type Chance } from '../microbus/chance';
import { verdictOn } from './advice';
import { BAR, OFF, START, pips, type Board, type Side } from './board';
import type { Throw } from './dice';
import { TARGET, type Match } from './match';
import type { Words } from './talk';

export interface Remark {
  words: Words;
  /** How likely it is to be said, 0 to 1. What is certain is said over anything else. */
  chance: number;
}

const across = (moment: Extract<Words, { who: 'rival' }>['moment'], chance: number): Remark => ({ words: { who: 'rival', moment }, chance });
const from = (who: Side, moment: Exclude<Words, { who: 'rival' }>['moment'], chance: number): Remark => ({ words: { who, moment }, chance });

const isGreat = ([a, b]: Throw): boolean => (a === b ? a > 2 : a + b === 11);
const isPoor = ([a, b]: Throw): boolean => a !== b && a + b < 5;

function onThrow({ dice, turn, phase }: Match, who: Side): Remark[] {
  if (!dice) return [];
  if (phase === 'stuck') return [across(turn === 1 ? 'stuck' : 'readerStuck', 0.85)];
  const how = isGreat(dice) ? 'greatThrow' : isPoor(dice) ? 'poorThrow' : null;
  if (!how) return [];
  return [turn === 1 ? across(how, 0.5) : from(who, how, 0.45)];
}

/** How many of a side are held, or wait to come in. */
const caughtOf = (board: Board, side: Side): number => board.held[side].length + board.at[side][BAR];

function onMove(before: Match, after: Match, who: Side): Remark[] {
  const { turn, kind, board } = after;
  const hold = kind === 'mahbouseh';
  const found: Remark[] = [];
  if (after.caught[turn] > before.caught[turn]) {
    if (turn === 1) found.push(across(hold ? 'holds' : 'hits', 0.75), from(who, 'readerCaught', 0.6));
    else found.push(across(hold ? 'held' : 'hit', 0.6), from(who, 'rivalCaught', 0.7));
  }
  if (turn === 0 && caughtOf(board, 1) < caughtOf(before.board, 1)) found.push(across('freed', 0.6));
  if (turn === 1 && before.board.at[1][OFF] === 0 && board.at[1][OFF] > 0) found.push(across('leaving', 0.8));
  return found;
}

/** The last one still at the start, alone, while the rival can come down on it. */
const motherAlone = ({ kind, at, held }: Board): boolean => kind === 'mahbouseh' && at[0][START] === 1 && held[0].length === 0 && at[1][OFF] === 0;

function onTurnEnd(after: Match, knower: Side, random: Chance): Remark[] {
  if (after.turn === 0) {
    if (motherAlone(after.board)) return [from(knower, 'mother', 0.7)];
    const verdict = verdictOn(after);
    if (!verdict) return [];
    // The one who knows says what it was worth; the other is as sure of the opposite.
    const who = oneOf([0, 1] as const, random);
    const said = who === knower ? verdict : verdict === 'praise' ? 'scold' : 'praise';
    return [from(who, said, 0.55)];
  }
  const lead = pips(after.board, 0) - pips(after.board, 1);
  if (lead > 45) return [across('ahead', 0.18)];
  if (lead < -45) return [across('behind', 0.18)];
  return [from(oneOf([0, 1] as const, random), 'gossip', 0.16)];
}

function onEnd({ won, score }: Match): Remark[] {
  if (!won) return [];
  const last = Math.max(...score) >= TARGET;
  if (won.by === 1) return [across(last ? 'wonMatch' : won.points === 2 ? 'wonTwo' : 'wonGame', 1)];
  return [across(last ? 'lostMatch' : won.points === 2 ? 'lostTwo' : 'lostGame', 1)];
}

/** What there is to say about what just happened, the most telling first. */
export function remarksOn(before: Match, after: Match, knower: Side, random: Chance = Math.random): Remark[] {
  if (after.phase === 'over') return onEnd(after);
  if (after.dice && after.dice !== before.dice) return onThrow(after, oneOf([0, 1] as const, random));
  if (after.before.length > before.before.length) {
    const moved = onMove(before, after, oneOf([0, 1] as const, random));
    return after.phase === 'played' ? [...moved, ...onTurnEnd(after, knower, random)] : moved;
  }
  if (after.before.length < before.before.length && after.turn === before.turn) return [across('takenBack', 0.5)];
  return [];
}

/** The first of them that wins its draw. */
export const pickRemark = (remarks: readonly Remark[], random: Chance = Math.random): Remark | null => remarks.find(({ chance }) => random() < chance) ?? null;
