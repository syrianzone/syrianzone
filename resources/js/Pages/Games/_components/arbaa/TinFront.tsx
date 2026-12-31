import React from 'react';
import { COLS, ROWS } from '../../_lib/arbaa';

/** The drawing's units: ten to a column, with a rim around the windows and a lip under them for the numbers. */
const PITCH = 10;
const RIM = 2.5;
const LIP = 6;
const RADIUS = 4.05;
const WIDTH = COLS * PITCH;
const HEIGHT = ROWS * PITCH;

const each = (cols: number, rows: number, draw: (x: number, y: number) => string): string =>
  Array.from({ length: cols * rows }, (_, i) => draw((i % cols) * PITCH, Math.floor(i / cols) * PITCH)).join('');

const WINDOWS = each(COLS, ROWS, (x, y) => `M${x + 5 - RADIUS} ${y + 5}a${RADIUS} ${RADIUS} 0 1 0 ${2 * RADIUS} 0a${RADIUS} ${RADIUS} 0 1 0 ${-2 * RADIUS} 0z`);
/** The upper edge of every window, where the light catches it. */
const GLINTS = each(COLS, ROWS, (x, y) => `M${x + 2.1} ${y + 7.9}a4.1 4.1 0 0 0 5.8 0`);
/** An eight-pointed star pressed into the tin where four windows meet. */
const STARS = each(COLS - 1, ROWS - 1, (x, y) => `M${x + 10} ${y + 8.7}l.4 .9l.9 .4l-.9 .4l-.4 .9l-.4 -.9l-.9 -.4l.9 -.4z`);
const PLATE = `M${-RIM + 3} ${-RIM}H${WIDTH + RIM - 3}a3 3 0 0 1 3 3V${HEIGHT + LIP - 3}a3 3 0 0 1 -3 3H${-RIM + 3}a3 3 0 0 1 -3 -3V${-RIM + 3}a3 3 0 0 1 3 -3z`;

/** The front of the sweets tin: a pressed plate with a window for every cell. */
export default function TinFront(): React.ReactElement {
  return (
    <svg className="sz-tin__front" viewBox={`${-RIM} ${-RIM} ${WIDTH + 2 * RIM} ${HEIGHT + RIM + LIP}`} aria-hidden="true">
      <path className="sz-tin__plate" fillRule="evenodd" d={PLATE + WINDOWS} />
      <path className="sz-tin__edge" d={WINDOWS} />
      <path className="sz-tin__glint" d={GLINTS} />
      <path className="sz-tin__star" d={STARS} />
      <rect className="sz-tin__rim" x={-RIM + 0.9} y={-RIM + 0.9} width={WIDTH + 2 * RIM - 1.8} height={HEIGHT + RIM + LIP - 1.8} rx="2.2" />
    </svg>
  );
}
