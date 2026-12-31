import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';

/**
 * The online «لودو» and «برسيس» are refereed by the server
 * (app/Support/Race/{Ludo,Barsis}.php), the offline tables by these modules.
 * Both replay the same fixtures: whole games of chosen dice and shells, with
 * the state, the legal moves and the computer's choice after every action, a
 * few refusals, and the board squares. tests/Feature/Race/RaceRulesParityTest.php
 * is the PHP side.
 *
 * Regenerate the fixtures (only when the rules change on purpose) with
 *   UPDATE_RACE_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/race.parity.test.ts
 */
const FIXTURES = resolve(__dirname, '../../../../../tests/fixtures');

type Action = { type: 'roll'; value?: number; ups?: number[] } | { type: 'move'; piece: number; index?: number };

interface Step {
  action: Action;
  /** The rules refused the action; the state did not change. */
  refused: boolean;
  state: unknown;
  legal: unknown[];
  bot: unknown;
}

interface GameCase {
  players: number;
  steps: Step[];
}

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface Rules<S> {
  create: (players: number) => S;
  apply: (state: S, action: Action) => S;
  legal: (state: S) => { piece: number; index: number }[];
  bot: (state: S) => unknown;
  over: (state: S) => boolean;
  phase: (state: S) => string;
  draw: (random: () => number) => Action;
}

const LUDO: Rules<ludo.LudoState> = {
  create: ludo.createGame,
  apply: (s, a) => (a.type === 'roll' ? ludo.roll(s, a.value ?? 0) : ludo.move(s, a.piece)),
  legal: ludo.legalMoves,
  bot: ludo.chooseMove,
  over: (s) => s.phase === 'over',
  phase: (s) => s.phase,
  draw: (random) => ({ type: 'roll', value: 1 + Math.floor(random() * 6) }),
};

const BARSIS: Rules<barsis.BarsisState> = {
  create: barsis.createGame,
  apply: (s, a) => (a.type === 'roll' ? barsis.roll(s, a.ups ?? []) : barsis.move(s, a.piece, a.index ?? 0)),
  legal: barsis.legalMoves,
  bot: barsis.chooseMove,
  over: (s) => s.phase === 'over',
  phase: (s) => s.phase,
  draw: (random) => ({ type: 'roll', ups: barsis.drawThrows(random) }),
};

/** One game: mostly the computer's moves, sometimes a random legal one, now and then a refused action. */
function playGame<S>(rules: Rules<S>, players: number, seed: number, maxSteps: number): GameCase {
  const random = lcg(seed);
  let state = rules.create(players);
  const steps: Step[] = [];
  const record = (action: Action) => {
    let refused = false;
    try {
      state = rules.apply(state, action);
    } catch {
      refused = true;
    }
    steps.push({ action, refused, state: JSON.parse(JSON.stringify(state)), legal: rules.legal(state), bot: rules.bot(state) });
  };
  while (!rules.over(state) && steps.length < maxSteps) {
    const r = random();
    if (r < 0.03) {
      // A move in the roll phase, or a roll mid-move: both refused.
      record(rules.phase(state) === 'roll' ? { type: 'move', piece: Math.floor(random() * 16), index: 0 } : rules.draw(random));
      continue;
    }
    if (rules.phase(state) === 'roll') {
      record(rules.draw(random));
      continue;
    }
    const legal = rules.legal(state);
    const pick = r < 0.25 ? legal[Math.floor(random() * legal.length)] : (rules.bot(state) as { piece: number; index: number });
    record({ type: 'move', piece: pick.piece, index: pick.index });
  }
  return { players, steps };
}

function buildLudo() {
  const games = [playGame(LUDO, 2, 101, 3000), playGame(LUDO, 3, 202, 3000), playGame(LUDO, 4, 303, 3000)];
  const squares = [0, 1, 2, 3].map((color) => Array.from({ length: 58 }, (_, i) => ludo.squareOf(color, i - 1)));
  return { games, squares };
}

function buildBarsis() {
  const games = [playGame(BARSIS, 2, 11, 3000), playGame(BARSIS, 4, 22, 3000), playGame(BARSIS, 4, 33, 3000)];
  const squares = [0, 1, 2, 3].map((arm) => Array.from({ length: 85 }, (_, i) => barsis.squareOf(arm, i - 1)));
  return { games, squares };
}

function fixture(name: string, build: () => unknown) {
  const path = resolve(FIXTURES, `${name}-parity.json`);
  const built = build();
  if (process.env.UPDATE_RACE_PARITY) writeFileSync(path, `${JSON.stringify(built)}\n`);
  return { built, stored: JSON.parse(readFileSync(path, 'utf8')) as { games: GameCase[]; squares: unknown } };
}

