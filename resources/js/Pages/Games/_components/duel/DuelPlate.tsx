import React from 'react';
import { cn } from '@/Lib/utils';
import type { Says } from '../../_lib/useBanter';
import Face, { type Mood } from '../table/Face';
import './duel.css';

interface DuelPlateProps {
  /** The reader's side of the table, or the one across it. */
  side: 'near' | 'far';
  name: React.ReactNode;
  /** Under the name, online: a rating. */
  note?: React.ReactNode;
  /** What this side plays with. */
  mark: React.ReactNode;
  /** A computer player's portrait. */
  face?: number;
  mood?: Mood;
  turn: boolean;
  /** Online: how much of the turn is left, 1 to 0. */
  fuse?: number;
  /** Online: the time this side has left, and whether it is nearly out. */
  clock?: string | null;
  low?: boolean;
  /** Online: names the side, for the reaction that lands on its portrait. */
  seat?: string;
  says?: Says;
}

/** One of two players facing each other: who they are, what they play with, and whose turn it is. */
export default function DuelPlate({ side, name, note, mark, face, mood = 'calm', turn, fuse, clock, low, seat, says }: DuelPlateProps): React.ReactElement {
  return (
    <div data-seat={seat} className={cn('sz-duel', `sz-duel--${side}`, turn && 'sz-duel--turn', says && 'sz-duel--says')}>
      <span className="sz-duel__face" aria-hidden="true">
        {face === undefined ? mark : <Face seat={face} mood={mood} />}
      </span>
      {turn && fuse !== undefined && (
        <svg className="sz-duel__fuse" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="16.6" pathLength="1" style={{ strokeDashoffset: 1 - Math.min(1, fuse) }} />
        </svg>
      )}
      <span className="sz-duel__words">
        <span className="sz-duel__name">
          {name}
          {turn && <span className="sr-only">، الدور هنا</span>}
        </span>
        {note && <span className="sz-duel__note">{note}</span>}
      </span>
      {clock && (
        <span dir="ltr" className={cn('sz-duel__clock', low && 'sz-duel__clock--low')} aria-label={`الوقت المتبقي ${clock}`}>
          {clock}
        </span>
      )}
      {face !== undefined && (
        <span className="sz-duel__mark" aria-hidden="true">
          {mark}
        </span>
      )}
      {says && (
        <span key={says.key} className="sz-duel__says" aria-hidden="true" style={{ animationDuration: `${says.ms}ms` }}>
          {says.text}
        </span>
      )}
    </div>
  );
}
