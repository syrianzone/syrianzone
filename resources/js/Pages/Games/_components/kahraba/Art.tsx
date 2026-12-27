import React from 'react';
import type { ThingId } from '../../_lib/kahraba/things';
import { NAVY } from '../table/looks';
import { Person } from './family';

// Everything with a plug, drawn in 80 by 96 and standing on its lower edge. What moves while it works has a class of its
// own; how much is done comes in `--work`.

const Ink = ({ children, width = 3 }: { children: React.ReactNode; width?: number }): React.ReactElement => (
  <g stroke={NAVY} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round">
    {children}
  </g>
);

/** Steam, or smoke. */
const Puffs = ({ x, y, className = 'sz-kah-art__steam' }: { x: number; y: number; className?: string }): React.ReactElement => (
  <g className={className} transform={`translate(${x} ${y})`} stroke="none">
    {[0, 1, 2].map((i) => (
      <circle key={i} cx={(i - 1) * 6} cy={i % 2 ? -3 : 0} r={5 + (i % 2) * 2} style={{ '--i': i } as React.CSSProperties} />
    ))}
  </g>
);

const PHONES = [
  [10, 49, '#e2445c'],
  [31, 42, '#2f7de1'],
  [52, 49, '#22a06b'],
] as const;

const Phones = (): React.ReactElement => (
  <Ink>
    {PHONES.map(([x, y, colour]) => (
      <g key={x}>
        <path fill="none" strokeWidth="2.6" d={`M${x + 9} ${y + 32}V86`} />
        <rect x={x} y={y} width="18" height="33" rx="4.5" fill={colour} />
        <rect className="sz-kah-art__screen" x={x + 2.8} y={y + 3.6} width="12.4" height="23.6" rx="2" strokeWidth="1.6" />
        <rect className="sz-kah-art__cell" x={x + 5} y={y + 9} width="8" height="14.5" rx="1.4" fill="none" stroke="#fff" strokeWidth="1.6" />
        <rect className="sz-kah-art__fill" x={x + 6.4} y={y + 10.4} width="5.2" height="11.7" fill="#6ff08a" stroke="none" />
      </g>
    ))}
    <rect x="5" y="83" width="70" height="11" rx="4" fill="#fffaf0" />
    <path fill="none" strokeWidth="2.6" d="M14 88.5h3m4 0h3M35 88.5h3m4 0h3M56 88.5h3m4 0h3" />
  </Ink>
);

const Television = (): React.ReactElement => (
  <Ink>
    <path fill="none" d="M40 36L24 14M40 36l19-24" />
    <circle cx="24" cy="13" r="3" fill="#ffc62e" />
    <circle cx="59" cy="11" r="3" fill="#ffc62e" />
    <path fill="#7a4526" d="M14 80h52l4 14h-6l-3-7H19l-3 7h-6z" />
    <rect x="4" y="34" width="72" height="48" rx="9" fill="#b9683a" />
    <rect x="10" y="40" width="46" height="36" rx="8" fill="#20263f" />
    <g className="sz-kah-art__match" stroke="none">
      <rect x="11.5" y="41.5" width="43" height="33" rx="7" fill="#38a854" />
      <path fill="none" stroke="#d9ffe0" strokeWidth="1.6" d="M33 42v32M33 50a8 8 0 1 0 .1 0M12 50h7v16h-7M55 50h-7v16h7" />
      <circle className="sz-kah-art__ball" cx="33" cy="58" r="3.4" fill="#fff" stroke={NAVY} strokeWidth="1.4" />
    </g>
    <path fill="#fff" stroke="none" opacity=".22" d="M17 44h13L18 62v-3z" />
    <circle cx="65.5" cy="49" r="4.6" fill="#ffc62e" />
    <circle cx="65.5" cy="61" r="4.6" fill="#ffe7ad" />
    <path fill="none" strokeWidth="2.2" d="M61.5 70h8M61.5 74h8" />
  </Ink>
);

