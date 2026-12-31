import { useCallback, useEffect, useState } from 'react';
import { placeOf, type Place } from './place';
import { readStats, recordMatch, totalWins, type MatchOutcome, type MatchSlug, type MatchStats } from './scores';

export interface MatchRecord {
  /** This game's matches on this device. */
  stats: MatchStats;
  place: Place;
  /** The match just finished moved the reader up. */
  promoted: boolean;
}

const NOTHING: MatchRecord = {
  stats: { played: 0, wins: 0, losses: 0, draws: 0, streak: 0 },
  place: placeOf(0),
  promoted: false,
};

/** The reader's matches against the computer, and the way to add the one just finished. */
export function useMatchRecord(slug: MatchSlug): [MatchRecord, (result: MatchOutcome) => void] {
  const [record, setRecord] = useState(NOTHING);

  useEffect(() => {
    setRecord({ stats: readStats(slug), place: placeOf(totalWins()), promoted: false });
  }, [slug]);

  const finish = useCallback(
    (result: MatchOutcome) => {
      const before = placeOf(totalWins()).step;
      const stats = recordMatch(slug, result);
      const place = placeOf(totalWins());
      setRecord({ stats, place, promoted: place.step > before });
    },
    [slug],
  );
  return [record, finish];
}
