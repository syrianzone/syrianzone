import React, { memo } from 'react';
import type { Note as Lira } from '../../_lib/microbus/money';
import { SIGN_FONT } from '../../_lib/microbus/signs';
import { NAVY } from '../table/looks';

// The new Syrian notes as cartoons: each keeps its real colour, plant, animal, star window and silver thread.

const INKS: Record<Lira, { ink: string; dark: string; mid: string; pale: string }> = {
  10: { ink: '#8e1f45', dark: '#c9527a', mid: '#f3a9bf', pale: '#fde6ec' },
  25: { ink: '#22307f', dark: '#4457b8', mid: '#a3b0ec', pale: '#e4e9fd' },
  50: { ink: '#8f3f06', dark: '#e88422', mid: '#ffc98a', pale: '#fff1dd' },
  100: { ink: '#4b2a78', dark: '#8566b8', mid: '#c9b6e6', pale: '#efe8fa' },
  200: { ink: '#1f5a24', dark: '#4f9c3c', mid: '#b4dc94', pale: '#edf8e2' },
  500: { ink: '#76500a', dark: '#cf9a2a', mid: '#f4d68a', pale: '#fdf4dc' },
};

/** `n` points of a circle, by their turn from the right. */
const around = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => (i / n) * 360 + from);
const on = (turn: number, r: number): { x: number; y: number } => {
  const angle = (turn * Math.PI) / 180;
  return { x: Math.round(Math.cos(angle) * r * 10) / 10, y: Math.round(Math.sin(angle) * r * 10) / 10 };
};
/** The eight-pointed star of two squares. */
const star = (x: number, y: number, r: number, deep = 0.77): string =>
  `M${around(16, -90).map((turn, i) => {
    const at = on(turn, i % 2 ? r * deep : r);
    return `${(x + at.x).toFixed(1)} ${(y + at.y).toFixed(1)}`;
  }).join('L')}z`;
const LATTICE = [0, 1, 2, 3].flatMap((row) => [0, 1, 2].map((i) => star(101 + i * 12, 11 + row * 13, 6.2, 0.72))).join('');

// ---- Plants, in a box 52 wide and 54 high ------------------------------------------------------

interface LeafProps {
  at: [x: number, y: number];
  turn: number;
  size?: number;
  fill: string;
}
function Leaf({ at: [x, y], turn, size = 1, fill }: LeafProps): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
      <path fill={fill} d="M0 0C3-8 12-10 19-6 14 2 6 5 0 0z" />
      <path fill="none" strokeWidth="1" opacity=".55" d="M2-1c5-3 9-4 14-5" />
    </g>
  );
}

function Grapes({ x, y, rows, fill }: { x: number; y: number; rows: number[]; fill: string }): React.ReactElement {
  return (
    <g fill={fill}>
      {rows.flatMap((n, row) => Array.from({ length: n }, (_, i) => <circle key={`${row}-${i}`} cx={x + (i - (n - 1) / 2) * 5.2} cy={y + row * 4.6} r="3.3" />))}
    </g>
  );
}

function Cotton({ x, y, size }: { x: number; y: number; size: number }): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path fill="#6b4c93" d="M-9 2C-7 13 7 13 9 2L4 7 0 2-4 7z" />
      <g fill="#fff">
        <circle cx="-5.5" cy="1" r="6" />
        <circle cx="5.5" cy="1" r="6" />
        <circle cx="0" cy="-5.5" r="6.5" />
      </g>
      <path fill="#fff" stroke="none" d="M-6-1h12v5H-6z" />
    </g>
  );
}

function Wheat({ turn, long }: { turn: number; long: number }): React.ReactElement {
  return (
    <g transform={`translate(26 52) rotate(${turn})`}>
      <path fill="none" strokeWidth="2" d={`M0 0v-${long}`} />
      {[20, 14, 8, 2, -4].map((down) => (
        <path key={down} fill="#f7c948" d={`M0 ${down - long}c-8 0-9-6-8-10 5 0 8 4 8 10zM0 ${down - long}c8 0 9-6 8-10-5 0-8 4-8 10z`} />
      ))}
      <path fill="#ffdf7a" d={`M0 ${-long - 5}c-4-4-3-9 0-13 3 4 4 9 0 13z`} />
    </g>
  );
}