const Washer = (): React.ReactElement => (
  <g className="sz-kah-art__shakes">
    <Ink>
      <path d="M16 92v3M64 92v3" strokeWidth="5" />
      <rect x="6" y="22" width="68" height="71" rx="8" fill="#f7f9fc" />
      <path fill="#cfd9e6" d="M6 38V30a8 8 0 0 1 8-8h52a8 8 0 0 1 8 8v8z" />
      <circle cx="17" cy="30" r="4.4" fill="#ff8a3c" />
      <rect x="44" y="25.5" width="23" height="9" rx="2.5" fill="#233056" />
      <path className="sz-kah-art__lit" fill="none" stroke="#6ff08a" strokeWidth="2" d="M48 30h4m3 0h3m3 0h3" />
      <circle cx="40" cy="66" r="22.5" fill="#dfe7f0" />
      <circle cx="40" cy="66" r="16.5" fill="#7cc7ea" />
      <g className="sz-kah-art__drum" stroke="none">
        <circle cx="40" cy="66" r="15" fill="#5fb3dd" />
        <path fill="#e2445c" d="M40 66c-2-9 4-14 10-11 5 4 3 11-3 13z" />
        <path fill="#ffc62e" d="M38 68c8 1 12 7 8 11-6 4-12 0-12-6z" />
        <path fill="#fff" d="M37 65c-8 2-12-2-10-8 3-6 10-5 12 1z" />
        <circle cx="30" cy="73" r="2.6" fill="#e9f7ff" />
        <circle cx="50" cy="73" r="1.8" fill="#e9f7ff" />
      </g>
      <path fill="none" stroke="#fff" strokeWidth="3" opacity=".7" d="M29 59c2-4 5-6 9-7" />
    </Ink>
  </g>
);

const Heater = (): React.ReactElement => (
  <Ink>
    <path fill="none" stroke={NAVY} strokeWidth="9" d="M29 66v29M51 66v29" />
    <path fill="none" stroke="#3a8fe0" strokeWidth="4" d="M29 66v29" />
    <path fill="none" stroke="#e8483a" strokeWidth="4" d="M51 66v29" />
    <path fill="#8e98ab" d="M12 22h8v7h-8zM60 22h8v7h-8zM12 50h8v7h-8zM60 50h8v7h-8z" />
    <rect x="17" y="6" width="46" height="66" rx="18" fill="#fff3da" />
    <path fill="none" stroke="#e3c793" strokeWidth="2.6" d="M19 20h42M19 60h42" />
    <circle cx="40" cy="34" r="10.5" fill="#fff" />
    <path fill="none" stroke="#e8483a" strokeWidth="2.6" d="M45 28a8 8 0 0 1 2.6 6" />
    <path className="sz-kah-art__needle" fill="none" strokeWidth="2.6" d="M40 34v-7" />
    <circle className="sz-kah-art__lit" cx="40" cy="53" r="3.6" fill="#ff5a3c" />
    <Puffs x={40} y={4} />
  </Ink>
);

const Kettle = (): React.ReactElement => (
  <Ink>
    <rect x="10" y="82" width="60" height="12" rx="4.5" fill="#4b556f" />
    <path className="sz-kah-art__coil" d="M17 82.5c4-6 42-6 46 0z" />
    <path fill="none" strokeWidth="5" d="M27 50c0-26 34-26 34 0" />
    <path fill="#2b74c4" d="M22 60L9 47l-5 5 13 22z" />
    <path fill="#3b8be0" d="M19 80c-6-22 5-34 24-34s30 12 24 34z" />
    <path fill="#8fc2f5" stroke="none" d="M27 74c-2-11 1-18 8-21-1 6-3 12-3 21z" />
    <ellipse cx="43" cy="46.5" rx="13" ry="4" fill="#1f5b9e" />
    <circle cx="43" cy="40" r="3.8" fill="#ffc62e" />
    <g fill="#fff" stroke="none">
      <path d="M48 60l1.6 3.4 3.7.4-2.8 2.4.8 3.6-3.3-1.9-3.2 1.9.8-3.6-2.8-2.4 3.7-.4z" />
      <circle cx="58" cy="72" r="1.8" />
      <circle cx="38" cy="71" r="1.8" />
    </g>
    <Puffs x={5} y={41} />
  </Ink>
);

const Fridge = (): React.ReactElement => (
  <Ink>
    <path fill="none" strokeWidth="2.4" d="M54 6l9-5" />
    <rect x="25" y="3" width="32" height="13" rx="3.5" fill="#ff8a3c" />
    <circle cx="33.5" cy="9.5" r="3.6" fill="#fff3da" strokeWidth="2.2" />
    <path fill="none" strokeWidth="2.2" d="M43 7.4h9M43 11.4h9" />
    <rect x="12" y="15" width="56" height="79" rx="8" fill="#7fd1b9" />
    <path fill="#a9e5d2" stroke="none" d="M17 23c0-3 2-4 5-4h7v70h-7c-3 0-5-2-5-4z" opacity=".75" />
    <path fill="none" d="M12 43h56M60 24v12M60 51v18" />
    <path className="sz-kah-art__frost" fill="none" stroke="#fff" strokeWidth="2.8" d="M37 23v14M31 26.5l12 7M43 26.5l-12 7" />
    <rect x="29" y="52" width="10" height="11" rx="1" fill="#fff" strokeWidth="2" transform="rotate(-6 34 57)" />
    <circle cx="34" cy="52" r="2.4" fill="#e2445c" strokeWidth="1.6" />
    <path fill="#3aa655" strokeWidth="2" d="M39 74a9 9 0 0 0 16 0z" />
    <path fill="#ef5a5a" strokeWidth="1.4" d="M41.5 74a6.6 6.6 0 0 0 11 0z" />
  </Ink>
);

