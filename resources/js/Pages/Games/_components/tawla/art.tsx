import React, { memo, useId } from 'react';
import type { Side } from '../../_lib/tawla/board';
import { DRAWER, FRAME, GAP, HEIGHT, MIDDLE, REACH, WIDTH, isBelow, leftOf } from './geometry';

// The board and what is played on it: walnut, rosewood, bone and mother of pearl, as they are laid in Damascus.

const WOOD = { walnut: '#5d3219', deep: '#2e160b', rose: '#8d3b26', maple: '#e6cb9c', bone: '#f7ecd6', pearl: '#e4f1ea', brass: '#d9a441' };

const round = (value: number): number => Math.round(value * 100) / 100;

/** The star of two squares, one turned on the other. */
export function star(x: number, y: number, radius: number, inner = 0.765, points = 8): string {
  const corners = Array.from({ length: points * 2 }, (_, i) => {
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const far = i % 2 ? radius * inner : radius;
    return `${round(x + far * Math.cos(angle))} ${round(y + far * Math.sin(angle))}`;
  });
  return `M${corners.join('L')}z`;
}

/** Mosaic of small stars, `size` wide each. */
function Mosaic({ id, size }: { id: string; size: number }): React.ReactElement {
  return (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse" viewBox="0 0 24 24">
      <path fill={WOOD.deep} d="M0 0h24v24H0z" />
      <path fill={WOOD.bone} d="M0 0h7L0 7zM24 0v7l-7-7zM24 24h-7l7-7zM0 24v-7l7 7z" />
      <path fill={WOOD.rose} d="M12 0l4 4-4 4-4-4zM12 16l4 4-4 4-4-4zM0 12l4-4 4 4-4 4zM16 12l4-4 4 4-4 4z" />
      <path fill={WOOD.bone} d={star(12, 12, 6.2)} />
      <path fill="#2b8a83" d="M12 9l3 3-3 3-3-3z" />
    </pattern>
  );
}

const W = WIDTH * 100;
const H = HEIGHT * 100;
const EDGE = FRAME * 100;
const SLOT = DRAWER * 100;
const TALL = REACH * 100;
const TOP = EDGE + SLOT;
const HALVES = [EDGE, EDGE + 600 + GAP * 100];

/** A long triangle of inlaid wood, with a thinner one in it and a stone at its end. */
function Inlay({ point }: { point: number }): React.ReactElement {
  const x = leftOf(point) * 100;
  const below = isBelow(point);
  const y = (up: number): number => round(below ? H - TOP - up : TOP + up);
  const light = point % 2 === 0;
  const long = TALL - 26;
  return (
    <>
      <path fill={light ? WOOD.maple : WOOD.rose} stroke={light ? WOOD.deep : WOOD.maple} strokeWidth="3" d={`M${x + 6} ${y(0)}L${x + 50} ${y(long)}L${x + 94} ${y(0)}z`} />
      <path fill="none" stroke={light ? WOOD.rose : WOOD.bone} strokeWidth="4" strokeOpacity=".75" d={`M${x + 26} ${y(6)}L${x + 50} ${y(long - 120)}L${x + 74} ${y(6)}`} />
      <path fill={WOOD.pearl} stroke={WOOD.deep} strokeWidth="3" d={`M${x + 50} ${y(long + 16)}l9 ${below ? 14 : -14}l-9 ${below ? 14 : -14}l-9 ${below ? -14 : 14}z`} />
    </>
  );
}

const POINTS = Array.from({ length: 24 }, (_, i) => i + 1);

/** The open box. */
export const BoardArt = memo(function BoardArt(): React.ReactElement {
  const id = useId();
  return (
    <svg className="sz-tawla__art" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <Mosaic id={`${id}m`} size={26} />
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a4424" />
          <stop offset=".5" stopColor={WOOD.walnut} />
          <stop offset="1" stopColor="#4a2612" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} rx="22" fill={WOOD.deep} />
      <rect x="3" y="3" width={W - 6} height={H - 6} rx="20" fill={`url(#${id}m)`} />
      {HALVES.map((x) => (
        <g key={x}>
          <rect x={x} y={EDGE} width="600" height={H - EDGE * 2} fill={`url(#${id}w)`} />
          <path
            fill="none"
            stroke="#3b1c0c"
            strokeOpacity=".35"
            strokeWidth="3"
            d={[0.12, 0.3, 0.44, 0.61, 0.78, 0.9].map((at, i) => `M${x} ${round(TOP + (H - TOP * 2) * at)}q150 ${i % 2 ? 24 : -22} 300 0t300 ${i % 2 ? 10 : -8}`).join('')}
          />
          {[EDGE, H - EDGE - SLOT].map((y) => (
            <rect key={y} x={x} y={y} width="600" height={SLOT} fill="#241007" stroke={WOOD.brass} strokeWidth="3" strokeOpacity=".7" />
          ))}
          <g stroke={WOOD.deep} strokeWidth="3" strokeLinejoin="round">
            <path fill={WOOD.maple} d={star(x + 300, H / 2, 128)} />
            <path fill={WOOD.rose} d={star(x + 300, H / 2, 104)} />
            <path fill={WOOD.pearl} d={star(x + 300, H / 2, 78)} />
            <path fill="#2b8a83" d={star(x + 300, H / 2, 50, 0.5)} />
            <path fill={WOOD.brass} d={star(x + 300, H / 2, 20)} />
          </g>
        </g>
      ))}
      {POINTS.map((point) => (
        <Inlay key={point} point={point} />
      ))}
      <path fill="none" stroke="#fff" strokeOpacity=".12" strokeWidth="3" d={`M${EDGE} ${H - EDGE}V${EDGE}H${W - EDGE}`} />
      {[H / 2 - MIDDLE * 80, H / 2 + MIDDLE * 80].map((y) => (
        <rect key={y} x={W / 2 - 20} y={y - 24} width="40" height="48" rx="7" fill={WOOD.brass} stroke={WOOD.deep} strokeWidth="4" />
      ))}
    </svg>
  );
});

