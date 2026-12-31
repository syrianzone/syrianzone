import React from 'react';
import { TARNEEB_HAND } from '../../_lib/tarneeb';
import './trick-track.css';

interface TrickTrackProps {
  /** Tricks filling from the start of the line, in the lamp's colour, and from its end. */
  ours: number;
  theirs: number;
  /** The bid, standing where whoever made it has to reach. */
  flag: { value: number; ours: boolean; mark?: React.ReactNode } | null;
}

/** The thirteen tricks of a round between two sides. */
export default function TrickTrack({ ours, theirs, flag }: TrickTrackProps): React.ReactElement {
  return (
    <div className="sz-bar__track" aria-hidden="true">
      {Array.from({ length: TARNEEB_HAND }, (_, i) => (
        <span
          key={i}
          className={`sz-bar__trick ${
            i < ours ? 'sz-bar__trick--ours' : i >= TARNEEB_HAND - theirs ? 'sz-bar__trick--theirs' : ''
          }`}
        />
      ))}
      {flag && (
        <span
          key={`${flag.value}${flag.mark ? 'marked' : ''}`}
          className={`sz-bar__flag ${flag.ours ? 'sz-bar__flag--ours' : ''}`}
          style={{ [flag.ours ? 'insetInlineStart' : 'insetInlineEnd']: `${(flag.value / TARNEEB_HAND) * 100}%` }}
        >
          {flag.value}
          {flag.mark}
        </span>
      )}
    </div>
  );
}
