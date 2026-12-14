import { useEffect, useRef } from 'react';
import { scheduleComputerMove, type ComputerTurnOptions } from '../_lib/computerTurn';

/**
 * Play the computer's move after a random 500–1500 ms wait.
 *
 * `position` is the game state the move is for (compared by identity), or
 * null when it is not the computer's turn. Any new position — the person's
 * undo, a new game, a mode or side change — cancels the pending move, and so
 * does unmounting. `move` is read when the timer fires, so a level change
 * during the wait applies without restarting it.
 */
export function useComputerMove(position: unknown, move: () => void, options?: ComputerTurnOptions): void {
  const latest = useRef(move);
  const settings = useRef(options);
  useEffect(() => {
    latest.current = move;
    settings.current = options;
  });

  useEffect(() => {
    if (position === null || position === undefined) return;
    return scheduleComputerMove(() => latest.current(), settings.current);
  }, [position]);
}