/** A rose, a mulberry, oranges, cotton, olives and wheat. */
const PLANTS: Record<Lira, React.ReactElement> = {
  10: (
    <>
      <Leaf at={[34, 34]} turn={38} size={1.15} fill="#7e3a56" />
      <Leaf at={[16, 36]} turn={128} size={1.05} fill="#7e3a56" />
      <Leaf at={[36, 16]} turn={-30} size={0.95} fill="#7e3a56" />
      <g fill="#ffd9e3">{around(6).map((turn) => <circle key={turn} cx={26 + on(turn, 9).x} cy={24 + on(turn, 9).y} r="8.6" />)}</g>
      <g fill="#ffb3c8">{around(5, 20).map((turn) => <circle key={turn} cx={26 + on(turn, 5).x} cy={24 + on(turn, 5).y} r="6" />)}</g>
      <circle cx="26" cy="24" r="6" fill="#f47e9f" />
      <path fill="none" d="M26 21c4-1 5 5 1 6s-6-4-2-7" />
    </>
  ),
  25: (
    <>
      <path fill="none" strokeWidth="2.4" d="M6 14C18 13 30 9 46 3" />
      <Leaf at={[20, 12]} turn={200} fill="#5b6cc4" />
      <Leaf at={[38, 8]} turn={48} size={1.1} fill="#5b6cc4" />
      <path fill="none" strokeWidth="1.8" d="M17 13v8M33 9v9" />
      <Grapes x={17} y={25} rows={[2, 3, 3, 3, 2, 1]} fill="#2a2f6b" />
      <Grapes x={35} y={21} rows={[2, 3, 3, 3, 2]} fill="#3d3a86" />
      <path fill="#fff" stroke="none" opacity=".75" d="M12.5 28.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM18 33a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM30.5 24.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0zM36 29a1 1 0 1 0 2 0 1 1 0 1 0-2 0z" />
    </>
  ),
  50: (
    <>
      <Leaf at={[26, 12]} turn={-10} size={1.1} fill="#d9792a" />
      <Leaf at={[22, 12]} turn={190} fill="#d9792a" />
      <Leaf at={[42, 26]} turn={40} size={0.8} fill="#d9792a" />
      <path fill="none" strokeWidth="2.2" d="M25 4c0 3 0 5-1 8" />
      <circle cx="21" cy="26" r="15" fill="#ff9a2e" />
      <path fill="none" stroke="#fff" strokeWidth="2.4" opacity=".8" d="M11 22c1-4 4-7 8-8" />
      <circle cx="35" cy="37" r="13" fill="#ff9a2e" />
      <circle cx="35" cy="37" r="10.2" fill="#fff3d6" stroke="none" />
      <g fill="#ffb648" stroke="none">{around(8).map((turn) => <path key={turn} transform={`rotate(${turn} 35 37)`} d="M35 35.8l3-6.9a7.5 7.5 0 0 0-6 0z" />)}</g>
    </>
  ),
  100: (
    <>
      <path fill="none" strokeWidth="2.4" d="M26 54C27 44 27 36 25 24M26 46C32 40 36 36 38 30M25 48C20 42 15 40 12 36" />
      <Leaf at={[28, 48]} turn={8} fill="#8a6fb8" />
      <Leaf at={[24, 50]} turn={172} fill="#8a6fb8" />
      <Cotton x={23} y={15} size={1.15} />
      <Cotton x={39} y={27} size={0.95} />
      <Cotton x={11} y={32} size={0.95} />
    </>
  ),
  200: (
    <>
      <path fill="none" strokeWidth="2.2" d="M8 48C16 30 28 16 46 4" />
      <Leaf at={[34, 14]} turn={-58} size={0.9} fill="#3f8a3a" />
      <Leaf at={[30, 18]} turn={20} size={1.1} fill="#3f8a3a" />
      <Leaf at={[18, 32]} turn={200} size={0.95} fill="#3f8a3a" />
      <Leaf at={[13, 40]} turn={70} size={0.9} fill="#3f8a3a" />
      <g fill="#a9c94c">
        <ellipse cx="18" cy="19" rx="7" ry="9.5" transform="rotate(-18 18 19)" />
        <ellipse cx="29" cy="37" rx="7.5" ry="10" />
        <ellipse cx="42" cy="32" rx="7" ry="9.5" transform="rotate(14 42 32)" />
      </g>
      <path fill="none" stroke="#fff" strokeWidth="2.2" opacity=".85" d="M14.5 18c0-3 1-5 3-6M25 36c0-3 1-5 3-6M38.5 30c0-2 1-4 3-5" />
    </>
  ),
  500: (
    <>
      <Wheat turn={26} long={33} />
      <Wheat turn={-26} long={33} />
      <Wheat turn={0} long={38} />
    </>
  ),
};

