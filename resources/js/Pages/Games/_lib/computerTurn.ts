// The pause before a computer opponent moves (Chess, Arbaa). No React.
//
// A reply that lands at once is hard to follow: the player cannot see what
// moved. Big chess sites wait a moment, so the computer waits a random
// 500–1500 ms. The wait is a plain timer that the caller cancels whenever the
// position it was started for is gone (a new game, an undo, a mode change,
// leaving the page), so a stale move never lands.

export const COMPUTER_DELAY_MIN_MS = 500;
export const COMPUTER_DELAY_MAX_MS = 1500;

/** A random wait in [500, 1500] ms. `random` (0..1) is injectable for tests. */
export function computerDelay(random: () => number = Math.random): number {
  const span = COMPUTER_DELAY_MAX_MS - COMPUTER_DELAY_MIN_MS;
  return COMPUTER_DELAY_MIN_MS + Math.min(span, Math.floor(random() * (span + 1)));
}

export interface ComputerTurnOptions {
  /** The wait in ms; called once per scheduled move. Defaults to `computerDelay()`. */
  delay?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

/**
 * Schedule the computer's move after the wait. The returned function cancels
 * it; after a cancel, `move` never runs.
 */
export function scheduleComputerMove(move: () => void, options: ComputerTurnOptions = {}): () => void {
  const {
    delay = computerDelay,
    setTimer = (run, ms) => globalThis.setTimeout(run, ms),
    clearTimer = (timer) => globalThis.clearTimeout(timer as ReturnType<typeof setTimeout>),
  } = options;
  let live = true;
  const timer = setTimer(() => {
    if (!live) return;
    live = false;
    move();
  }, delay());
  return () => {
    if (!live) return;
    live = false;
    clearTimer(timer);
  };
}

/**
 * Whether the person may move now. While the computer thinks (and after the
 * game ends) the board takes no input.
 */
export function humanMayMove({ over, computerTurn }: { over: boolean; computerTurn: boolean }): boolean {
  return !over && !computerTurn;
}
