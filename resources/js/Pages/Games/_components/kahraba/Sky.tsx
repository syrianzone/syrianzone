import React from 'react';
import { NAVY } from '../table/looks';

/** Roofs of the street, as width and height, with the windows of each. */
const HOUSES = [
  [46, 26], [34, 40], [52, 20], [40, 34], [30, 46], [56, 28], [38, 38], [48, 22], [32, 42], [54, 30], [36, 24], [44, 36], [40, 44], [50, 26],
] as const;

interface Roof {
  x: number;
  wide: number;
  high: number;
  windows: readonly { x: number; y: number }[];
}

/** Twice along: a phone sees the middle of it, a wide screen all of it. */
const STREET: readonly Roof[] = [...HOUSES, ...HOUSES].reduce<Roof[]>((roofs, [wide, high]) => {
  const last = roofs.at(-1);
  const x = last ? last.x + last.wide : 0;
  const across = Math.floor((wide - 6) / 11);
  const windows = Array.from({ length: across * Math.floor((high - 4) / 11) }, (_, i) => ({ x: x + 7 + (i % across) * 11, y: 60 - high + 6 + Math.floor(i / across) * 11 }));
  return [...roofs, { x, wide, high, windows }];
}, []);

/** The houses across: their windows light up one after the other when the power is back. */
export const Street = (): React.ReactElement => (
  <svg className="sz-kah__street" viewBox="0 0 1200 60" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    {STREET.map(({ x, wide, high, windows }, i) => (
      <g key={x}>
        <path fill={i % 2 ? '#101a40' : '#16224f'} d={`M${x} 60V${60 - high}h${wide}v${high}z`} />
        {i % 3 === 0 && <path fill="none" stroke="#16224f" strokeWidth="2" d={`M${x + 9} ${60 - high}v-8m-4 2q4 6 9 0`} />}
        {i % 4 === 1 && <path fill="#101a40" d={`M${x + 6} ${52 - high}h14v9H${x + 6}z`} />}
        {windows.map((pane, k) => (
          <rect key={k} className="sz-kah__pane" x={pane.x} y={pane.y} width="6" height="7" style={{ '--d': `${((i * 7 + k * 5) % 13) * 0.05}s` } as React.CSSProperties} />
        ))}
      </g>
    ))}
  </svg>
);

/** The moon goes from the evening to the cock of the morning: that is how long the night is. */
export const Sky = (): React.ReactElement => (
  <div className="sz-kah__sky" aria-hidden="true">
    <Street />
    <span className="sz-kah__path">
      <span className="sz-kah__moon">
        <svg viewBox="0 0 40 40">
          <circle cx="20" cy="20" r="17" fill="#fff3c4" stroke={NAVY} strokeWidth="2.6" />
          <path fill="#ecd792" d="M13 12a4 4 0 1 0 .1 0M26 21a5 5 0 1 0 .1 0M25 9.5a2.4 2.4 0 1 0 .1 0M12 26a2 2 0 1 0 .1 0" />
        </svg>
      </span>
      <svg className="sz-kah__cock" viewBox="0 0 44 44">
        <g stroke={NAVY} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
          <path fill="none" stroke="#ff9d2e" strokeWidth="3" d="M20 34v7M27 34v7" />
          <path fill="#2f8f5b" d="M30 22c2-12 12-14 13-6 0 7-6 14-13 14z" />
          <path fill="#fff8e8" d="M9 13c1-6 12-7 14 1 1 6 6 8 11 7 1 9-5 15-14 15S7 29 9 20z" />
          <path fill="#e8483a" d="M10 9c-2-5 3-6 4-3 1-4 5-3 5 0 4-1 5 4 2 6zM9 19c-3 1-3 7 0 7s3-5 2-7z" />
          <path fill="#ffb52e" d="M8 14l-6 2 6 3z" />
        </g>
        <circle cx="14" cy="14" r="2" fill={NAVY} />
      </svg>
    </span>
  </div>
);
