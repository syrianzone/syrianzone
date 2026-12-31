// What the table remembers on this device: the game, the rival and the level chosen last, and a match left in the middle.
import { readSave, writeSave } from '../scores';
import { RIVALS, type DuelMode } from '../duelMatch';
import { BAR, CHECKERS, START, across, other, wonBy, type Board, type Kind, type Side } from './board';
import { newMatch, nextGame, isFinished, type Match } from './match';
import { piecesOf } from './pieces';
import type { Level } from './players';

/** Of the two who watch, the one who understands the game, and how often each was listened to. */
export interface Watchers {
  knower: Side;
  heeded: readonly [number, number];
}

export interface Kept {
  kind: Kind;
  mode: DuelMode;
  /** In `RIVALS`. */
  rival: number;
  level: Level;
  /** The way to play has been shown. */
  taught: boolean;
  /** The match that waits to go on, as it was when somebody was about to throw. */
  waiting: (Pick<Match, 'kind' | 'score' | 'phase' | 'turn' | 'board' | 'games' | 'caught'> & Watchers) | null;
}

export const NEW_HERE: Kept = { kind: 'mahbouseh', mode: 'computer', rival: 0, level: 0, taught: false, waiting: null };

type Loose = Record<string, unknown>;
const loose = (value: unknown): Loose => (typeof value === 'object' && value !== null ? (value as Loose) : {});
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isPair = (value: unknown): value is [number, number] => Array.isArray(value) && value.length === 2 && value.every(isCount);
const isSide = (value: unknown): value is Side => value === 0 || value === 1;
const isKind = (value: unknown): value is Kind => value === 'mahbouseh' || value === 'franjieh';

/** Fifteen on each side, and everyone who is held alone under somebody. */
function boardFrom(kind: Kind, value: unknown): Board | null {
  const { at, held } = loose(value);
  const sides = [0, 1] as const;
  if (!Array.isArray(at) || !Array.isArray(held)) return null;
  const counted = sides.every((side) => {
    const counts: unknown = at[side];
    return Array.isArray(counts) && counts.length === BAR + 1 && counts.every(isCount) && counts.reduce((sum, count) => sum + count, 0) === CHECKERS;
  });
  if (!counted || !sides.every((side) => Array.isArray(held[side]) && held[side].every(isCount))) return null;
  const board: Board = { kind, at: [at[0], at[1]], held: [held[0], held[1]] };
  const shared = (side: Side, point: number): boolean => board.at[side][point] > 0 && board.at[other(side)][across(point)] > 0;
  const kept = sides.every((side) => board.held[side].every((point) => kind === 'mahbouseh' && point >= 1 && point < START + 1 && board.at[side][point] === 1 && shared(side, point)));
  const apart = Array.from({ length: START }, (_, i) => i + 1).every((point) => !shared(0, point) || board.held[0].includes(point) !== board.held[1].includes(across(point)));
  return kept && apart && !wonBy(board) ? board : null;
}

function waitingFrom(value: unknown): Kept['waiting'] {
  const { kind, score, phase, turn, board, games, caught, knower, heeded } = loose(value);
  if (!isKind(kind) || !isPair(score) || isFinished({ score }) || !isSide(turn) || !isSide(knower)) return null;
  if ((phase !== 'start' && phase !== 'throw') || !isCount(games) || !isPair(caught) || !isPair(heeded)) return null;
  const sound = boardFrom(kind, board);
  return sound && { kind, score, phase, turn, board: sound, games, caught, knower, heeded };
}

/** What was kept, whatever has happened to it since: a value the game does not know is a new one. */
export function readKept(): Kept {
  const { kind, mode, rival, level, taught, waiting } = loose(readSave('tawla'));
  return {
    kind: isKind(kind) ? kind : NEW_HERE.kind,
    mode: mode === 'friend' ? mode : NEW_HERE.mode,
    rival: isCount(rival) && rival < RIVALS.length ? rival : NEW_HERE.rival,
    level: level === 1 || level === 2 ? level : NEW_HERE.level,
    taught: taught === true,
    waiting: waitingFrom(waiting),
  };
}

export const writeKept = (kept: Kept): void => writeSave('tawla', kept);

/**
 * A match as it is left when the page closes: between two throws, or at the next game when one has just ended. Null in
 * the middle of a turn, before anybody has begun, and once the match is finished.
 */
export function leftAt(match: Match, watchers: Watchers): Kept['waiting'] {
  const { kind, score, phase, turn, board, games, caught } = match;
  if (phase === 'over') return isFinished(match) ? null : leftAt(nextGame(match), watchers);
  if (phase !== 'throw' && (phase !== 'start' || games === 0)) return null;
  return { kind, score, phase, turn, board, games, caught, knower: watchers.knower, heeded: watchers.heeded };
}

export function resumed({ kind, score, phase, turn, board, games, caught }: NonNullable<Kept['waiting']>): Match {
  return { ...newMatch(kind), score, phase, turn, board, pieces: piecesOf(board), games, caught };
}
