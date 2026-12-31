import React from 'react';
import type { Colour } from '../../_lib/chess';

/** The frame's width, in squares of the board; the whole box is 8 squares and two of these. */
const FRAME = 0.42;
const BOX = 8 + FRAME * 2;

const WOOD = 'hsl(14 48% 19%)';
const LINE = 'hsl(38 52% 60%)';
const PEARL = 'hsl(174 32% 88%)';
const BONE = 'hsl(36 48% 68%)';

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** Rhombi along one side of the box, at these places of every square, in quarters. */
function rhombi(places: readonly number[]): string {
  const [w, h, y] = [0.115, 0.095, FRAME / 2];
  const all = Array.from({ length: 8 }, (_, square) => places.map((place) => square + 0.125 + place * 0.25)).flat();
  return all.map((x) => `M${round(FRAME + x - w)} ${y}l${w} ${-h}l${w} ${h}l${-w} ${h}z`).join('');
}

/** A side of the box, pearl and bone in turn: whole, or with room for a letter at the middle of every square. */
const WHOLE = { pearl: rhombi([0, 2]), bone: rhombi([1, 3]) };
const LETTERED = { pearl: rhombi([0]), bone: rhombi([3]) };
const SIDES = [
  { turn: 0, side: WHOLE },
  { turn: 90, side: WHOLE },
  { turn: 180, side: LETTERED },
  { turn: 270, side: LETTERED },
];

const FILES = 'abcdefgh';
const RANKS = '87654321';
const flipped = (names: string): string => [...names].reverse().join('');

/** The star of the Damascene workshops: two squares, one turned. */
const STAR = Array.from({ length: 16 }, (_, i) => {
  const [angle, r] = [(i * Math.PI) / 8, i % 2 ? 0.118 : 0.165];
  return `${round(FRAME / 2 + r * Math.sin(angle))} ${round(FRAME / 2 - r * Math.cos(angle))}`;
}).join('L');

/** The box around the chess board: dark walnut, inlaid with pearl and bone, the names of the squares along two sides. */
export default function MosaicFrame({ orientation }: { orientation: Colour }): React.ReactElement {
  const [files, ranks] = orientation === 'w' ? [FILES, RANKS] : [flipped(FILES), flipped(RANKS)];
  return (
    <svg className="sz-chess-frame__wood" viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden="true">
      <rect width={BOX} height={BOX} rx="0.16" fill={WOOD} />
      <rect x="0.045" y="0.045" width={BOX - 0.09} height={BOX - 0.09} rx="0.12" fill="none" stroke={LINE} strokeWidth="0.022" />
      <rect x={FRAME - 0.045} y={FRAME - 0.045} width="8.09" height="8.09" fill="none" stroke={LINE} strokeWidth="0.05" />
      {SIDES.map(({ turn, side }) => (
        <g key={turn} transform={`rotate(${turn} ${BOX / 2} ${BOX / 2})`}>
          <path d={side.pearl} fill={PEARL} />
          <path d={side.bone} fill={BONE} />
          <path d={`M${STAR}Z`} fill={PEARL} />
          <circle cx={FRAME / 2} cy={FRAME / 2} r="0.052" fill={WOOD} />
        </g>
      ))}
      <g className="sz-chess-frame__names" fill={PEARL}>
        {Array.from({ length: 8 }, (_, i) => (
          <React.Fragment key={i}>
            <text x={FRAME + i + 0.5} y={BOX - FRAME / 2}>
              {files[i]}
            </text>
            <text x={FRAME / 2} y={FRAME + i + 0.5}>
              {ranks[i]}
            </text>
          </React.Fragment>
        ))}
      </g>
    </svg>
  );
}
