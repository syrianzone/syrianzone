import React from 'react';
import type { RoomId } from '../../_lib/kahraba/things';
import { NAVY } from '../table/looks';

// What stands behind the family in each room: 200 by 120, cut at the sides or the top where a room is narrower or wider.

const Floor = ({ colour, line }: { colour: string; line: string }): React.ReactElement => (
  <>
    <path fill={colour} d="M0 98h200v22H0z" />
    <path stroke={line} strokeWidth="2.4" d="M0 98h200" />
  </>
);

/** Rows of one small thing on the wall. */
function rows(from: readonly [number, number], step: readonly [number, number], count: readonly [number, number], draw: (x: number, y: number) => string): string {
  const [across, down] = count;
  return Array.from({ length: across * down }, (_, i) => draw(from[0] + (i % across) * step[0] + (Math.floor(i / across) % 2) * (step[0] / 2), from[1] + Math.floor(i / across) * step[1])).join('');
}

const FLOWERS = rows([8, 12], [32, 22], [7, 4], (x, y) => `M${x} ${y - 4}q3 4 0 8q-3-4 0-8zM${x - 4} ${y}q4-3 8 0q-4 3-8 0z`);
const DOTS = rows([6, 10], [22, 17], [10, 5], (x, y) => `M${x} ${y}h.1`);
const GRID = 'M0 14h200M0 34h200M0 54h200M0 74h200M20 0v98M46 0v98M72 0v98M98 0v98M124 0v98M150 0v98M176 0v98';

const Salon = (): React.ReactElement => (
  <>
    <path fill="#e08a62" d="M0 0h200v120H0z" />
    <path fill="#f0a57e" d={FLOWERS} />
    <g stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round">
      <rect x="142" y="14" width="34" height="27" rx="2" fill="#ffd36b" />
      <rect x="147" y="19" width="24" height="17" fill="#fff8e8" />
      <path fill="#7fb58d" d="M147 36v-6l7-6 6 6 5-4 6 6v4z" strokeWidth="1.6" />
      <circle cx="165" cy="23.5" r="2.2" fill="#ff8a3c" strokeWidth="1.2" />
    </g>
    <Floor colour="#a5583a" line="#6f3320" />
    <path fill="#8d2f3c" d="M22 106h156l10 14H12z" />
    <path fill="none" stroke="#ffd36b" strokeWidth="2" strokeDasharray="5 4" d="M28 110h144" />
    <g stroke={NAVY} strokeWidth="2.6" strokeLinejoin="round">
      <path fill="#2f8f8a" d="M112 62c0-8 5-12 12-12h70v50h-82z" />
      <path fill="#46aaa2" d="M118 84h82v18h-82z" />
    </g>
  </>
);

const Bedroom = (): React.ReactElement => (
  <>
    <path fill="#f3b8b0" d="M0 0h200v120H0z" />
    <path fill="none" stroke="#fbd6cf" strokeWidth="5" strokeLinecap="round" d={DOTS} />
    <g stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round">
      <path fill="#1f2c5c" d="M62 10h42v44H62z" />
      <path fill="#fff8e8" stroke="none" d="M91 18a7 7 0 1 0 5 11 6 6 0 0 1-5-11z" />
      <path fill="none" d="M83 10v44M62 32h42" />
      <path fill="#d8436c" d="M54 6h12c2 20 0 36-8 54h-6zM112 6h-12c-2 20 0 36 8 54h6z" />
      <path fill="#b98a4e" d="M50 4h66v5H50z" />
    </g>
    <Floor colour="#c98a5a" line="#8a5530" />
    <path fill="none" stroke="#b27344" strokeWidth="1.6" d="M0 108h200M40 98v10M120 98v10M80 108v12M160 108v12" />
  </>
);

const Kitchen = (): React.ReactElement => (
  <>
    <path fill="#a8cf8e" d="M0 0h200v120H0z" />
    <path fill="#eef6df" d="M0 56h200v42H0z" />
    <path fill="none" stroke="#c4dfae" strokeWidth="1.6" d="M0 70h200M0 84h200M14 56v42M34 56v42M54 56v42M74 56v42M94 56v42M114 56v42M134 56v42M154 56v42M174 56v42M194 56v42" />
    <g stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round">
      <path fill="#b9783f" d="M48 38h74v5H48z" />
      {[
        [54, '#d8352f'],
        [70, '#7b4aa0'],
        [86, '#e8a21c'],
        [102, '#3f8f4c'],
      ].map(([x, colour]) => (
        <g key={x}>
          <rect x={x} y="23" width="12" height="15" rx="3" fill={colour as string} />
          <rect x={Number(x) + 1} y="19" width="10" height="4.5" rx="1.5" fill="#fff8e8" strokeWidth="2" />
        </g>
      ))}
    </g>
    <Floor colour="#d9c7a0" line="#8d7a4e" />
    <path fill="#c4ae80" d="M0 98h20v11H0zM40 98h20v11H40zM80 98h20v11H80zM120 98h20v11h-20zM160 98h20v11h-20zM20 109h20v11H20zM60 109h20v11H60zM100 109h20v11h-20zM140 109h20v11h-20zM180 109h20v11h-20z" />
  </>
);