// ---- Animals, in a box 44 wide and 30 high; they also jump out of the note when it is picked ----

function Eye({ x, y, r = 2 }: { x: number; y: number; r?: number }): React.ReactElement {
  return (
    <g stroke="none">
      <circle cx={x} cy={y} r={r} fill={NAVY} />
      <circle cx={x + r * 0.35} cy={y - r * 0.4} r={r * 0.38} fill="#fff" />
    </g>
  );
}

function Bird({ body, belly, cap, wing }: { body: string; belly: string; cap: string; wing: string }): React.ReactElement {
  return (
    <>
      <path fill={wing} d="M10 21L1 27l3-9z" />
      <path fill={body} d="M6 20C8 10 18 9 24 9c1-6 13-7 15 1 1 5-3 7-4 10-3 8-22 11-29 0z" />
      <path fill={belly} stroke="none" d="M16 24c6 3 15 1 18-5l-4-4c-4 5-9 7-14 9z" />
      <path fill={cap} stroke="none" d="M25 8.5c2-5 12-5 13.3.5-4-1-9-1-13.3-.5z" />
      <path fill="#ffb02e" d="M39 9l5 2-5 2z" />
      <path fill={wing} d="M10 18c4-5 11-5 15-1-3 6-10 7-15 1z" />
      <Eye x={33.5} y={11} />
      <path fill="none" d="M19 27v3M24 27v3" />
    </>
  );
}

/** A butterfly, a bird, a snail, a gazelle, a horse and a sparrow. */
const ANIMALS: Record<Lira, React.ReactElement> = {
  10: (
    <>
      <path fill="#ff8fb0" d="M22 15C17 2 3 1 3 9c0 6 9 9 19 7zM22 15C27 2 41 1 41 9c0 6-9 9-19 7z" />
      <path fill="#ffc4d5" d="M22 16C14 15 7 19 9 24s11 3 13-7zM22 16c8-1 15 3 13 8s-11 3-13-7z" />
      <g fill="#fff" stroke="none">
        <circle cx="10" cy="8.5" r="2" />
        <circle cx="34" cy="8.5" r="2" />
      </g>
      <path fill="#5d1631" strokeWidth="1.2" d="M20.8 9h2.4v15h-2.4z" />
      <path fill="none" strokeWidth="1.4" d="M22 9c-1-4-3-6-5-7M22 9c1-4 3-6 5-7" />
    </>
  ),
  25: <Bird body="#c7d1f8" belly="#fff" cap="#e5554c" wing="#4f62c4" />,
  50: (
    <>
      <path fill="#ffc27a" d="M42 22C40 8 28 1 19 5 8 9 2 18 3 25c4 6 14 4 20 2 7 3 16 1 19-5z" />
      <path fill="#fff1dc" d="M42 22c-7-6-14-5-19 5 7 3 16 1 19-5z" />
      <path fill="none" d="M32 7c-6 1-10 6-10 13M24 4.5c-6 3-9 9-9 16M15 7.5c-4 4-6 9-5.5 15" />
      <Eye x={29} y={23.5} r={1.7} />
      <Eye x={34.5} y={22.5} r={1.7} />
    </>
  ),
  100: (
    <>
      <path fill="none" strokeWidth="2.8" d="M22 11C16 7 17 2 21-1M27 10c-1-5 1-9 6-10" />
      <path fill="#e8b27c" d="M8 30c2-7 6-12 10-14l-7-3c0-4 6-4 9-1 5-4 11-2 14 3 3 3 6 5 6 8-1 3-5 3-9 2-4 0-6 1-7 5z" />
      <path fill="#fff" stroke="none" d="M27 16c3 1 6 4 8 7-4 0-8-3-8-7zM14 29c2-4 5-6 8-6l1 6z" />
      <Eye x={26.5} y={15.5} />
      <circle cx="38.5" cy="21.5" r="1.3" fill={NAVY} stroke="none" />
    </>
  ),
  200: (
    <>
      <path fill="#6b4a2e" d="M22 4C12 5 5 15 5 30h9z" />
      <path fill="#c98a55" d="M12 30C12 18 15 9 22 6l1-5 5 4c6 2 9 8 13 13 2 4-1 7-5 6-4 0-7-2-9-3-2 3-1 6 0 9z" />
      <path fill="#fff" stroke="none" d="M28 7.5c4 2 7 7 9.5 11l-2.5 1C31 16 29 12 28 7.5z" />
      <path fill="none" stroke="#6b4a2e" strokeWidth="2.6" d="M20 5c-5 4-8 9-9 14M22 3c2 2 3 4 3 6" />
      <Eye x={26.5} y={11.5} />
      <circle cx="38" cy="20.5" r="1.2" fill={NAVY} stroke="none" />
    </>
  ),
  500: <Bird body="#f1cf8a" belly="#fffaf0" cap="#8a5320" wing="#a9722c" />,
};

