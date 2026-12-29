import { describe, expect, it } from 'vitest';
import type { Level } from '../levels';
import { seeded } from '../solitaire';
import { dealShapes, playable } from './deal';
import { PATIENCE, drop, newRun, phaseOf, type Mode, type Run } from './game';
import { holds, newWant, served, type Order } from './orders';
import { bestMove } from './player';
import { THREES, planOf } from './today';
import { CUSTOMERS } from './words';
import { CELLS, LINES, SHAPES, SIDE, covered, emptyTray, fits, fullLines, trayBits, type Tray } from './tray';

/** A tray from eight rows: a dot is empty, a digit is a sweet. */
const trayOf = (...rows: string[]): Tray => [...rows.join('')].map((cell) => (cell === '.' ? null : Number(cell)));
const ROW = '........';

/** A run in which only this tray and this piece matter. */
const runWith = (tray: Tray, shape: number, part: Partial<Run> = {}): Run => ({ ...newRun('classic', 'medium', 1), tray, hand: [{ shape, kind: 1 }, { shape: 0, kind: 2 }, null], ...part });

/** Plays a run to its end, with a hand that is sometimes wrong. */
function play(mode: Mode, level: Level, seed: number, most: number): { run: Run; pieces: number } {
  const slips = seeded(seed + 999);
  let run = newRun(mode, level, seed);
  let pieces = 0;
  while (phaseOf(run) === 'playing' && pieces < most) {
    const left = run.hand.flatMap((piece, slot) => (piece ? [{ slot, shape: piece.shape }] : []));
    const move = bestMove(trayBits(run.tray), left.map(({ shape }) => shape), false, () => slips() * 25)!;
    run = drop(run, left[move.index].slot, move.at)!.run;
    pieces += 1;
  }
  return { run, pieces };
}

describe('the tray', () => {
  it('has every shape once', () => {
    const names = SHAPES.map(({ cells }) => JSON.stringify(cells));
    expect(new Set(names).size).toBe(SHAPES.length);
  });

  it('takes a piece only where every cell under it is empty and on the tray', () => {
    const tray = trayOf('1.......', ...Array<string>(7).fill(ROW));
    expect(fits(tray, 1, 0)).toBe(false);
    expect(fits(tray, 1, 1)).toBe(true);
    expect(covered(1, 7)).toBeNull();
    expect(covered(2, 56)).toBeNull();
  });

  it('sees full rows and full columns', () => {
    const tray = trayOf('11111111', ...Array<string>(7).fill('.....2..'));
    expect(fullLines(tray)).toEqual([0, SIDE + 5]);
  });
});

describe('a piece put down', () => {
  it('counts its cells, closes the lines it fills and takes them off', () => {
    const { run, dropped } = drop(runWith(trayOf('111.....', '2.......', ...Array<string>(6).fill(ROW)), 7), 0, 3)!;
    expect(dropped.lines).toEqual([0]);
    expect(dropped.gone).toHaveLength(SIDE);
    expect(dropped.gained).toBe(5 + 10);
    expect(run.tray.filter((kind) => kind !== null)).toEqual([2]);
    expect(run.boxes).toBe(1);
  });

  it('is refused where it does not fit, and the run stays as it was', () => {
    const run = runWith(trayOf('1.......', ...Array<string>(7).fill(ROW)), 1);
    expect(drop(run, 0, 0)).toBeNull();
    expect(drop(run, 2, 5)).toBeNull();
  });

  it('pays more for a combo, which lives through two placements without a line', () => {
    const almost = trayOf('1111111.', '1111111.', ...Array<string>(6).fill(ROW));
    const first = drop(runWith(almost, 0, { hand: Array(3).fill({ shape: 0, kind: 1 }) }), 0, 7)!;
    expect(first.run.streak).toBe(1);
    const between = drop(first.run, 1, 40)!;
    expect(between.run.streak).toBe(1);
    const second = drop(between.run, 2, 15)!;
    expect(second.run.streak).toBe(2);
    expect(second.dropped.gained).toBe(1 + 20);
    let run = first.run;
    for (let i = 0; i < PATIENCE; i++) run = drop({ ...run, hand: [{ shape: 0, kind: 1 }, { shape: 0, kind: 1 }, null] }, 0, 40 + i)!.run;
    expect(run.streak).toBe(0);
  });

  it('pays for an empty tray', () => {
    const { dropped } = drop(runWith(trayOf('1111111.', ...Array<string>(7).fill(ROW)), 0), 0, 7)!;
    expect(dropped.swept).toBe(true);
    expect(dropped.gained).toBe(1 + 10 + 200);
  });

  it('brings three new ones once the shelf is empty', () => {
    const { run, dropped } = drop(runWith(emptyTray(), 0, { hand: [null, null, { shape: 9, kind: 3 }] }), 2, 0)!;
    expect(dropped.dealt).toBe(true);
    expect(run.hand.every((piece) => piece !== null)).toBe(true);
  });
});

