import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';
import { DIE_MS, FLIGHT_MS, THROW_MS, caughtUp, raceKey, settle, settleMs, showState, still, throwBetween, thrown, walkMs, walksBetween } from './raceMotion';

const board = (pieces: number[][]): ludo.LudoState => ({ ...ludo.createGame(2), pieces });

describe('what moves on a race board', () => {
  it('walks a piece through every square on its way', () => {
    const before = ludo.roll(board([[3, -1, -1, -1], [-1, -1, -1, -1]]), 4);
    const after = ludo.move(before, 0);
    expect(walksBetween(before, after)).toEqual([{ piece: 0, path: [3, 4, 5, 6, 7], delay: 0, ms: walkMs(4) }]);
  });

  it('keeps a captured piece standing until the other arrives', () => {
    // Red on 3 lands on 5, where yellow stands (its own 31).
    const before = ludo.roll(board([[3, -1, -1, -1], [31, -1, -1, -1]]), 2);
    const after = ludo.move(before, 0);
    expect(after.pieces[1][0]).toBe(-1);
    expect(walksBetween(before, after)).toEqual([
      { piece: 0, path: [3, 4, 5], delay: 0, ms: walkMs(2) },
      { piece: 4, path: [31, -1], delay: walkMs(2), ms: FLIGHT_MS },
    ]);
    expect(settleMs(before, after)).toBeGreaterThan(walkMs(2) + FLIGHT_MS);
  });

  it('moves everything that changed when an online table skipped a state', () => {
    const before = board([[3, -1, -1, -1], [8, -1, -1, -1]]);
    const after = { ...ludo.move(ludo.roll(board([[5, -1, -1, -1], [8, -1, -1, -1]]), 2), 0) };
    expect(walksBetween(before, after).map(({ piece, path }) => [piece, path])).toEqual([[0, [3, 4, 5, 6, 7]]]);
  });

  it('has nothing to move at the start, after a new game, or when the same state comes again', () => {
    const start = ludo.createGame(4);
    const played = ludo.move(ludo.roll(ludo.createGame(4), 6), 0);
    expect(settleMs(start, start)).toBe(0);
    expect(walksBetween(played, ludo.createGame(4))).toEqual([]);
    expect(settleMs(played, ludo.createGame(4))).toBe(0);
    expect(settleMs(played, JSON.parse(JSON.stringify(played)))).toBe(0);
    expect(raceKey(played)).toBe(raceKey(JSON.parse(JSON.stringify(played))));
  });

  it('gives every throw of the shells its time, and the die more when it opens no move', () => {
    const start = barsis.createGame(2);
    const throws = barsis.roll(start, [5, 1, 2]);
    expect(thrown(throws)).toEqual([5, 1, 2]);
    expect(settleMs(start, throws)).toBe(3 * THROW_MS);
    // The table changed around the same throw: it is not shown twice.
    expect(settleMs(throws, { ...throws, phase: 'over' })).toBe(0);

    const none = ludo.roll(ludo.createGame(2), 3);
    const six = ludo.roll(ludo.createGame(2), 6);
    expect(thrown(none)).toEqual([3]);
    expect(settleMs(ludo.createGame(2), six)).toBe(DIE_MS);
    expect(settleMs(ludo.createGame(2), none)).toBeGreaterThan(DIE_MS);
  });

  it('throws the die again for a second six that opens no move, though nothing else changed', () => {
    const stuck = board([[53, 56, 56, 56], [-1, -1, -1, -1]]);
    const once = ludo.roll(stuck, 6);
    const twice = ludo.roll(once, 6);
    expect(raceKey(twice)).toBe(raceKey(once));
    expect(settleMs(once, twice)).toBe(settleMs(stuck, once));
  });

  it('throws a third six that opens no move too, and leaves time to read why the turn went', () => {
    const twice = ludo.roll(ludo.roll(board([[53, 56, 56, 56], [-1, -1, -1, -1]]), 6), 6);
    const lost = ludo.roll(twice, 6);
    expect(lost.turn).toBe(1);
    expect(throwBetween(twice, lost)).toEqual([6]);
    expect(settleMs(twice, lost)).toBeGreaterThan(settleMs(ludo.createGame(2), ludo.roll(ludo.createGame(2), 3)));
  });

  it('never makes a long walk last', () => {
    expect(walkMs(1)).toBeLessThan(walkMs(4));
    expect(walkMs(25)).toBeLessThanOrEqual(1300);
  });
});

describe('a board that follows a table faster than itself', () => {
  const start = ludo.createGame(2);
  const none = ludo.roll(start, 3);
  const six = ludo.roll(none, 6);
  const out = ludo.move(six, 4);

  it('shows every state in its turn, and settles only on the newest', () => {
    let motion = showState(still(start, 0), none, 1);
    expect([motion.to, motion.settled]).toEqual([none, false]);
    motion = showState(showState(motion, six, 2), out, 3);
    expect([motion.to, motion.waiting]).toEqual([none, [six, out]]);

    motion = settle(motion);
    expect([motion.from, motion.to, motion.settled, motion.throws]).toEqual([none, six, false, 2]);
    motion = settle(settle(motion));
    expect([motion.to, motion.settled, motion.waiting, motion.count]).toEqual([out, true, [], 3]);
    expect(settle(motion)).toBe(motion);
  });

  it('never falls more than three states behind', () => {
    const states = [3, 2, 3, 2, 3, 2].map((value, i) => ({ ...start, turn: i % 2, last: { seat: i % 2, roll: value, piece: null, from: null, to: null, captured: [] } }));
    const motion = states.reduce((seen, state, i) => showState(seen, state, i + 1), still(start, 0));
    expect(motion.to).toBe(states[0]);
    expect(motion.waiting).toEqual(states.slice(-3));
  });

  it('starts a new match at once, and a tap shows the newest state', () => {
    const behind = showState(showState(still(start, 0), none, 1), six, 2);
    const again = ludo.createGame(2);
    expect(showState(behind, again, 3)).toMatchObject({ to: again, settled: true, waiting: [] });

    const newest = caughtUp(behind);
    expect(newest).toMatchObject({ to: six, settled: true, waiting: [] });
    expect(newest.count).toBeGreaterThan(behind.count);
    expect(caughtUp(newest)).toBe(newest);
  });
});
