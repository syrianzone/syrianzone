import React, { memo } from 'react';
import { gridOf, isSafe, type Square } from '../../_lib/barsis';
import { CLOTH, HEM, clothBox, type Box } from '../../_lib/racePlan';
import { pieceColour } from './RacePiece';

const ARMS = [0, 1, 2, 3];
const SQUARES: { square: Square; box: Box }[] = ARMS.flatMap((arm) =>
  [0, 1, 2].flatMap((column) =>
    Array.from({ length: 8 }, (_, row) => {
      const square: Square = [arm, column, row];
      return { square, box: clothBox(...gridOf(square)) };
    }),
  ),
);

/** The two edges of the cross's middle, along each axis. */
const LEFT = HEM + 8;
const RIGHT = CLOTH.w - LEFT;
const TOP = HEM + 8;
const BOTTOM = CLOTH.h - TOP;

/** The outline of the cross, `by` inside its edge. */
function cross(by: number): string {
  const [l, r, t, b] = [LEFT + by, RIGHT - by, TOP + by, BOTTOM - by];
  const [x0, x1, y0, y1] = [HEM + by, CLOTH.w - HEM - by, HEM + by, CLOTH.h - HEM - by];
  return `M${l} ${y0}H${r}V${t}H${x1}V${b}H${r}V${y1}H${l}V${b}H${x0}V${t}H${l}Z`;
}

/** Threads hanging from the end of each arm. */
const FRINGE = (() => {
  const threads = (from: number, to: number): number[] => Array.from({ length: Math.round((to - from) / 0.3) }, (_, i) => from + 0.15 + i * 0.3);
  const across = threads(LEFT, RIGHT).map((x) => `M${x} ${HEM}V0.05M${x} ${CLOTH.h - HEM}V${CLOTH.h - 0.05}`);
  const down = threads(TOP, BOTTOM).map((y) => `M${HEM} ${y}H0.05M${CLOTH.w - HEM} ${y}H${CLOTH.w - 0.05}`);
  return [...across, ...down].join('');
})();

/** A diamond in the middle of a box. */
const diamond = ({ x, y, w, h }: Box, size: number): string => {
  const [cx, cy, a, b] = [x + w / 2, y + h / 2, (w * size) / 2, (h * size) / 2];
  return `M${cx - a} ${cy}L${cx} ${cy - b}L${cx + a} ${cy}L${cx} ${cy + b}Z`;
};

/** The شيرة mark: two rows of stitches crossing. */
const cross2 = ({ x, y, w, h }: Box): string => {
  const [l, r, t, b] = [x + w * 0.2, x + w * 0.8, y + h * 0.2, y + h * 0.8];
  return `M${l} ${t}L${r} ${b}M${r} ${t}L${l} ${b}`;
};

interface BarsisClothProps {
  /** The viewer's arm, which is drawn at the bottom. */
  mine: number;
  /** The arms somebody plays from. */
  played: number[];
}

/**
 * The cloth of «برسيس»: a cross of pomegranate wool, its squares in
 * needlework, the eight شيرة squares in white, and down the middle of each arm
 * a row in the colour of whoever plays from it. It stretches with the screen;
 * the star of the kitchen does not.
 */
function BarsisCloth({ mine, played }: BarsisClothProps): React.ReactElement {
  return (
    <div className="sz-cloth" aria-hidden="true">
      <svg className="sz-cloth__wool" viewBox={`0 0 ${CLOTH.w} ${CLOTH.h}`} preserveAspectRatio="none">
        <defs>
          <pattern id="sz-weave" width="0.36" height="0.36" patternUnits="userSpaceOnUse">
            <path d="M0 0.09H0.36M0 0.27H0.36" stroke="#000" strokeOpacity="0.1" strokeWidth="0.06" />
            <path d="M0.09 0V0.36M0.27 0V0.36" stroke="#fff" strokeOpacity="0.07" strokeWidth="0.05" />
          </pattern>
        </defs>
        <path d={FRINGE} className="sz-cloth__fringe" />
        <path d={cross(0)} className="sz-cloth__base" />
        {SQUARES.map(({ square, box: { x, y, w, h } }) => {
          const [arm, column, row] = square;
          const look = (arm + mine) % 4;
          const own = column === 1 && played.includes(look);
          return (
            <rect
              key={square.join()}
              x={x + 0.07}
              y={y + 0.07}
              width={w - 0.14}
              height={h - 0.14}
              rx="0.1"
              className={isSafe(square) ? 'sz-cloth__safe' : (column + row) % 2 === 0 ? 'sz-cloth__square' : 'sz-cloth__square sz-cloth__square--dark'}
              style={own ? { fill: pieceColour('barsis', look), fillOpacity: 0.34 } : undefined}
            />
          );
        })}
        <path d={cross(0)} fill="url(#sz-weave)" />
        <path d={SQUARES.filter(({ square }) => square[1] === 1).map(({ box }) => diamond(box, 0.5)).join('')} className="sz-cloth__knot" />
        <path d={SQUARES.filter(({ square }) => isSafe(square)).map(({ box }) => cross2(box)).join('')} className="sz-cloth__stitch" />
        <path d={cross(0)} className="sz-cloth__edge" />
      </svg>
      <svg className="sz-cloth__star" viewBox="-10 -10 20 20">
        <path d="M-7-7H7V7H-7Z" />
        <path d="M-7-7H7V7H-7Z" transform="rotate(45)" />
        <path className="sz-cloth__thread" d="M-5-5H5V5H-5Z" />
        <path className="sz-cloth__thread" d="M-5-5H5V5H-5Z" transform="rotate(45)" />
        <circle className="sz-cloth__thread" r="2.4" />
      </svg>
    </div>
  );
}

export default memo(BarsisCloth, (a, b) => a.mine === b.mine && a.played.join() === b.played.join());
