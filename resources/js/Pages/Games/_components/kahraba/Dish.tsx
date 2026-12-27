import React from 'react';
import type { NeighbourId } from '../../_lib/kahraba/neighbours';
import { cn } from '@/Lib/utils';
import { NAVY } from '../table/looks';

// What the neighbours bring: each town's dish on the same plate, 64 by 44.

type Spot = readonly [x: number, y: number];

const Dots = ({ at, r, fill }: { at: readonly Spot[]; r: number; fill: string }): React.ReactElement => (
  <g fill={fill} stroke="none">
    {at.map(([x, y]) => (
      <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />
    ))}
  </g>
);

const Bowl = ({ sauce }: { sauce: string }): React.ReactElement => (
  <>
    <path fill="#3f9bd1" d="M10 20c1 12 10 19 22 19s21-7 22-19z" />
    <ellipse cx="32" cy="20" rx="22" ry="8.5" fill={sauce} />
  </>
);

/** Rolls of sweet cheese: the same in two towns, whatever each of them says. */
const Rolls = ({ on }: { on: string }): React.ReactElement => (
  <>
    {[[15, 22], [30, 19], [24, 27], [40, 25]].map(([x, y]) => (
      <g key={`${x}-${y}`}>
        <rect x={x - 7} y={y - 5} width="17" height="9.5" rx="4.7" fill="#fff8e6" />
        <ellipse cx={x + 6.5} cy={y - 0.3} rx="2.9" ry="4.2" fill="#fffdf6" />
        <path stroke={on} strokeWidth="2.6" d={`M${x - 3} ${y - 2.6}h5`} />
      </g>
    ))}
  </>
);