const Iron = (): React.ReactElement => (
  <Ink>
    <path fill="none" strokeWidth="4" d="M22 68l32 26M56 68L24 94" />
    <path fill="#b8c4d6" d="M4 60h58c9 0 14 3 14 5s-5 5-14 5H4z" />
    <path fill="#eaf3ff" d="M6 61V46l10-5h9l3 4 3-4h9l9 5v15z" />
    <path fill="none" stroke="#8fb2de" strokeWidth="2.4" d="M28 46v14M34 50h7v6h-7z" />
    <g className="sz-kah-art__irons">
      <path fill="#cfd6e2" d="M31 60c0-6 5-8 12-8h20v8z" />
      <path fill="#e8483a" d="M36 53c1-8 7-13 14-13h13v13z" />
      <path fill="none" strokeWidth="4.4" d="M45 41c1-7 4-9 9-9h11v9" />
      <circle className="sz-kah-art__lit" cx="57" cy="47" r="2.6" fill="#ffc62e" strokeWidth="1.8" />
      <Puffs x={31} y={49} />
      <Puffs x={44} y={34} className="sz-kah-art__smoke" />
    </g>
  </Ink>
);

const Dryer = (): React.ReactElement => (
  <Ink>
    <path fill="#e9a85f" d="M6 70h68v8H6z" />
    <path fill="#d18e45" d="M11 78h58v16h-7l-2-6H20l-2 6h-7z" />
    <path fill="none" strokeWidth="2.4" d="M34 82h12" />
    <ellipse cx="54" cy="33" rx="20" ry="25" fill="#ffd36b" />
    <ellipse cx="54" cy="33" rx="14.5" ry="19.5" fill="#cfeaf7" />
    <path fill="#fff" stroke="none" opacity=".8" d="M47 24c3-5 7-7 11-7L46 40c-2-5-2-11 1-16z" />
    <path fill="none" d="M54 58v12" />
    <g className="sz-kah-art__blows">
      <path fill="#c43b72" d="M31 56l8 14h-9l-7-13z" />
      <circle cx="31" cy="47" r="12.5" fill="#f0609a" />
      <path fill="#f58ab4" d="M24 38L9 42v11l15 3z" />
      <circle cx="33" cy="47" r="5.4" fill="#ffd9e8" />
      <path className="sz-kah-art__wind" fill="none" stroke="#9adcf5" strokeWidth="3.4" d="M5 41c-3 1-5-1-8 0M5 47.5c-4 1-6-1-10 0M5 54c-3 1-5-1-8 0" />
    </g>
  </Ink>
);

/** The car goes up its shaft, with the aunt in it. */
function Lift({ riding = true }: { riding?: boolean }): React.ReactElement {
  return (
    <Ink>
      <rect x="5" y="3" width="70" height="92" rx="5" fill="#8a97ad" />
      <rect x="29" y="6" width="22" height="10" rx="3" fill="#1d2340" />
      <path className="sz-kah-art__lit" fill="#ff5a3c" stroke="none" d="M40 8l5 6H35z" />
      <svg x="12" y="19" width="56" height="75" viewBox="0 0 56 75">
        <rect width="56" height="75" fill="#262b48" />
        <path fill="none" stroke="#4a5272" strokeWidth="2.4" d="M8 0v75M48 0v75M0 25h56M0 50h56" />
        <g className="sz-kah-art__car">
          <path fill="none" stroke="#aab4cc" strokeWidth="2.6" d="M22-60v64M34-60v64" />
          <g className="sz-kah-art__sways">
            <rect x="5" y="3" width="46" height="44" rx="4" fill="#ffd98a" className="sz-kah-art__cabin" />
            {riding ? <Person who="aunt" mood="calm" x={12} y={9} width={32} height={37} /> : <path fill="#c9a25a" strokeWidth="2.6" d="M8 6h20v38H8zM28 6h20v38H28z" />}
            <path fill="none" strokeWidth="3.6" d="M5 47h46M5 7a4 4 0 0 1 4-4h38a4 4 0 0 1 4 4v40H5z" />
          </g>
        </g>
      </svg>
      <rect x="12" y="19" width="56" height="75" fill="none" />
    </Ink>
  );
}

