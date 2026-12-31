import React, { type CSSProperties } from 'react';

/** The pips of each face, on a three by three grid. */
const PIPS: Record<number, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
/** How the cube stands so a face looks at the reader: turns around x and y, in quarters. */
const FACING: Record<number, readonly [number, number]> = { 1: [0, 0], 2: [0, -1], 3: [-1, 0], 4: [1, 0], 5: [0, 1], 6: [0, 2] };

interface DieProps {
  value: number;
  /** How many times it has been thrown: every throw turns it over a few times more. */
  throws: number;
}

/** A die with six faces that rolls to a stop on `value`. */
export default function Die({ value, throws }: DieProps): React.ReactElement {
  const [x, y] = FACING[value];
  return (
    <span className="sz-cube" style={{ '--rx': `${x * 90 + throws * 720}deg`, '--ry': `${y * 90 + throws * 360}deg` } as CSSProperties} aria-hidden="true">
      <span className="sz-cube__body">
        {[1, 2, 3, 4, 5, 6].map((face) => (
          <span key={face} className={`sz-cube__face sz-cube__face--${face}`}>
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} className={PIPS[face].includes(i) ? 'sz-cube__pip' : undefined} />
            ))}
          </span>
        ))}
      </span>
    </span>
  );
}
