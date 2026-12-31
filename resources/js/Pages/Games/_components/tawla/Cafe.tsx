import React, { memo, useId } from 'react';
import { star } from './art';

// An old café of Damascus: three arches of black and white stone onto a courtyard with an orange tree and a basin.
// By day the sun comes in; in the dark scheme it is evening, and the lamps are lit (`tawla.css`).

const STONES = ['#f1e4c9', '#4a4247'];

/** An arch whose stones take turns, light and dark, around an opening. */
function Arch({ x, wide, high, children }: { x: number; wide: number; high: number; children: React.ReactNode }): React.ReactElement {
  const id = useId();
  const r = wide / 2;
  const top = 400 - high;
  const opening = `M${x - r} 400V${top + r}A${r} ${r * 1.12} 0 0 1 ${x + r} ${top + r}V400z`;
  const blocks = 13;
  return (
    <>
      <clipPath id={id}>
        <path d={opening} />
      </clipPath>
      <g>
        {Array.from({ length: blocks }, (_, i) => {
          const at = (step: number, far: number): string => {
            const angle = Math.PI + (Math.PI * step) / blocks;
            return `${Math.round(x + far * Math.cos(angle))} ${Math.round(top + r + far * 1.12 * Math.sin(angle))}`;
          };
          return <path key={i} fill={STONES[i % 2]} stroke="#2c2024" strokeOpacity=".35" strokeWidth="1" d={`M${at(i, r)}L${at(i, r + 26)}L${at(i + 1, r + 26)}L${at(i + 1, r)}z`} />;
        })}
        {[-1, 1].map((side) =>
          Array.from({ length: 8 }, (_, i) => (
            <rect key={`${side}${i}`} x={side < 0 ? x - r - 24 : x + r} y={top + r + i * 26} width="24" height="26" fill={STONES[(i + 1) % 2]} stroke="#2c2024" strokeOpacity=".35" strokeWidth="1" />
          )),
        )}
      </g>
      <g clipPath={`url(#${id})`}>{children}</g>
      <path fill="none" stroke="#2c2024" strokeOpacity=".5" strokeWidth="2" d={opening} />
    </>
  );
}

const ORANGES = [[368, 150], [392, 132], [414, 158], [438, 138], [380, 176], [430, 178], [404, 188]];
const LEAVES = [[372, 158, 26], [396, 138, 28], [424, 146, 28], [440, 168, 24], [404, 170, 34], [380, 182, 22], [430, 186, 22]];

function Courtyard(): React.ReactElement {
  return (
    <>
      <rect className="sz-cafe__sky" x="240" y="40" width="340" height="360" />
      <g className="sz-cafe__moon">
        <circle cx="478" cy="118" r="17" fill="#fdf2cf" />
        <circle cx="471" cy="113" r="16" fill="#1c2450" />
        <path fill="#fdf2cf" d="M340 96l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM372 74l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM446 78l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
      </g>
      <path className="sz-cafe__far" d="M240 214h340v190H240z" />
      <g className="sz-cafe__windows">
        {[292, 470].map((x) => (
          <path key={x} d={`M${x} 290v-34a17 17 0 0 1 34 0v34z`} />
        ))}
      </g>
      <path fill="#6d4426" d="M398 300c4-40 2-70-4-110h20c-4 40-4 72 2 110z" />
      {LEAVES.map(([x, y, r]) => (
        <circle key={`${x}${y}`} className="sz-cafe__leaf" cx={x} cy={y} r={r} />
      ))}
      {ORANGES.map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="6.5" fill="#f28a1c" />
      ))}
      <path fill="#d9c9ad" stroke="#8d7d66" strokeWidth="2" d="M330 306h150l-14 44H344z" />
      <path fill="#5bb7c9" d="M336 306h138l-4 10H340z" />
      <g className="sz-cafe__water" fill="none" stroke="#c9f0f5" strokeWidth="3" strokeLinecap="round">
        <path d="M405 306v-42M405 266c-14-10-26 4-28 38M405 266c14-10 26 4 28 38" />
      </g>
    </>
  );
}

