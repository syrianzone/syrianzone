import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPUTER_DELAY_MAX_MS,
  COMPUTER_DELAY_MIN_MS,
  computerDelay,
  humanMayMove,
  scheduleComputerMove,
} from './computerTurn';
import { chooseMove as chooseChessMove } from './chessAi';
import { chooseMove as chooseArbaaMove, newGame, play } from './arbaa';

describe('computerDelay', () => {
  it('stays within 500–1500 ms', () => {
    expect(COMPUTER_DELAY_MIN_MS).toBe(500);
    expect(COMPUTER_DELAY_MAX_MS).toBe(1500);
    expect(computerDelay(() => 0)).toBe(500);
    expect(computerDelay(() => 0.5)).toBe(1000);
    expect(computerDelay(() => 0.999999)).toBe(1500);
    expect(computerDelay(() => 1)).toBe(1500);
    for (let i = 0; i < 500; i++) {
      const ms = computerDelay();
      expect(ms).toBeGreaterThanOrEqual(500);
      expect(ms).toBeLessThanOrEqual(1500);
      expect(Number.isInteger(ms)).toBe(true);
    }
  });
});

describe('scheduleComputerMove', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits the whole delay before it moves, never at once', () => {
    const move = vi.fn();
    scheduleComputerMove(move, { delay: () => 800 });
    expect(move).not.toHaveBeenCalled();
    vi.advanceTimersByTime(799);
    expect(move).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(move).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(move).toHaveBeenCalledTimes(1);
  });

  it('uses a random 500–1500 ms wait by default', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const move = vi.fn();
    scheduleComputerMove(move);
    vi.advanceTimersByTime(749);
    expect(move).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(move).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('never moves after a cancel (reset, undo, new game, mode change, unmount)', () => {
    const move = vi.fn();
    const cancel = scheduleComputerMove(move, { delay: () => 1000 });
    vi.advanceTimersByTime(600);
    cancel();
    vi.advanceTimersByTime(2000);
    expect(move).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    // A second cancel (React cleanup after the timer is gone) is harmless.
    expect(() => cancel()).not.toThrow();
  });

  it('a restarted turn replaces the pending one: only the newest move lands', () => {
    const stale = vi.fn();
    const fresh = vi.fn();
    const cancelStale = scheduleComputerMove(stale, { delay: () => 1500 });
    vi.advanceTimersByTime(1000);
    cancelStale();
    scheduleComputerMove(fresh, { delay: () => 500 });
    vi.advanceTimersByTime(1500);
    expect(stale).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledTimes(1);
  });

  it('accepts injected timers', () => {
    const runs: (() => void)[] = [];
    const cleared: unknown[] = [];
    const move = vi.fn();
    const cancel = scheduleComputerMove(move, {
      delay: () => 1234,
      setTimer: (run, ms) => {
        expect(ms).toBe(1234);
        runs.push(run);
        return 'timer-1';
      },
      clearTimer: (timer) => cleared.push(timer),
    });
    cancel();
    expect(cleared).toEqual(['timer-1']);
    runs[0]();
    expect(move).not.toHaveBeenCalled();
  });
});

describe('humanMayMove', () => {
  it('blocks input while the computer thinks and after the game ends', () => {
    expect(humanMayMove({ over: false, computerTurn: false })).toBe(true);
    expect(humanMayMove({ over: false, computerTurn: true })).toBe(false);
    expect(humanMayMove({ over: true, computerTurn: false })).toBe(false);
  });
});

/**
 * The same flow the pages run, without React: the person moves, the computer
 * thinks for the delay (input blocked), then replies.
 */
describe('a computer game turn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('chess: the reply lands only after the delay, and input is blocked until then', () => {
    const moves = ['e2e4'];
    let computerTurn = true;
    scheduleComputerMove(
      () => {
        const uci = chooseChessMove('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'easy', () => 0.5);
        if (uci) moves.push(uci);
        computerTurn = false;
      },
      { delay: () => computerDelay(() => 0) },
    );
    expect(humanMayMove({ over: false, computerTurn })).toBe(false);
    vi.advanceTimersByTime(499);
    expect(moves).toHaveLength(1);
    expect(humanMayMove({ over: false, computerTurn })).toBe(false);
    vi.advanceTimersByTime(1);
    expect(moves).toHaveLength(2);
    expect(humanMayMove({ over: false, computerTurn })).toBe(true);
  });

  it('arbaa: an undo during the wait cancels the stale drop', () => {
    let game = play(newGame(), 3)!;
    const cancel = scheduleComputerMove(
      () => {
        game = play(game, chooseArbaaMove(game, 'easy', () => 0.5))!;
      },
      { delay: () => computerDelay(() => 1) },
    );
    vi.advanceTimersByTime(1000);
    // The person takes the move back before the computer replies.
    cancel();
    game = newGame();
    vi.advanceTimersByTime(1000);
    expect(game.moves).toEqual([]);
  });
});