interface NoteProps {
  value: Lira;
}

/** Only the animal, to jump out of its note. */
export function Animal({ value }: NoteProps): React.ReactElement {
  return (
    <svg viewBox="-2 -4 48 38" aria-hidden="true">
      <g stroke={INKS[value].ink} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
        {ANIMALS[value]}
      </g>
    </svg>
  );
}

const BACK_STAR = star(72, 31, 38, 0.6);
const WATERMARK = star(72, 31, 25, 0.7);
const WINDOW = [star(73, 29, 12.5), star(73, 29, 10.2)];

/** A whole note, 132 by 62. */
export const Note = memo(function Note({ value }: NoteProps): React.ReactElement {
  const { ink, dark, mid, pale } = INKS[value];
  const long = value > 99;
  return (
    <svg className="sz-bus__note" viewBox="0 0 132 62" aria-hidden="true">
      <rect x="1.25" y="1.25" width="129.5" height="59.5" rx="6.5" fill={pale} />
      <path fill={mid} opacity=".55" d="M50 1h74q6 0 6 6v48q0 6-6 6H50z" />
      <path fill={mid} d={BACK_STAR} />
      <path fill={pale} opacity=".6" d={WATERMARK} />
      <path fill="none" stroke={dark} strokeWidth="1.1" opacity=".75" d={LATTICE} />
      <path fill={dark} d="M4 2v58Q2 59 1.5 55V7Q2 3 4 2zM128 2v58q2-1 2.5-5V7q-.5-4-2.5-5zM56 1h70v3H56zM56 58h70v3H56z" />
      <path fill={ink} d="M54 6h4v12h-4zM54 25h4v13h-4zM54 45h4v11h-4z" />
      <path fill="#eef3f7" d="M54 18h4v7h-4zM54 38h4v7h-4z" />
      <path fill="#fff" d={WINDOW[0]} />
      <path fill="#c3b7ad" d={WINDOW[1]} />
      <path fill="none" stroke="#fff" strokeWidth=".9" opacity=".7" d="M66 26h14M65 29h16M66 32h14" />
      <path fill="none" stroke="#d8352f" strokeWidth="1.7" d="M64.5 23v-2.5H67M79 37.5h2.5V35" />
      <path fill="none" stroke="#2f6fd0" strokeWidth="1.7" d="M79 20.5h2.5V23M67 37.5h-2.5V35" />
      <g transform="translate(80 4)" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
        {PLANTS[value]}
      </g>
      <g transform="translate(6 31) scale(.95)" stroke={ink} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
        {ANIMALS[value]}
      </g>
      <g fontFamily={SIGN_FONT} fontWeight="700" fill={ink}>
        <text x="73" y="54.5" textAnchor="middle" fontSize="11.5">
          {value === 10 ? 'ليرات' : 'ليرة'}
        </text>
        <text direction="ltr" x="6.5" y={long ? 26.5 : 28} fontSize={long ? 28 : 33} textLength={long ? 45 : 38} lengthAdjust="spacingAndGlyphs">
          {value}
        </text>
      </g>
      <rect x="1.25" y="1.25" width="129.5" height="59.5" rx="6.5" fill="none" stroke={NAVY} strokeWidth="2.5" />
    </svg>
  );
});

/** The small one for speech bubbles: its number and plant only. */
export function Chip({ value }: NoteProps): React.ReactElement {
  const { ink, dark, mid } = INKS[value];
  const long = value > 99;
  return (
    <svg className="sz-bus__note" viewBox="0 0 104 48" aria-hidden="true">
      <rect x="1.5" y="1.5" width="101" height="45" rx="7" fill={mid} stroke={NAVY} strokeWidth="3" />
      <path fill={dark} d="M3 8h4v32H3zM97 8h4v32h-4z" />
      <g transform="translate(61 3) scale(.8)" stroke={ink} strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
        {PLANTS[value]}
      </g>
      <text x={long ? 34 : 36} y={long ? 34.5 : 36} textAnchor="middle" fontSize={long ? 29 : 36} fontFamily={SIGN_FONT} fontWeight="700" fill={ink}>
        {value}
      </text>
    </svg>
  );
}