describe('a piece taken back', () => {
  it('brings the same three when it is put down again, so nobody can ask for easier ones', () => {
    const run = runWith(emptyTray(), 0, { hand: [null, null, { shape: 9, kind: 3 }] });
    expect(drop(run, 2, 0)!.run.hand).toEqual(drop(run, 2, 0)!.run.hand);
    expect(drop(run, 2, 0)!.run.hand).not.toEqual(drop({ ...run, seed: 7 }, 2, 0)!.run.hand);
  });
});

describe('the dealing', () => {
  it('never brings three pieces that cannot all be put down', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        const chance = seeded(seed);
        // Any tray without a full line, from half empty to nearly full.
        const tray = emptyTray().map((_, cell) => (chance() < 0.4 + (seed % 10) * 0.055 ? 1 : null));
        const open = tray.map((kind, cell) => (LINES.some((line) => line.includes(cell) && line.every((one) => tray[one] !== null)) ? null : kind));
        expect(playable(trayBits(open), dealShapes(trayBits(open), level, chance)), `${level} ${seed}`).toBe(true);
      }
    }
  });

  it('is kinder the easier the level', () => {
    const typical = (level: Level): number => {
      const all = Array.from({ length: 15 }, (_, i) => play('shop', level, i + 1, 200).pieces).sort((a, b) => a - b);
      return all[7];
    };
    const [easy, medium, hard] = [typical('easy'), typical('medium'), typical('hard')];
    expect(easy).toBeGreaterThan(medium * 1.3);
    expect(medium).toBeGreaterThan(hard * 1.3);
  });
});