describe('ludo parity fixture', () => {
  const { built, stored } = fixture('ludo', buildLudo);

  it('matches the engine on every step', () => {
    expect(stored).toEqual(JSON.parse(JSON.stringify(built)));
  });

  it('covers wins, captures, sixes again, refusals and every table size', () => {
    const steps = stored.games.flatMap((g) => g.steps);
    expect(stored.games.every((g) => (g.steps[g.steps.length - 1].state as ludo.LudoState).winner !== null)).toBe(true);
    expect(new Set(stored.games.map((g) => g.players))).toEqual(new Set([2, 3, 4]));
    expect(steps.some((s) => ((s.state as ludo.LudoState).last?.captured.length ?? 0) > 0)).toBe(true);
    expect(steps.some((s) => s.refused)).toBe(true);
    expect(steps.some((s) => s.action.type === 'roll' && s.action.value === 6 && !s.refused && (s.state as ludo.LudoState).phase === 'roll')).toBe(true);
    // A third six, and a piece the die would move onto two of an opponent's.
    expect(steps.some((s) => ludo.lostToSixes(s.state as ludo.LudoState))).toBe(true);
    expect(
      steps.some((s) => {
        const { phase, pieces, turn, roll } = s.state as ludo.LudoState;
        return phase === 'move' && pieces[turn].filter((from) => ludo.target(from, roll as number) !== null).length > s.legal.length;
      }),
    ).toBe(true);
  });
});

describe('barsis parity fixture', () => {
  const { built, stored } = fixture('barsis', buildBarsis);

  it('matches the engine on every step', () => {
    expect(stored).toEqual(JSON.parse(JSON.stringify(built)));
  });

  it('covers wins for both sides, captures, the khal, partners and refusals', () => {
    const steps = stored.games.flatMap((g) => g.steps);
    const winners = stored.games.map((g) => (g.steps[g.steps.length - 1].state as barsis.BarsisState).winner);
    expect(winners.every((w) => w !== null)).toBe(true);
    expect(new Set(winners).size).toBe(2);
    expect(steps.some((s) => ((s.state as barsis.BarsisState).last?.captured?.length ?? 0) > 0)).toBe(true);
    expect(steps.some((s) => s.refused)).toBe(true);
    expect(steps.some((s) => (s.state as barsis.BarsisState).last?.value === barsis.KHAL)).toBe(true);
    // A seat moving its partner's piece once its own are all in the kitchen.
    expect(
      steps.some((s) => {
        const last = (s.state as barsis.BarsisState).last;
        return last?.piece !== undefined && Math.floor(last.piece / 4) !== last.seat;
      }),
    ).toBe(true);
  });
});

describe('ludo rules', () => {
  it('needs a six to leave base and passes the turn without a move', () => {
    const start = ludo.createGame(4);
    expect(ludo.roll(start, 5)).toMatchObject({ turn: 1, phase: 'roll' });
    const six = ludo.roll(start, 6);
    expect(six).toMatchObject({ turn: 0, phase: 'move' });
    expect(ludo.legalMoves(six).map((m) => m.to)).toEqual([0, 0, 0, 0]);
    // A six earns another roll.
    expect(ludo.move(six, 0)).toMatchObject({ turn: 0, phase: 'roll' });
  });

  it('captures off the safe squares only, and needs the exact roll home', () => {
    // Colour 1 at 44 stands on track square (13 + 44) % 52 = 5, three after colour 0's square 2.
    const state: ludo.LudoState = { ...ludo.createGame(4), pieces: [[2, -1, -1, 54], [44, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]] };
    const rolled = ludo.roll(state, 3);
    expect(ludo.legalMoves(rolled).map((m) => m.piece)).toEqual([0]); // 54 + 3 overshoots home
    const after = ludo.move(rolled, 0);
    expect(after.pieces[1][0]).toBe(-1);
    expect(after.last?.captured).toEqual([4]);

    // Colour 1 at 47 stands on (13 + 47) % 52 = 8, a star.
    const safe: ludo.LudoState = { ...state, pieces: [[5, -1, -1, -1], [47, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]] };
    expect(ludo.move(ludo.roll(safe, 3), 0).pieces[1][0]).toBe(47);
  });

  it('takes the turn away on the third six in a row, before it is played', () => {
    const start: ludo.LudoState = { ...ludo.createGame(4), pieces: [[4, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]] };
    const one = ludo.move(ludo.roll(start, 6), 0);
    const two = ludo.move(ludo.roll(one, 6), 0);
    expect(two).toMatchObject({ turn: 0, phase: 'roll', sixes: 2 });
    const three = ludo.roll(two, 6);
    expect(three).toMatchObject({ turn: 1, phase: 'roll', sixes: 0, pieces: two.pieces, last: { seat: 0, roll: 6, piece: null } });
    // Another number ends the run.
    expect(ludo.move(ludo.roll(two, 3), 0)).toMatchObject({ turn: 1, sixes: 0 });
  });

  it('protects two pieces of one colour on a square: nobody lands on them, everyone may pass', () => {
    // Colour 1 at 44 stands on track square 5.
    const paired: ludo.LudoState = { ...ludo.createGame(4), pieces: [[2, -1, -1, -1], [44, 44, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]] };
    expect(ludo.roll(paired, 3)).toMatchObject({ turn: 1, phase: 'roll', pieces: paired.pieces });
    expect(ludo.move(ludo.roll(paired, 4), 0).pieces).toEqual([[6, -1, -1, -1], [44, 44, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]]);
  });
});

