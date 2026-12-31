import React, { useEffect, type CSSProperties } from 'react';
import { playSound } from '../../_lib/gameSounds';

/** How many pieces fall. */
const PIECES = 26;

/** Multiples of an irrational step: evenly spread, and the same on every render. Two steps must not add up to 1, or the pieces fall in a line. */
const spread = (index: number, step: number): number => (index * step) % 1;

/** Across the table, but for the middle, where the words are. */
const beside = (at: number): number => (at < 0.5 ? at * 0.3 : 1 - (1 - at) * 0.3);

interface WinBurstProps {
  /** What falls: the pieces take turns through these. */
  marks: React.ReactNode[];
}

/** A win: its tune, and the game's own pieces falling down its sides once. Nothing falls when motion is off. */
export default function WinBurst({ marks }: WinBurstProps): React.ReactElement {
  useEffect(() => playSound('win'), []);
  return (
    <div className="sz-burst" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => (
        <span
          key={i}
          className="sz-burst__piece"
          style={
            {
              '--x': beside(spread(i, 0.7549)),
              '--late': spread(i, 0.5698),
              '--size': 0.6 + spread(i, 0.618) * 0.9,
              '--turn': spread(i, 0.4142) - 0.5,
            } as CSSProperties
          }
        >
          {marks[i % marks.length]}
        </span>
      ))}
    </div>
  );
}
