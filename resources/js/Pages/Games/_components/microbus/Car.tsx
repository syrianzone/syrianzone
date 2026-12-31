import React, { useId } from 'react';
import type { RiderMood } from '../../_lib/microbus/scene';
import { lettering, OUR_SIGN, SIGN_FONT, SIGNS, type Sign, type Words } from '../../_lib/microbus/signs';
import type { CarKind } from '../../_lib/microbus/writings';
import { NAVY } from '../table/looks';
import { Passenger } from './Passenger';

// The backs of cars, painted the way their drivers paint them. Each is 240 wide and 180 high, and stands on 176.

const LINE = { stroke: NAVY, strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

interface At {
  x: number;
  y: number;
}

const Wheel = ({ x, width = 26 }: { x: number; width?: number }): React.ReactElement => <rect x={x} y="142" width={width} height="34" rx="7" fill="#17131f" />;

function Plate({ x, y }: At): React.ReactElement {
  return (
    <g stroke={NAVY} strokeLinecap="round">
      <rect x={x} y={y} width="58" height="17" rx="3" fill="#fff" strokeWidth="2.5" />
      <path strokeWidth="3" d={`M${x + 9} ${y + 8.5}h12M${x + 27} ${y + 8.5}h22`} />
    </g>
  );
}

const Lamp = ({ x, y, height, fill = '#e5483f' }: At & { height: number; fill?: string }): React.ReactElement => (
  <rect x={x} y={y} width="15" height={height} rx="5" fill={fill} stroke={NAVY} strokeWidth="3" />
);

/** Against the evil eye. */
function Bead({ x, y, size }: At & { size: number }): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <circle r="9" fill="#1c5fb8" stroke={NAVY} strokeWidth="2.5" />
      <circle r="5.5" fill="#fff" />
      <circle r="3.2" fill="#5cc6ea" />
      <circle r="1.6" fill={NAVY} />
    </g>
  );
}

function Flower({ x, y, fill }: At & { fill: string }): React.ReactElement {
  return (
    <g transform={`translate(${x} ${y})`} fill={fill}>
      <circle cx="5" r="4" />
      <circle cx="1.5" cy="4.8" r="4" />
      <circle cx="-4" cy="2.9" r="4" />
      <circle cx="-4" cy="-2.9" r="4" />
      <circle cx="1.5" cy="-4.8" r="4" />
      <circle r="3" fill="#ffe08a" />
    </g>
  );
}

const Heart = ({ x, y }: At): React.ReactElement => (
  <path fill="#fff" stroke={NAVY} strokeWidth="2.6" transform={`translate(${x} ${y}) scale(.95)`} d="M0 8C-17-4-9-15 0-7 9-15 17-4 0 8z" />
);

