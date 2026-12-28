import { useCallback, useEffect, useState } from 'react';
import { caughtUp, raceKey, settle, settleMs, showState, still, type Motion } from './raceMotion';
import type { RaceState } from './raceText';

export interface RaceMotion extends Motion {
  /** Show it all at once. */
  skip: () => void;
}

/**
 * Follows the rules at the speed of the board: every new state is thrown,
 * walked and only then settled, one after the other. `step` tells a new state
 * from the same one: the online page fetches it again and again, as a new object.
 */
export function useRaceMotion(state: RaceState, step: unknown = state): RaceMotion {
  const [motion, setMotion] = useState(() => still(state, step));
  // A new state is on its way from the first render that has it, so nobody acts in between.
  if (motion.step !== step || raceKey(motion.newest) !== raceKey(state)) setMotion(showState(motion, state, step));

  const { from, to, count, settled } = motion;
  useEffect(() => {
    if (settled) return;
    const timer = window.setTimeout(() => setMotion(settle), settleMs(from, to));
    return () => window.clearTimeout(timer);
  }, [from, to, count, settled]);

  return { ...motion, skip: useCallback(() => setMotion(caughtUp), []) };
}
