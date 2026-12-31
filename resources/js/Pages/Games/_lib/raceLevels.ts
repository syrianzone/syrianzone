import type { RaceMove } from '@/Domain/cards/types';
import * as barsis from './barsis';
import type { Level } from './levels';
import * as ludo from './ludo';
import { isBarsis, type RaceState } from './raceText';

// How well the computer plays «لودو» and «برسيس». The middle level is the player
// the online referee knows (`chooseMove`); the other two live only here. Nobody's
// dice or shells are touched: a level is only what is done with a throw.

/** How often an easy player moves whatever comes to hand, without looking at the board. */
const CARELESS = 0.5;

const pickAny = <T>(moves: readonly T[], random: () => number): T | null => moves[Math.floor(random() * moves.length)] ?? null;

/** The move after which `worth` is the highest; the first of equals. */
function bestOf<T>(moves: readonly T[], worth: (move: T) => number): T | null {
  let best: { move: T; worth: number } | null = null;
  for (const move of moves) {
    const value = moves.length > 1 ? worth(move) : 0;
    if (!best || value > best.worth) best = { move, worth: value };
  }
  return best && best.move;
}

/**
 * What the things on a board count for, in steps. Learned by letting this player
 * play the middle one some hundred thousand times and keeping what won more.
 */
interface Weights {
  /** What an opponent's steps count against the reader's own. */
  theirs: number;
  home: number;
  /** Lost for a piece that has not started. */
  waiting: number;
  /** In its own column, where nobody can follow. */
  column: number;
  safe: number;
  /** Two of a colour on one square of لودو. */
  pair: number;
  /** How much of a piece's way counts as lost when it may be hit, and as won when an opponent's may. */
  risk: number;
  chance: number;
  /** What a hit costs besides the way. */
  hit: number;
}

const LUDO: Weights = { theirs: 0.85, home: 18.8, waiting: 21.1, column: 4.8, safe: 6.7, pair: 2.9, risk: 1.2, chance: 1.3, hit: 6.5 };

/** The chance that one turn's throws come to a distance: at once, or after a six. */
const LUDO_REACH = [0, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 36, 1 / 36];

function ludoWorth(state: ludo.LudoState, seat: number): number {
  const w = LUDO;
  const squares = state.pieces.map((row, other) => row.map((position) => ludo.squareOf(ludo.colorOf(state.players, other), position)));
  /** The chance that `hunter` has a piece on this square after its next turn. */
  const reach = (hunter: number, square: number): number =>
    state.pieces[hunter].reduce((sum, position, k) => {
      const from = squares[hunter][k];
      if (from === null) return sum;
      const steps = (square - from + ludo.TRACK) % ludo.TRACK;
      return position + steps <= ludo.LAST_TRACK ? sum + (LUDO_REACH[steps] ?? 0) : sum;
    }, 0);

  let sum = 0;
  state.pieces.forEach((row, owner) => {
    const mine = owner === seat;
    const side = mine ? 1 : -w.theirs;
    row.forEach((position, k) => {
      const square = squares[owner][k];
      sum += side * (position + 1);
      if (position === ludo.HOME) sum += side * w.home;
      else if (position < 0) sum -= side * w.waiting;
      else if (square === null) sum += side * w.column;
      else if (ludo.isSafe(square)) sum += side * w.safe;
      else if (squares[owner].some((other, j) => j !== k && other === square)) sum += side * w.pair;
      else {
        const hunters = mine ? state.pieces.map((_, other) => other).filter((other) => other !== seat) : [seat];
        const hit = Math.min(1, hunters.reduce((all, hunter) => all + reach(hunter, square), 0));
        sum += (mine ? -w.risk : w.chance) * hit * (position + 1 + w.hit);
      }
    });
  });
  return sum;
}

/** Looks past the next throw: what each move is worth on average over the six faces that can come after it. */
function thinkLudo(state: ludo.LudoState): ludo.LudoMove | null {
  const seat = state.turn;
  const at = (next: ludo.LudoState): ludo.LudoMove | null => bestOf(ludo.legalMoves(next), (move) => ludoWorth(ludo.move(next, move.piece), next.turn));
  return bestOf(ludo.legalMoves(state), ({ piece }) => {
    const after = ludo.move(state, piece);
    if (after.phase === 'over') return Infinity;
    return [1, 2, 3, 4, 5, 6].reduce((sum, value) => {
      const thrown = ludo.roll(after, value);
      const reply = thrown.phase === 'move' ? (thrown.turn === seat ? at(thrown) : ludo.chooseMove(thrown)) : null;
      return sum + ludoWorth(reply ? ludo.move(thrown, reply.piece) : thrown, seat);
    }, 0);
  });
}