const BODIES: Record<CarKind, React.ReactElement> = {
  truck: (
    <>
      <Wheel x={38} width={30} />
      <Wheel x={172} width={30} />
      <rect x="24" y="14" width="192" height="122" rx="7" fill="#e9b22c" {...LINE} />
      <path fill="#c5221d" d="M27 17h186v18H27z" />
      <Flower x={48} y={26} fill="#fff" />
      <Heart x={84} y={28} />
      <Bead x={120} y={26} size={0.85} />
      <Heart x={156} y={28} />
      <Flower x={192} y={26} fill="#fff" />
      <rect x="32" y="40" width="176" height="80" rx="6" fill={SIGNS.truck.paper} stroke="#fff3c4" strokeWidth="3" />
      <path stroke={NAVY} strokeWidth="3" d="M27 128h186" />
      <rect x="18" y="134" width="204" height="13" rx="4" fill="#6b6f7d" {...LINE} />
      <Lamp x={26} y={128} height={18} />
      <Lamp x={199} y={128} height={18} />
      <Plate x={91} y={142} />
      <path fill="#22202c" d="M34 150h36v16H34zM170 150h36v16h-36z" />
      <g fill="#fff3c4">
        <circle cx="52" cy="158" r="4" />
        <circle cx="188" cy="158" r="4" />
      </g>
    </>
  ),
  suzuki: (
    <>
      <Wheel x={34} />
      <Wheel x={180} />
      <path fill="#f4f1e6" {...LINE} d="M56 66V34c0-9 6-14 14-14h100c8 0 14 5 14 14v32z" />
      <path fill="#25304f" d="M68 58V37c0-4 3-6 7-6h90c4 0 7 2 7 6v21z" />
      <path fill="#fff" opacity=".25" d="M86 31h22L92 58H72z" />
      <rect x="24" y="60" width="192" height="76" rx="5" fill={SIGNS.suzuki.paper} {...LINE} />
      <rect x="31" y="66" width="178" height="58" rx="4" fill="none" stroke="#ffc62e" strokeWidth="2.5" />
      <Flower x={24} y={60} fill="#ff8fb0" />
      <Flower x={216} y={60} fill="#ff8fb0" />
      <rect x="20" y="134" width="200" height="12" rx="5" fill="#8d92a3" {...LINE} />
      <Lamp x={26} y={126} height={16} fill="#ff9a2e" />
      <Lamp x={199} y={126} height={16} fill="#ff9a2e" />
      <Plate x={91} y={146} />
    </>
  ),
  tuk: (
    <>
      <Wheel x={44} width={20} />
      <Wheel x={176} width={20} />
      <g {...LINE}>
        <path fill="none" d="M70 40L50 26M170 40l20-14" />
        <circle cx="48" cy="24" r="9" fill="#bfe6fb" />
        <circle cx="192" cy="24" r="9" fill="#bfe6fb" />
        <path fill="#fff" d="M92 56c-3-34 12-46 28-46s31 12 28 46z" />
      </g>
      <path stroke="#c22f2f" strokeWidth="3" strokeLinecap="round" d="M104 26l8 8m0-8l-8 8M126 20l8 8m0-8l-8 8M122 40l8 8m0-8l-8 8M100 44l8 8m0-8l-8 8" />
      <path fill="none" stroke={NAVY} strokeWidth="6" d="M95 28c12-9 38-9 50 0" />
      <rect x="42" y="50" width="156" height="86" rx="6" fill={SIGNS.tuk.paper} {...LINE} />
      <path fill="none" stroke="#c5221d" strokeWidth="3" d="M50 57h140v66H50z" />
      <rect x="38" y="133" width="164" height="11" rx="4" fill="#8d92a3" {...LINE} />
      <Lamp x={46} y={126} height={14} />
      <Lamp x={179} y={126} height={14} />
      <Plate x={91} y={144} />
    </>
  ),
  saba: (
    <>
      <Wheel x={38} />
      <Wheel x={176} />
      <path fill={SIGNS.saba.paper} {...LINE} d="M50 82l16-46c3-9 8-12 17-12h74c9 0 14 3 17 12l16 46z" />
      <path fill="#25304f" d="M66 74l12-34c2-5 4-7 9-7h66c5 0 7 2 9 7l12 34z" />
      <path fill="#fff" opacity=".22" d="M98 33h20L98 74H80z" />
      <Bead x={120} y={44} size={0.8} />
      <path fill="none" stroke={NAVY} strokeWidth="2" d="M120 31v5" />
      <path fill={SIGNS.saba.paper} {...LINE} d="M28 92c0-9 6-13 15-13h154c9 0 15 4 15 13v50H28z" />
      <Lamp x={32} y={92} height={30} />
      <Lamp x={193} y={92} height={30} />
      <rect x="20" y="136" width="200" height="16" rx="8" fill="#3b3d4d" {...LINE} />
      <Plate x={91} y={135} />
      <path fill="#6b6f7d" d="M160 152h16v7h-16z" />
    </>
  ),
  van: (
    <>
      <Wheel x={40} />
      <Wheel x={174} />
      <path fill={SIGNS.van.paper} {...LINE} d="M30 146V50c0-22 10-34 32-37 38-4 78-4 116 0 22 3 32 15 32 37v96z" />
      <rect x="46" y="28" width="148" height="44" rx="9" fill="#25304f" stroke={NAVY} strokeWidth="4" />
      <path fill="#fff" opacity=".18" d="M76 30h30L82 71H54z" />
      <path fill="#ffc62e" d="M32 132h176v7H32z" />
      <Lamp x={33} y={92} height={30} />
      <Lamp x={192} y={92} height={30} />
      <rect x="24" y="140" width="192" height="12" rx="6" fill="#8d92a3" {...LINE} />
      <Plate x={91} y={146} />
    </>
  ),
};