const Bathroom = (): React.ReactElement => (
  <>
    <path fill="#8ccbe6" d="M0 0h200v120H0z" />
    <path fill="none" stroke="#b5e0f2" strokeWidth="2" d={GRID} />
    <path fill="#3f8fc0" d="M0 48h200v7H0z" />
    <path fill="#ffd36b" d="M8 48h7l-3.5 7zM34 48h7l-3.5 7zM60 48h7l-3.5 7zM86 48h7l-3.5 7zM112 48h7l-3.5 7zM138 48h7l-3.5 7zM164 48h7l-3.5 7zM190 48h7l-3.5 7z" />
    <Floor colour="#e6eef4" line="#5a86a3" />
    <path fill="#bfd3e0" d="M0 98l14 11-14 11zM30 98h28l-14 11zM74 98h28l-14 11zM118 98h28l-14 11zM162 98h28l-14 11zM30 120h28l-14-11zM74 120h28l-14-11zM118 120h28l-14-11zM162 120h28l-14-11z" />
  </>
);

const Stairs = (): React.ReactElement => (
  <>
    <path fill="#dcc49a" d="M0 0h200v120H0z" />
    <path fill="none" stroke="#c4a873" strokeWidth="2" d="M0 24h200M0 48h200M0 72h200M34 0v24M96 0v24M158 0v24M4 24v24M66 24v24M128 24v24M188 24v24M34 48v24M96 48v24M158 48v24M4 72v26M66 72v26M128 72v26M188 72v26" />
    <Floor colour="#b9a27a" line="#7b6740" />
    <path fill="#a38b60" d="M0 108h200v3H0z" />
  </>
);

/** Outside: the street at night over the rail. */
const Balcony = (): React.ReactElement => (
  <>
    <path fill="#22336f" d="M0 0h200v120H0z" />
    <path fill="#fff" d="M20 14h2v2h-2zM52 30h2v2h-2zM88 10h2v2h-2zM118 24h2v2h-2zM150 12h2v2h-2zM182 28h2v2h-2z" />
    <path fill="#16224f" d="M0 62h26V48h30v14h20V54h34v12h28V46h32v16h30v40H0z" />
    <g className="sz-kah__far">
      <path d="M8 68h6v7H8zM34 54h6v7h-6zM44 66h6v7h-6zM84 60h6v7h-6zM96 72h6v7h-6zM144 52h6v7h-6zM156 66h6v7h-6zM180 68h6v7h-6z" />
    </g>
    <g stroke={NAVY} strokeWidth="2">
      <path fill="none" d="M0 24q100 14 200 0" />
      <path fill="#e8483a" d="M22 27l13 1-1 15H20z" />
      <path fill="#ffc62e" d="M46 30l15 .5v18H45z" />
      <path fill="#fff8e8" d="M74 31h13v13H74z" />
    </g>
    <path fill="none" stroke="#0e173a" strokeWidth="4" d="M0 82h200M12 82v18M36 82v18M60 82v18M84 82v18M108 82v18M132 82v18M156 82v18M180 82v18" />
    <Floor colour="#8c93ab" line="#4a5272" />
    <path fill="#777f99" d="M0 108h200v3H0z" />
  </>
);

const WALLS: Readonly<Record<RoomId, React.ComponentType>> = { salon: Salon, bed: Bedroom, kitchen: Kitchen, bath: Bathroom, stairs: Stairs, balcony: Balcony };

export function Wall({ room }: { room: RoomId }): React.ReactElement {
  const Drawn = WALLS[room];
  return (
    <svg className="sz-kah__wall" viewBox="0 0 200 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <Drawn />
    </svg>
  );
}

/** A bulb on its cord. */
export const Bulb = (): React.ReactElement => (
  <svg className="sz-kah__bulb" viewBox="0 0 40 46" aria-hidden="true">
    <path stroke={NAVY} strokeWidth="3" d="M20 0v16" />
    <path className="sz-kah__glass" stroke={NAVY} strokeWidth="2.6" d="M20 20c8 0 12 6 12 12s-5 12-12 12S8 38 8 32s4-12 12-12z" />
    <path fill="none" stroke={NAVY} strokeWidth="1.8" d="M16 33l2.5-4 1.5 4 1.5-4 2.5 4" />
    <path fill="#8a97ad" stroke={NAVY} strokeWidth="2.4" d="M15 14h10v7H15z" />
  </svg>
);

/** One of the three candles of the house, or the light of a room. */
export function Candle({ out = false }: { out?: boolean }): React.ReactElement {
  return (
    <svg className={out ? 'sz-kah-candle sz-kah-candle--out' : 'sz-kah-candle'} viewBox="0 0 30 48" aria-hidden="true">
      <path className="sz-kah-candle__smoke" fill="none" strokeWidth="2.4" strokeLinecap="round" d="M15 15c-4-4 4-7 0-12" />
      <path className="sz-kah-candle__flame" fill="#ffb52e" stroke="#e8650f" strokeWidth="1.8" d="M15 2c5 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" />
      <path className="sz-kah-candle__flame" fill="#fff6c9" d="M15 9c2 3 3 4 3 6a3 3 0 0 1-6 0c0-2 1-3 3-6z" />
      <path stroke={NAVY} strokeWidth="2" d="M15 17v5" />
      <path fill="#fff8e8" stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round" d="M9 24c3-3 9-3 12 0v17H9z" />
      <path fill="#e5d3ac" d="M17 23.5c2 0 3 .5 3 1v15h-3z" />
      <path fill="#ffc62e" stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round" d="M3 39h24c0 5-4 7.5-12 7.5S3 44 3 39z" />
    </svg>
  );
}