const BARSIS: Omit<Weights, 'pair'> = { theirs: 1.19, home: 12.7, waiting: 11.2, column: 5.5, safe: 5.8, risk: 1.3, chance: 0.8, hit: 4.4 };
/** The middle of the reader's own arm on the way out: safe as well, and the whole round still ahead. */
const BARSIS_SETTING_OUT = 3.2;

/** The chance that one turn's shells bring a value. */
const BARSIS_REACH: readonly (readonly [number, number])[] = [
  [1, 0.19],
  [2, 0.3],
  [3, 0.4],
  [4, 0.3],
  [6, 0.02],
  [10, 0.11],
  [12, 0.02],
  [25, 0.11],
];

const cellOf = (square: barsis.Square | null): number => (square ? square[0] * 24 + square[1] * 8 + square[2] : -1);

function barsisWorth(state: barsis.BarsisState, seat: number): number {
  const w = BARSIS;
  const { players } = state;
  const ours = barsis.unitOf(players, seat);
  const reach = (hunter: number, cell: number): number =>
    state.pieces[hunter].reduce((all, position) => {
      if (position < 0) return all;
      const arm = barsis.armOf(players, hunter);
      return all + BARSIS_REACH.reduce((sum, [steps, chance]) => (position + steps <= barsis.RING_LAST && cellOf(barsis.squareOf(arm, position + steps)) === cell ? sum + chance : sum), 0);
    }, 0);

  let sum = 0;
  state.pieces.forEach((row, owner) => {
    const mine = barsis.unitOf(players, owner) === ours;
    const side = mine ? 1 : -w.theirs;
    const hunters = state.pieces.map((_, other) => other).filter((other) => barsis.unitOf(players, other) !== barsis.unitOf(players, owner));
    row.forEach((position) => {
      sum += side * (position + 1);
      if (position === barsis.KITCHEN) sum += side * w.home;
      else if (position < 0) sum -= side * w.waiting;
      else if (position > barsis.RING_LAST) sum += side * w.column;
      else if (position < barsis.RING_FIRST) sum += side * BARSIS_SETTING_OUT;
      else {
        const square = barsis.squareOf(barsis.armOf(players, owner), position)!;
        if (barsis.isSafe(square)) sum += side * w.safe;
        else {
          const hit = Math.min(1, hunters.reduce((all, hunter) => all + reach(hunter, cellOf(square)), 0));
          sum -= side * (mine ? w.risk : w.chance) * hit * (position + 1 + w.hit);
        }
      }
    });
  });
  return sum;
}

/** Boards looked at for one move, however many shells were thrown: a phone answers at once. */
const MOST_BOARDS = 400;

/** Sees everything that was thrown at once: the first step on the way to the best board all of it can make, in whatever order. */
function thinkBarsis(state: barsis.BarsisState): barsis.BarsisMove | null {
  const seat = state.turn;
  const seen = new Map<string, number>();
  let left = MOST_BOARDS;
  const endOf = (at: barsis.BarsisState): number => {
    if (at.phase !== 'move' || at.turn !== seat) return barsisWorth(at, seat);
    const key = `${at.pieces.join('|')}/${at.pool.toSorted().join()}`;
    const known = seen.get(key);
    if (known !== undefined) return known;
    let best = -Infinity;
    for (const { piece, index } of barsis.legalMoves(at)) {
      if (left-- <= 0 && best > -Infinity) break;
      best = Math.max(best, endOf(barsis.move(at, piece, index)));
    }
    seen.set(key, best);
    return best;
  };
  return bestOf(barsis.legalMoves(state), ({ piece, index }) => endOf(barsis.move(state, piece, index)));
}

/**
 * The computer's move at a level. Over thousands of matches between two, the hard
 * player wins three of five from the middle one in «لودو» and two of three in
 * «برسيس»; the easy one wins one of five and one of three. Dice decide the rest.
 */
export function chooseRaceMove(state: RaceState, level: Level, random: () => number = Math.random): RaceMove | null {
  if (level === 'easy' && random() < CARELESS) return pickAny<RaceMove>(isBarsis(state) ? barsis.legalMoves(state) : ludo.legalMoves(state), random);
  if (level === 'hard') return isBarsis(state) ? thinkBarsis(state) : thinkLudo(state);
  return isBarsis(state) ? barsis.chooseMove(state) : ludo.chooseMove(state);
}