describe('barsis rules', () => {
  it('values the throws and throws again on شكّة, دست, بنج and بارا', () => {
    const state = barsis.roll(barsis.createGame(2), [1, 5, 0, 6, 3]);
    expect(state.throws).toEqual([1, 5, 0, 6, 3]);
    expect(() => barsis.roll(barsis.createGame(2), [1])).toThrow();
    expect(() => barsis.roll(barsis.createGame(2), [3, 1])).toThrow();
  });

  it('enters only with the خال and passes when nothing can move', () => {
    expect(barsis.roll(barsis.createGame(2), [2])).toMatchObject({ turn: 1, phase: 'roll', pool: [] });
    const dast = barsis.roll(barsis.createGame(2), [1, 4]);
    expect(dast.pool).toEqual([10, 1, 4]);
    expect(barsis.legalMoves(dast).map((m) => [m.value, m.to])).toEqual([
      [1, 0],
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
    const entered = barsis.move(dast, 0, 1);
    expect(entered.pieces[0][0]).toBe(0);
    expect(entered.pool).toEqual([10, 4]);
  });

  it('walks one lap of the cross and back up its own middle', () => {
    const seen = new Set<string>();
    for (let p = 0; p < barsis.KITCHEN; p++) seen.add(String(barsis.squareOf(0, p)));
    // 83 positions on 75 squares: the piece goes down its own middle column and comes back up it.
    expect(seen.size).toBe(75);
    expect(barsis.squareOf(0, 0)).toEqual(barsis.squareOf(0, 82));
    expect(barsis.squareOf(0, 7)).toEqual(barsis.squareOf(0, 75));
    const all = [0, 1, 2, 3].flatMap((arm) => [0, 1, 2].flatMap((c) => Array.from({ length: 8 }, (_, r) => [arm, c, r] as barsis.Square)));
    // The ✕ squares: the third from the end of both outer columns of every arm.
    expect(all.filter(barsis.isSafe).map(([arm, c, r]) => `${arm}/${c}/${r}`)).toEqual([0, 1, 2, 3].flatMap((arm) => [`${arm}/0/5`, `${arm}/2/5`]));
    // A دست's خال and ten bring a piece straight onto its own arm's ✕.
    expect(barsis.isSafe(barsis.squareOf(0, barsis.KHAL - 1 + 10) as barsis.Square)).toBe(true);
  });

  it('cannot land on an opponent on a شيرة, and captures elsewhere', () => {
    const positionOn = (square: barsis.Square | null) =>
      Array.from({ length: 83 }, (_, p) => p).find((p) => String(barsis.squareOf(2, p)) === String(square)) as number;
    const shira = barsis.squareOf(0, 10) as barsis.Square; // arm 0, column 2, row 5
    expect(barsis.isSafe(shira)).toBe(true);
    const blocked: barsis.BarsisState = { ...barsis.createGame(2), pieces: [[8, -1, -1, -1], [positionOn(shira), -1, -1, -1]], phase: 'move', pool: [2] };
    expect(barsis.legalMoves(blocked)).toEqual([]);
    const open: barsis.BarsisState = { ...blocked, pieces: [[8, -1, -1, -1], [positionOn(barsis.squareOf(0, 11)), -1, -1, -1]], pool: [3] };
    const after = barsis.move(open, 0, 0);
    expect(after.pieces[1][0]).toBe(-1);
    expect(after.last?.captured).toEqual([4]);
  });
});