const FOOD: Readonly<Record<NeighbourId, React.ReactElement>> = {
  damascus: (
    <>
      {([[19, 23], [44, 23], [31, 17], [32, 28]] as const).map(([x, y]) => (
        <ellipse key={x} cx={x} cy={y} rx="11" ry="6.4" fill="#d98e2f" />
      ))}
      <Dots r={1.1} fill="#fff1c9" at={[[14, 22], [18, 25], [22, 22], [40, 22], [44, 25], [48, 22], [27, 16], [31, 18], [36, 16], [27, 28], [32, 30], [37, 28]]} />
      <path stroke="#5f9a3c" strokeWidth="2.4" d="M17 20.5h3M43 20.5h3M30 14.5h3M31 26h3" />
    </>
  ),
  aleppo: (
    <>
      <ellipse cx="32" cy="24" rx="22" ry="8" fill="#8e1230" />
      {([[20, 21], [33, 18], [45, 22], [28, 26], [40, 27]] as const).map(([x, y]) => (
        <ellipse key={x} cx={x} cy={y} rx="6" ry="4.6" fill="#7a4327" />
      ))}
      <path fill="none" stroke="#5f9a3c" strokeWidth="2" d="M26 15c1-5 4-8 9-10M39 15c0-4-1-7-4-10" />
      <circle cx="25.5" cy="16.5" r="4" fill="#d81f43" />
      <circle cx="39.5" cy="16.5" r="4" fill="#d81f43" />
    </>
  ),
  homs: <Rolls on="#5f9a3c" />,
  hama: <Rolls on="#e8638c" />,
  idlib: (
    <>
      <path fill="#e2a03a" d="M8 28l13-15 12 15zM31 28l12-15 13 15z" />
      <path fill="#f0bd5e" d="M19 32l13-16 13 16z" />
      <path fill="none" stroke="#a8661b" strokeWidth="1.6" d="M26 27l6-7M31 30l6-7" />
      <path stroke="#fffdf6" strokeWidth="4" d="M22 32h20" />
      <Dots r={1.4} fill="#5f9a3c" at={[[26, 32], [32, 32], [38, 32]]} />
    </>
  ),
  latakia: (
    <>
      {([[14, 19], [30, 15], [22, 26], [40, 23]] as const).map(([x, y]) => (
        <g key={x}>
          <path fill="#ff9a2b" d={`M${x - 5} ${y}l8-4 8 4-8 4z`} />
          <path fill="#e2731a" d={`M${x - 5} ${y}l8 4v5l-8-4zM${x + 11} ${y}l-8 4v5l8-4z`} />
          <circle cx={x + 3} cy={y - 0.3} r="1.7" fill="#fff1c9" stroke="none" />
        </g>
      ))}
    </>
  ),
  'deir-ezzor': (
    <>
      <Bowl sauce="#cf3b22" />
      <path fill="#f0d9a4" d="M13 19c3-6 9-8 13-6l-4 8zM40 14c6 0 10 2 12 6l-9 2z" />
      {([[26, 19, 20], [35, 22, -24], [33, 16, 8], [43, 20, 40]] as const).map(([x, y, turn]) => (
        <path key={x} fill="#5f9a3c" transform={`rotate(${turn} ${x} ${y})`} d={`M${x - 6} ${y}c3-4 7-4 9-2l3 2-3 2c-2 2-6 2-9-2z`} />
      ))}
    </>
  ),
  qamishli: (
    <>
      {([[18, 22], [32, 17], [46, 22], [25, 28], [40, 28]] as const).map(([x, y]) => (
        <g key={x}>
          <ellipse cx={x} cy={y} rx="8.4" ry="6" fill="#dca25a" />
          <path fill="none" stroke="#6b3517" strokeWidth="1.9" d={`M${x + 5} ${y}c0 4-10 4-10 0s7.5-3.6 7.5-.4-4.8 2.4-4.8.4`} />
        </g>
      ))}
    </>
  ),
  daraa: (
    <>
      <path fill="#d9a85c" d="M10 27c3-12 11-19 22-19s19 7 22 19c-10 6-34 6-44 0z" />
      <path fill="#fffdf6" d="M17 17c5-6 9-9 15-9s11 3 15 9c-3 5-6 1-9 4s-5 1-8 0-4 3-7 0-4 0-6-4z" />
      <path fill="#7a4327" d="M23 13c2-4 7-4 9-1s-1 7-5 6-5-2-4-5zM34 12c3-3 8-1 8 3s-5 5-7 3-3-4-1-6z" />
      <Dots r={1.3} fill="#5f9a3c" at={[[18, 24], [27, 26], [37, 25], [46, 24]]} />
    </>
  ),
  suwayda: (
    <>
      {([[20, 22, '#d92c36'], [44, 22, '#e8483a'], [32, 25, '#c81e30']] as const).map(([x, y, fill]) => (
        <g key={x}>
          <path fill={fill} d={`M${x} ${y - 7}c4-4 11-2 10 5s-6 11-10 9.5c-4 1.5-9-2.5-10-9.5s6-9 10-5z`} />
          <path fill="none" stroke="#5c3320" strokeWidth="2.2" d={`M${x} ${y - 7}c0-3 1-5 3-6`} />
          <path fill="#5f9a3c" strokeWidth="1.6" d={`M${x + 2} ${y - 10}c2-4 6-4 8-3-1 3-4 5-8 3z`} />
          <path fill="none" stroke="#fff" strokeWidth="1.8" opacity=".7" d={`M${x - 6.5} ${y - 2}c0-2 1-3 2-3.5`} />
        </g>
      ))}
    </>
  ),
};

/** A plate, with what a town is known for or with nothing yet. */
export const Dish = ({ of, empty = false }: { of: NeighbourId; empty?: boolean }): React.ReactElement => (
  <svg className={cn('sz-kah__dish', empty && 'sz-kah__dish--empty')} viewBox="0 0 64 44" aria-hidden="true">
    <g stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="32" cy="29" rx="30" ry="12.5" fill="#fff" />
      <ellipse cx="32" cy="28" rx="22" ry="8" fill="#e6edf8" strokeWidth="1.4" />
      {!empty && FOOD[of]}
    </g>
  </svg>
);
