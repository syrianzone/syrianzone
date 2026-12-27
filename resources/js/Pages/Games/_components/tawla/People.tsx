import React from 'react';
import { cn } from '@/Lib/utils';
import type { Advice } from '../../_lib/tawla/advice';
import type { Side } from '../../_lib/tawla/board';
import { turnName } from '../../_lib/tawla/names';
import { WATCHER_NAMES, type Speaker } from '../../_lib/tawla/talk';
import type { Said } from '../../_lib/tawla/useTalk';
import { Portrait, type AnyMood } from '../table/Face';
import { LOOKS, type Look } from '../table/looks';
import { WATCHER_LOOKS } from './watchers';

/** Somebody at the café, down to the shoulders. */
export function Person({ look, mood = 'calm' }: { look: Look; mood?: AnyMood }): React.ReactElement {
  return (
    <svg className={`sz-face sz-face--${mood}`} viewBox="5 3.4 38 44" overflow="visible" aria-hidden="true">
      <Portrait look={look} mood={mood} wide />
    </svg>
  );
}

interface PeopleProps {
  /** The portrait across the board; null between two friends. */
  face: number | null;
  mood: AnyMood;
  said: Said | null;
  /** Whose turn it is, and what each of the two watchers would play: a tap plays it. */
  side: Side;
  advice: Advice | null;
  onHeed: (who: Side) => void;
}

/** Everybody around the board but the reader, and what one of them says. */
export function People({ face, mood, said, side, advice, onHeed }: PeopleProps): React.ReactElement {
  const talks = (who: Speaker): string | false => said?.who === who && 'sz-tawla__person--talks';
  const watcher = (who: Side): React.ReactElement => {
    const seat = cn('sz-tawla__person', who === 0 ? 'sz-tawla__person--first' : 'sz-tawla__person--second', talks(who));
    if (!advice)
      return (
        <span className={seat} aria-hidden="true">
          <Person look={WATCHER_LOOKS[who]} />
        </span>
      );
    return (
      <button
        type="button"
        className={cn(seat, 'sz-tawla__person--points', `sz-tawla__person--way-${who}`)}
        aria-label={`رأي ${WATCHER_NAMES[who]}: ${turnName(advice[who].moves, side)}`}
        onClick={() => onHeed(who)}
      >
        <Person look={WATCHER_LOOKS[who]} mood="happy" />
      </button>
    );
  };
  return (
    <div className="sz-tawla__people">
      {watcher(0)}
      {face !== null && (
        <span className={cn('sz-tawla__person sz-tawla__person--rival', talks('rival'))} aria-hidden="true">
          <Person look={LOOKS[face]} mood={mood} />
        </span>
      )}
      {watcher(1)}
      {said && (
        <p key={said.key} className={`sz-tawla__said sz-tawla__said--${said.who}`} aria-hidden="true">
          {said.text}
        </p>
      )}
    </div>
  );
}