const Battery = (): React.ReactElement => (
  <Ink>
    <rect x="13" y="20" width="54" height="25" rx="5" fill="#dfe6f0" />
    <rect x="20" y="26" width="22" height="13" rx="2.5" fill="#1d2340" />
    <path className="sz-kah-art__lit" fill="#ffe14d" stroke="none" d="M32 27l-6 6.5h4L28 38l7-6.5h-4z" />
    <circle cx="52" cy="32.5" r="4.2" fill="#ff8a3c" />
    <path fill="none" stroke="#e8483a" strokeWidth="4" d="M22 45v9" />
    <path fill="none" strokeWidth="4" d="M58 45v9" />
    <path fill="#e8483a" d="M16 53h12v6H16z" />
    <path fill="#3b435f" d="M52 53h12v6H52z" />
    <rect x="7" y="58" width="66" height="36" rx="5" fill="#2f8f5b" />
    <path fill="#247047" stroke="none" d="M8.5 84h63v5c0 2-2 3.5-4 3.5h-55c-2 0-4-1.5-4-3.5z" />
    <rect x="14" y="65" width="52" height="15" rx="3" fill="#14301f" />
    <rect className="sz-kah-art__charge" x="16.5" y="67.5" width="47" height="10" rx="1.5" fill="#b9f26d" stroke="none" />
    <path fill="none" stroke="#14301f" strokeWidth="2.2" d="M26 67v11M35.5 67v11M45 67v11M54.5 67v11" />
  </Ink>
);

/** The pump on the ground and the tank over it: 120 wide. */
const Pump = (): React.ReactElement => (
  <Ink>
    <path fill="none" strokeWidth="4" d="M66 52v42M108 52v42M66 74l42-14" />
    <rect x="58" y="4" width="58" height="50" rx="9" fill="#e9edf4" />
    <rect x="64" y="12" width="46" height="35" rx="4" fill="#20304f" strokeWidth="2.4" />
    <rect className="sz-kah-art__water" x="65.2" y="13.2" width="43.6" height="32.6" rx="3" fill="#43b5ee" stroke="none" />
    <path fill="none" stroke="#fff" strokeWidth="2.2" opacity=".55" d="M70 18v22" />
    <path fill="none" strokeWidth="10" d="M44 68V24c0-8 4-12 14-12" />
    <path className="sz-kah-art__pipe" fill="none" strokeWidth="5" d="M44 68V24c0-8 4-12 14-12" />
    <path fill="none" strokeWidth="10" d="M0 88h14" />
    <path className="sz-kah-art__pipe sz-kah-art__pipe--town" fill="none" strokeWidth="5" d="M-4 88h18" />
    <path fill="#6b7690" d="M10 90h46v5H10z" />
    <g className="sz-kah-art__shakes">
      <rect x="13" y="66" width="36" height="25" rx="7" fill="#e8483a" />
      <path fill="none" strokeWidth="2.4" d="M22 67v23M29 67v23M36 67v23" />
      <circle cx="49" cy="78.5" r="11" fill="#ffd36b" />
      <g className="sz-kah-art__fan">
        <path fill={NAVY} stroke="none" d="M49 78.5c-1-5 2-8 4-7s1 6-4 7zM49 78.5c5-1 8 2 7 4s-6 1-7-4zM49 78.5c1 5-2 8-4 7s-1-6 4-7zM49 78.5c-5 1-8-2-7-4s6-1 7 4z" />
      </g>
      <rect x="37" y="60" width="14" height="8" rx="2" fill="#8a97ad" />
    </g>
  </Ink>
);

const ARTS: Readonly<Record<ThingId, React.ComponentType>> = {
  phones: Phones,
  tv: Television,
  washer: Washer,
  heater: Heater,
  kettle: Kettle,
  fridge: Fridge,
  iron: Iron,
  dryer: Dryer,
  lift: Lift,
  battery: Battery,
  pump: Pump,
};

/** One thing of the house. */
export function Art({ id, riding }: { id: ThingId; riding?: boolean }): React.ReactElement {
  const Drawn = ARTS[id];
  return (
    <svg className={`sz-kah__art sz-kah-art sz-kah-art--${id}`} viewBox={id === 'pump' ? '0 0 120 96' : '0 0 80 96'} aria-hidden="true">
      {id === 'lift' ? <Lift riding={riding} /> : <Drawn />}
    </svg>
  );
}
