import { useEffect, useState } from 'react';
import { prefersStill } from './cardFlight';

/** How long a finished trick stays before it goes to its winner (online the server waits 1.6 s before the next card). */
const TRICK_SHOWN_MS = 1_300;
/** How long it takes to slide there. */
const SWEEP_MS = 320;

interface ShownTrick<Play> {
  plays: Play[];
  winner: number | null;
  /** The finished trick is on its way to the seat that took it. */
  sweeping: boolean;
  /** No finished trick is left on the table. */
  clear: boolean;
  /** Send the finished trick on its way now. */
  skip: () => void;
}

/**
 * The trick to draw: the running one, or the last one for a moment after it was
 * taken. It is worked out while rendering, so the fourth card never lands on an
 * empty table.
 */
export function useShownTrick<Play>(current: Play[], last: { plays: Play[]; winner: number } | null): ShownTrick<Play> {
  const finished = current.length === 0 ? last : null;
  const key = finished && JSON.stringify(finished.plays);
  /** The finished trick under way or already gone; a new one matches neither. */
  const [swept, setSwept] = useState<string | null>(null);
  const [cleared, setCleared] = useState<string | null>(null);
  const skip = () => (prefersStill() ? setCleared(key) : setSwept(key));

  useEffect(() => {
    if (!key) return;
    const timer = window.setTimeout(skip, TRICK_SHOWN_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one wait per finished trick
  }, [key]);
  useEffect(() => {
    if (!swept) return;
    const timer = window.setTimeout(() => setCleared(swept), SWEEP_MS);
    return () => window.clearTimeout(timer);
  }, [swept]);

  if (!finished) return { plays: current, winner: null, sweeping: false, clear: true, skip };
  if (cleared === key) return { plays: [], winner: null, sweeping: false, clear: true, skip };
  return { plays: finished.plays, winner: finished.winner, sweeping: swept === key, clear: false, skip };
}