describe('the customers', () => {
  const order = (id: number, want: Order['want']): Order => ({ id, who: id, want });

  it('take the box that holds what they asked for, one box each', () => {
    const line = [1, 1, 1, 1, 2, 2, 3, 0];
    expect(holds({ of: 'sweet', kind: 1, count: 4 }, line)).toBe(true);
    expect(holds({ of: 'sweet', kind: 2, count: 3 }, line)).toBe(false);
    expect(holds({ of: 'mixed', count: 4 }, line)).toBe(true);
    const waiting = [order(1, { of: 'sweet', kind: 1, count: 4 }), order(2, { of: 'mixed', count: 4 })];
    expect(served(waiting, [line]).map((one) => one.order.id)).toEqual([1]);
    expect(served(waiting, [line, line]).map((one) => one.order.id)).toEqual([1, 2]);
  });

  it('who want two boxes get them from two lines at once', () => {
    const waiting = [order(1, { of: 'boxes', count: 2 })];
    const line = [1, 1, 1, 1, 1, 1, 1, 1];
    expect(served(waiting, [line])).toEqual([]);
    expect(served(waiting, [line, line])).toHaveLength(1);
  });

  it('never share a box: two at once go to whoever wants two, and leave the line somebody else waits for', () => {
    const waiting = [order(1, { of: 'sweet', kind: 1, count: 4 }), order(2, { of: 'boxes', count: 2 })];
    const [asked, other] = [[1, 1, 1, 1, 2, 2, 2, 2], [3, 3, 3, 3, 3, 3, 3, 3]];
    expect(served(waiting, [asked, other]).map((one) => one.order.id)).toEqual([2]);
    const both = served(waiting, [asked, other, other]);
    expect(both.map((one) => one.order.id).sort()).toEqual([1, 2]);
    expect(both.find((one) => one.order.id === 1)?.line).toBe(0);
  });

  it('never ask for what is not sold, nor for what the other one waits for', () => {
    const chance = seeded(4);
    for (let i = 0; i < 300; i++) {
      const first = newWant('hard', [2, 5, 6], [], chance);
      const second = newWant('hard', [2, 5, 6], [first], chance);
      for (const want of [first, second]) if (want.of === 'sweet') expect([2, 5, 6]).toContain(want.kind);
      expect(second).not.toEqual(first);
    }
  });

  it('double the points of their line, and the next one comes at once', () => {
    const run = runWith(trayOf('1111111.', '3.......', ...Array<string>(6).fill(ROW)), 0, { mode: 'shop', orders: [order(0, { of: 'sweet', kind: 1, count: 4 }), order(1, { of: 'boxes', count: 2 })] });
    const { run: next, dropped } = drop(run, 0, 7)!;
    expect(dropped.gained).toBe(1 + 20);
    expect(next.served).toBe(1);
    expect(next.orders.map(({ id }) => id)).toEqual([1, 2]);
  });

  it('are not served before they stand at the counter', () => {
    const run = runWith(trayOf('1111111.', ...Array<string>(7).fill(ROW)), 0, { mode: 'shop', orders: [order(3, { of: 'sweet', kind: 1, count: 4 }), order(4, { of: 'mixed', count: 4 })] });
    expect(drop(run, 0, 7, { seen: [4] })!.dropped.given).toEqual([]);
    expect(drop(run, 0, 7, { seen: [3, 4] })!.dropped.given).toHaveLength(1);
  });

  it('are as many women as men, by turns, each with lines of their own', () => {
    CUSTOMERS.forEach(({ she }, i) => expect(she).toBe(i % 2 === 0));
    expect(CUSTOMERS.length % 2).toBe(0);
    const lines = CUSTOMERS.flatMap(({ asks, thanks }) => [...asks, ...thanks]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('come only to the shop', () => {
    expect(newRun('shop', 'medium', 1).orders).toHaveLength(2);
    expect(newRun('classic', 'medium', 1).orders).toHaveLength(0);
  });
});

describe('the tray of the day', () => {
  it('is the same for everybody, and another one tomorrow', () => {
    expect(planOf('2026-12-29')).toEqual(planOf('2026-12-29'));
    expect(planOf('2026-12-29')).not.toEqual(planOf('2026-12-30'));
  });

  it('can be put down to its last piece', () => {
    for (const day of ['2026-12-29', '2027-01-01', '2027-03-10', '2028-02-29']) {
      const plan = planOf(day);
      expect(plan).toHaveLength(THREES);
      let run = newRun('today', 'medium', 1, plan);
      while (phaseOf(run) === 'playing') {
        const left = run.hand.flatMap((piece, slot) => (piece ? [{ slot, shape: piece.shape }] : []));
        const move = bestMove(trayBits(run.tray), left.map(({ shape }) => shape), true)!;
        run = drop(run, left[move.index].slot, move.at, { plan })!.run;
      }
      expect(phaseOf(run), day).toBe('done');
      expect(run.dealt, day).toBe(THREES + 1);
    }
  });
});

it('keeps every count in a long game', () => {
  const { run } = play('shop', 'easy', 5, 300);
  expect(run.tray).toHaveLength(CELLS);
  expect(fullLines(run.tray)).toEqual([]);
  expect(run.served).toBeLessThanOrEqual(run.boxes);
  expect(run.orders).toHaveLength(2);
});