function Writing({ words, sign }: { words: Words; sign: Sign }): React.ReactElement {
  const { size, x, rows } = lettering(words, sign);
  return (
    <g fontFamily={SIGN_FONT} fontWeight="700" fontSize={size.toFixed(1)} textAnchor="middle" fill={sign.ink} direction="rtl">
      {rows.map(({ text, y }) => (
        <text key={text} x={x} y={y.toFixed(1)}>
          {text}
        </text>
      ))}
    </g>
  );
}

/** Without words it is bare, for the street to write on. */
export function Car({ kind, words }: { kind: CarKind; words?: Words }): React.ReactElement {
  return (
    <svg viewBox="0 0 240 180" aria-hidden="true">
      {BODIES[kind]}
      {words && <Writing words={words} sign={SIGNS[kind]} />}
    </svg>
  );
}

interface RearProps {
  /** Three, in `RIDERS`. */
  who: readonly number[];
  mood?: RiderMood;
  words: Words;
}

/** Our own bus from behind, with passengers in its window. */
export function Rear({ who, mood = 'happy', words }: RearProps): React.ReactElement {
  const glass = useId();
  return (
    <svg viewBox="0 0 320 300" aria-hidden="true">
      <ellipse cx="160" cy="289" rx="140" ry="10" opacity=".33" />
      <path fill="#17131f" d="M48 250h42v31q0 9-9 9H57q-9 0-9-9zM230 250h42v31q0 9-9 9h-24q-9 0-9-9z" />
      <path fill="#fffdf6" stroke={NAVY} strokeWidth="6" d="M34 252V68c0-36 18-56 54-60 46-5 98-5 144 0 36 4 54 24 54 60v184c0 8-5 12-12 12H46c-7 0-12-4-12-12z" />
      <path fill="#ffc62e" d="M37 206h246v11H37z" />
      <path fill="#1fa3a5" d="M37 220h246v6H37z" />
      <rect x="56" y="34" width="208" height="92" rx="16" fill="#25304f" stroke={NAVY} strokeWidth="5" />
      <clipPath id={glass}>
        <rect x="58.5" y="36.5" width="203" height="87" rx="14" />
      </clipPath>
      <g clipPath={`url(#${glass})`}>
        {who.map((one, i) => (
          <Passenger key={one} who={one} mood={mood} x={58 + i * 61} y={38} width={82} height={95} />
        ))}
        <path fill="#fff" opacity=".13" d="M88 32h40l-50 100H38z" />
      </g>
      <Flower x={56} y={140} fill="#e5483f" />
      <Flower x={264} y={140} fill="#e5483f" />
      <Writing words={words} sign={OUR_SIGN} />
      <g stroke={NAVY} strokeWidth="3">
        <rect x="42" y="152" width="18" height="44" rx="6" fill="#e5483f" />
        <rect x="260" y="152" width="18" height="44" rx="6" fill="#e5483f" />
        <rect x="118" y="226" width="84" height="24" rx="5" fill="#fff" />
      </g>
      <text x="160" y="244" textAnchor="middle" fontSize="15" fontFamily={SIGN_FONT} fontWeight="700" fill={NAVY}>
        SYR 2026
      </text>
      <rect x="30" y="250" width="260" height="14" rx="7" fill="#8d92a3" stroke={NAVY} strokeWidth="4" />
    </svg>
  );
}