const FACES = [
  { side: '#b98d55', face: '#f8edd4', ring: '#d3ab6d', star: '#23847c', stone: '#d9a441' },
  { side: '#0d0607', face: '#2b1719', ring: '#a5606a', star: '#e4f1ea', stone: '#d9a441' },
] as const;

/** One of the thirty: bone for the reader, ebony for whoever sits across. */
export const Checker = memo(function Checker({ side }: { side: Side }): React.ReactElement {
  const { side: edge, face, ring, star: inlay, stone } = FACES[side];
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <ellipse cx="53" cy="56" rx="45" ry="43" fill="#1a0903" opacity=".4" />
      <circle cx="50" cy="51" r="45" fill={edge} />
      <circle cx="50" cy="47" r="44" fill={face} stroke={edge} strokeWidth="2" />
      <circle cx="50" cy="47" r="35" fill="none" stroke={ring} strokeWidth="4" />
      <path fill={inlay} d={star(50, 47, 24)} />
      <path fill={face} d={star(50, 47, 14)} />
      <circle cx="50" cy="47" r="5" fill={stone} />
      <path fill="none" stroke="#fff" strokeOpacity={side === 0 ? 0.9 : 0.35} strokeWidth="4" strokeLinecap="round" d="M20 30a34 34 0 0 1 22-15" />
    </svg>
  );
});

/** The box, shut: what stands on the table before anybody plays. */
export function ClosedBox(): React.ReactElement {
  const id = useId();
  const size = 30;
  return (
    <svg viewBox="0 0 640 400" aria-hidden="true">
      <defs>
        <Mosaic id={`${id}m`} size={size} />
      </defs>
      <ellipse cx="320" cy="376" rx="300" ry="20" fill="#12050a" opacity=".45" />
      <path fill="#241007" d="M28 330h584v26a14 14 0 0 1-14 14H42a14 14 0 0 1-14-14z" />
      <path fill={`url(#${id}m)`} d="M34 336h572v24H34z" />
      <rect x="28" y="20" width="584" height="318" rx="14" fill="#3d1d0d" />
      <rect x="36" y="28" width="568" height="302" rx="9" fill={`url(#${id}m)`} />
      <rect x="66" y="58" width="508" height="242" fill={WOOD.walnut} stroke={WOOD.brass} strokeWidth="4" />
      <path fill={WOOD.maple} stroke={WOOD.deep} strokeWidth="3" d="M66 58h70l-70 70zM574 58v70l-70-70zM574 300h-70l70-70zM66 300v-70l70 70z" />
      <path fill={WOOD.rose} d="M74 66h38l-38 38zM566 66v38l-38-38zM566 292h-38l38-38zM74 292v-38l38 38z" />
      {[164, 476].map((x) => (
        <g key={x} stroke={WOOD.deep} strokeWidth="2.5">
          <path fill={WOOD.maple} d={star(x, 179, 56)} />
          <path fill={WOOD.rose} d={star(x, 179, 43)} />
          <path fill={WOOD.pearl} d={star(x, 179, 28)} />
          <path fill={WOOD.brass} d={star(x, 179, 12)} />
        </g>
      ))}
      <g stroke={WOOD.deep} strokeWidth="3">
        <path fill={WOOD.bone} d={star(320, 179, 116)} />
        <path fill={WOOD.rose} d={star(320, 179, 98)} />
        <path fill={WOOD.maple} d={star(320, 179, 80)} />
        <path fill="#2b8a83" d={star(320, 179, 62)} />
        <path fill={WOOD.pearl} d={star(320, 179, 43)} />
        <path fill={WOOD.rose} d={star(320, 179, 25, 0.5)} />
        <path fill={WOOD.brass} d={star(320, 179, 10)} />
      </g>
      <path fill="#fff" opacity=".1" d="M36 28h568L380 330H200z" />
      <rect x="292" y="318" width="56" height="34" rx="7" fill={WOOD.brass} stroke={WOOD.deep} strokeWidth="4" />
      <circle cx="320" cy="335" r="6" fill={WOOD.deep} />
    </svg>
  );
}

const PIPS: Record<number, readonly [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

/** One face of a die of bone. */
export function DieFace({ value }: { value: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <rect x="1" y="1" width="98" height="98" rx="19" fill="#fbf3e0" stroke="#c9a874" strokeWidth="3" />
      {PIPS[value].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r={value === 1 ? 14 : 9.5} fill={value === 1 ? '#b3261e' : '#2b1719'} />
      ))}
    </svg>
  );
}