/** Shelves of copper and glass, in the wall. */
function Niche({ x, children }: { x: number; children: React.ReactNode }): React.ReactElement {
  return (
    <>
      <rect x={x - 90} y="60" width="180" height="340" fill="#3c1c22" />
      <path fill="#7a4424" d={`M${x - 80} 214h160v9H${x - 80}zM${x - 80} 292h160v9H${x - 80}z`} />
      {children}
    </>
  );
}

const Glass = ({ x, y }: { x: number; y: number }): React.ReactElement => (
  <>
    <path fill="#c4571a" d={`M${x + 2} ${y + 7}h12c-1 5-2 6-2 9s2 5 1 9H${x + 3}c-1-4 1-6 1-9s-1-4-2-9z`} />
    <path fill="none" stroke="#f3dfc0" strokeWidth="1.6" d={`M${x} ${y}h16c-1 9-3 11-3 16s3 6 2 11H${x + 1}c-1-5 2-6 2-11S${x + 1} ${y + 9} ${x} ${y}z`} />
  </>
);

const LAMPS = [
  { x: 214, y: 92, size: 1, glass: ['#e2445c', '#f2b531', '#2b8a83'] },
  { x: 404, y: 40, size: 1.25, glass: ['#2b8a83', '#f2b531', '#e2445c'] },
  { x: 596, y: 92, size: 1, glass: ['#f2b531', '#2b8a83', '#e2445c'] },
];

/** A lamp of brass and coloured glass on its chain. */
function Lamp({ x, y, size, glass, light }: (typeof LAMPS)[number] & { light: string }): React.ReactElement {
  return (
    <g className="sz-cafe__lamp" style={{ transformOrigin: `${x}px 0px` }}>
      <path stroke="#b07f2c" strokeWidth="2.5" d={`M${x} 0V${y - 26 * size}`} />
      <circle className="sz-cafe__glow" cx={x} cy={y} r={120 * size} fill={light} />
      <g transform={`translate(${x} ${y}) scale(${size})`}>
        <path fill="#d9a441" stroke="#6b4512" strokeWidth="1.5" d="M-7-28h14l5 9h-24zM-9 24H9l-4 9h-10zM0 33l3 7-3 5-3-5z" />
        {glass.map((colour, i) => (
          <path key={colour} className="sz-cafe__pane" fill={colour} stroke="#6b4512" strokeWidth="1.5" d={`M${-18 + i * 12}-19h12l${i - 1} 43h-${10 - Math.abs(i - 1)}z`} />
        ))}
        <path fill="none" stroke="#6b4512" strokeWidth="2" d="M-19-19h38M-13 24h26M-17 2h34" />
      </g>
    </g>
  );
}

const JASMINE = [[8, 30], [30, 58], [16, 86], [44, 22], [66, 40], [90, 18], [58, 78], [28, 118], [118, 30], [10, 146]];

