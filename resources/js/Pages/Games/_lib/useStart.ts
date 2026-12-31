import { useEffect, useLayoutEffect, useState } from 'react';
import { hasSeenGuide, markGuideSeen, readLevel, writeLevel, type Level } from './levels';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface Start {
  /** The guide lies over the game: the first time on this device. */
  open: boolean;
  /** Nobody plays yet: the page is still loading, or the guide is open. The computer waits for it. */
  held: boolean;
  level: Level;
  setLevel: (level: Level) => void;
  /** The guide has been read. */
  begin: () => void;
}

/**
 * How a game begins: with its guide on the first visit, and at the level this device chose last.
 * A game that is played in more than one way names the `guide` of the one that is open,
 * and null while it does not know yet.
 */
export function useStart(slug: string, guide: string | null = slug): Start {
  // What the device remembers is read once the page is there, before it is painted: the server cannot know it.
  const [stage, setStage] = useState<'loading' | 'guide' | 'playing'>('loading');
  const [level, setLevel] = useState<Level>('medium');
  useIsoLayoutEffect(() => setLevel(readLevel(slug)), [slug]);
  // A guide that is open stays open while the reader looks at the other ways to play.
  useIsoLayoutEffect(() => {
    if (guide !== null) setStage((now) => (now !== 'guide' && hasSeenGuide(guide) ? 'playing' : 'guide'));
  }, [guide]);

  return {
    open: stage === 'guide',
    held: stage !== 'playing',
    level,
    setLevel: (next) => {
      writeLevel(slug, next);
      setLevel(next);
    },
    begin: () => {
      if (guide !== null) markGuideSeen(guide);
      setStage('playing');
    },
  };
}
