// A match of «طاولة الزهر» from the first die to the tea: whose turn it is, what they threw, what is left of it, and how
// many glasses each side has made the other pay for. Nothing here waits or is drawn.
import { caughtBy, isLocked, moved, movesFor, newBoard, other, playsOf, wonBy, without, type Board, type Kind, type Move, type Side, type Won } from './board';
import type { Throw } from './dice';
import { piecesMoved, piecesOf, type Piece } from './pieces';

/** A match goes to three glasses of tea. */
export const TARGET = 3;

/**
 * `start`: one die each for who begins. `throw`: `turn` picks up the dice. `move`: they are played. `stuck`: they
 * cannot be. `played`: nothing is left to play. `over`: the game is won, or nobody can move any more.
 */
export type Phase = 'start' | 'throw' | 'move' | 'stuck' | 'played' | 'over';

interface Step {
  board: Board;
  pieces: readonly Piece[];
  left: readonly number[];
}

export interface Match extends Step {
  kind: Kind;
  score: readonly [number, number];
  phase: Phase;
  turn: Side;
  /** One die each, the reader's first, until somebody begins. */
  toss: Throw | null;
  dice: Throw | null;
  /** The way back to the start of the turn. */
  before: readonly Step[];
  /** How the game ended; null while it goes on, and when nobody can win it. */
  won: Won | null;
  /** Counts everything that happens. */
  now: number;
  /** Counts the throws, of one die or two. */
  throws: number;
  /** Games finished, and how many of the other side each has held or hit. */
  games: number;
  caught: readonly [number, number];
}

const add = (pair: readonly [number, number], side: Side, by: number): [number, number] => (side === 0 ? [pair[0] + by, pair[1]] : [pair[0], pair[1] + by]);

const fresh = (kind: Kind): Pick<Match, 'board' | 'pieces' | 'left' | 'toss' | 'dice' | 'before' | 'won'> => {
  const board = newBoard(kind);
  return { board, pieces: piecesOf(board), left: [], toss: null, dice: null, before: [], won: null };
};

export const newMatch = (kind: Kind): Match => ({ kind, score: [0, 0], phase: 'start', turn: 0, now: 0, throws: 0, games: 0, caught: [0, 0], ...fresh(kind) });

/** One die each: the larger begins, and the same number twice is thrown again. */
export function tossed(match: Match, toss: Throw): Match {
  const next = { ...match, toss, now: match.now + 1, throws: match.throws + 1 };
  return toss[0] === toss[1] ? next : { ...next, phase: 'throw', turn: toss[0] > toss[1] ? 0 : 1 };
}

export function thrown(match: Match, dice: Throw): Match {
  const left = playsOf(dice);
  const phase = movesFor(match.board, match.turn, left).length > 0 ? 'move' : 'stuck';
  return { ...match, toss: null, dice, left, before: [], phase, now: match.now + 1, throws: match.throws + 1 };
}

/** What may be played now; nothing unless the dice are on the board. */
export const offered = ({ phase, board, turn, left }: Match): Move[] => (phase === 'move' ? movesFor(board, turn, left) : []);

/** The match after a move of `offered`. */
export function played(match: Match, move: Move): Match {
  const { turn, before } = match;
  const now = match.now + 1;
  const board = moved(match.board, turn, move);
  const pieces = piecesMoved(match.pieces, match.board, turn, move, now);
  const left = without(match.left, move.die);
  const next: Match = {
    ...match,
    board,
    pieces,
    left,
    now,
    before: [...before, { board: match.board, pieces: match.pieces, left: match.left }],
    caught: caughtBy(match.board, turn, move.to) ? add(match.caught, turn, 1) : match.caught,
  };
  const won = wonBy(board);
  if (won) return { ...next, won, phase: 'over', games: match.games + 1, score: add(match.score, won.by, won.points) };
  return { ...next, phase: movesFor(board, turn, left).length > 0 ? 'move' : 'played' };
}

export const canUndo = ({ phase, before }: Match): boolean => (phase === 'move' || phase === 'played') && before.length > 0;

/** One move back, as long as the dice are still on the board. */
export function undone(match: Match): Match {
  const { before, turn, caught } = match;
  const last = before.at(-1);
  if (!last || !canUndo(match)) return match;
  const free = (board: Board): number => board.held[other(turn)].length + board.at[other(turn)][25];
  const lost = Math.max(free(match.board) - free(last.board), 0);
  return { ...match, ...last, before: before.slice(0, -1), phase: 'move', caught: add(caught, turn, -lost), now: match.now + 1 };
}

/** The dice go to the other side; the game is over when neither will ever move again. */
export function passed(match: Match): Match {
  const now = match.now + 1;
  if (isLocked(match.board)) return { ...match, phase: 'over', won: null, games: match.games + 1, now };
  return { ...match, turn: other(match.turn), phase: 'throw', dice: null, left: [], before: [], now };
}

export const isFinished = ({ score }: Pick<Match, 'score'>): boolean => Math.max(...score) >= TARGET;

/** The next game of the match: whoever won the last one throws first. */
export function nextGame(match: Match): Match {
  const next = { ...match, ...fresh(match.kind), now: match.now + 1 };
  return match.won ? { ...next, phase: 'throw', turn: match.won.by } : { ...next, phase: 'start' };
}