export const Cafe = memo(function Cafe(): React.ReactElement {
  const id = useId();
  return (
    <svg className="sz-cafe" viewBox="0 0 810 400" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <defs>
        <pattern id={`${id}s`} width="120" height="52" patternUnits="userSpaceOnUse">
          <path fill="#ecdcbd" d="M0 0h120v26H0z" />
          <path fill="#c17f63" d="M0 26h120v26H0z" />
          <path stroke="#4a2a26" strokeOpacity=".28" strokeWidth="1.2" fill="none" d="M0 0h120M0 26h120M40 0v26M100 26v26M20 26v26" />
        </pattern>
        <pattern id={`${id}t`} width="36" height="36" patternUnits="userSpaceOnUse">
          <path fill="#eef3ee" d="M0 0h36v36H0z" />
          <path fill="#1f5f8b" d={star(18, 18, 16)} />
          <path fill="#eef3ee" d={star(18, 18, 9)} />
          <path fill="#2b8a83" d="M18 13l5 5-5 5-5-5zM0 0h7L0 7zM36 0v7l-7-7zM36 36h-7l7-7zM0 36v-7l7 7z" />
        </pattern>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#ffe3a0" stopOpacity=".75" />
          <stop offset=".45" stopColor="#ffc861" stopOpacity=".3" />
          <stop offset="1" stopColor="#ffb84d" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="810" height="400" fill={`url(#${id}s)`} />
      <Arch x={118} wide={150} high={318}>
        <Niche x={118}>
          <g>
            {[62, 88, 114, 140].map((x) => (
              <Glass key={x} x={x} y={187} />
            ))}
            <path fill="#c9782c" stroke="#6b3a10" strokeWidth="2" d="M64 292c-6-22 2-40 18-44v-8h12v8c16 4 24 22 18 44zM112 262c14-6 20 6 12 20" />
            <path fill="#d9a441" stroke="#6b4512" strokeWidth="2" d="M140 292v-30h32v30zM136 262h40l-8-12h-24z" />
          </g>
        </Niche>
      </Arch>
      <Arch x={404} wide={236} high={372}>
        <Courtyard />
      </Arch>
      <Arch x={692} wide={150} high={318}>
        <Niche x={692}>
          <g>
            <rect x="636" y="166" width="74" height="48" rx="8" fill="#8a4a22" stroke="#3c1c0c" strokeWidth="2.5" />
            <path fill="#e8cf9c" d="M644 174h36v32h-36z" />
            <path stroke="#8a4a22" strokeWidth="2.5" d="M650 174v32M657 174v32M664 174v32M671 174v32" />
            <circle className="sz-cafe__dial" cx="695" cy="184" r="7" fill="#f2b531" stroke="#3c1c0c" strokeWidth="2" />
            <circle cx="695" cy="203" r="4" fill="#e8cf9c" />
            <Glass x={724} y={187} />
            <Glass x={744} y={187} />
            <circle cx="664" cy="262" r="28" fill="#d9a441" stroke="#6b4512" strokeWidth="2.5" />
            <path fill="none" stroke="#8a5f1a" strokeWidth="2" d={star(664, 262, 18)} />
            <path fill="#2b8a83" stroke="#14403c" strokeWidth="2" d="M716 292c-8-26 2-32 4-46h14c2 14 12 20 4 46z" />
          </g>
        </Niche>
      </Arch>
      <rect y="352" width="810" height="48" fill={`url(#${id}t)`} />
      <path fill="#7a4424" d="M0 346h810v7H0z" />
      {[1, -1].map((side) => (
        <g key={side} transform={side < 0 ? 'translate(810 0) scale(-1 1)' : undefined}>
          <path fill="none" stroke="#3f6b2f" strokeWidth="5" strokeLinecap="round" d="M0 14c50-4 90 6 130 20M0 20c10 40 30 60 60 66M0 40c4 50 10 80 14 116" />
          {JASMINE.map(([x, y]) => (
            <g key={`${x}${y}`}>
              <ellipse cx={x + 9} cy={y + 8} rx="11" ry="6" fill="#4f8a3a" transform={`rotate(${x * 3} ${x + 9} ${y + 8})`} />
              <path fill="#fffdf4" stroke="#d6d2bd" strokeWidth=".8" d={star(x, y, 9, 0.42, 5)} />
              <circle cx={x} cy={y} r="1.8" fill="#f2c94c" />
            </g>
          ))}
        </g>
      ))}
      <rect className="sz-cafe__evening" width="810" height="400" />
      <path className="sz-cafe__sun" d="M300 0h180l240 400H420z" />
      {LAMPS.map((lamp) => (
        <Lamp key={lamp.x} {...lamp} light={`url(#${id}g)`} />
      ))}
    </svg>
  );
});
