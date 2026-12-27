import React, { memo } from 'react';
import type { NeighbourId } from '../../_lib/kahraba/neighbours';
import type { FamilyMood } from '../../_lib/kahraba/scene';
import type { PersonId } from '../../_lib/kahraba/talk';
import { GirlsHair, Line, RIDER_LOOKS, Scarf } from '../microbus/riders';
import { Portrait } from '../table/Face';
import { NAVY, type Look } from '../table/looks';
import { NEIGHBOUR_LOOKS } from './neighbours';

// Who lives in the flat, on the heads of the other games: each caught in the middle of something.

const [, , , GRANDMOTHER, WOMAN, MOUSTACHE_MAN, , , BOY, GIRL] = RIDER_LOOKS;

/** Soap, before the water was hot. */
const FOAM = 'M300 430c-70-20-90-110-20-140-20-80 70-130 130-90 20-80 150-100 200-30 60-50 160-20 160 50 80-10 120 80 70 130 40 60-10 120-70 100-60 40-120 10-140-20-50 30-110 30-150-6-50 30-120 26-180 6z';
const ROLLERS = [[330, 300, -24], [452, 196, -12], [596, 160, 0], [738, 196, 14], [850, 306, 26]] as const;

const Rollers = (): React.ReactElement => (
  <g stroke={NAVY} strokeWidth="11">
    {ROLLERS.map(([x, y, turn], i) => (
      <g key={x} transform={`rotate(${turn} ${x} ${y})`}>
        <rect x={x - 74} y={y - 44} width="148" height="92" rx="34" fill={i % 2 ? '#ffd23e' : '#ff7fae'} />
        <path fill="none" strokeWidth="8" d={`M${x - 26} ${y - 40}v84M${x + 26} ${y - 40}v84`} />
      </g>
    ))}
  </g>
);

const LOOKS: Readonly<Record<Exclude<PersonId, 'neighbour'>, Look>> = {
  grandma: GRANDMOTHER,
  mother: {
    ...WOMAN,
    clothes: '#c4493d',
    over: (
      <>
        <Scarf colour="#f3b63a" fold="#c4831c" />
        <Line d="M392 566l-26-14M388 590l-28-2M826 556l22-12" />
        <g fill="#fff3d0">
          {[[330, 700], [420, 270], [560, 236], [730, 264], [850, 440], [330, 480]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="17" />
          ))}
        </g>
      </>
    ),
  },
  father: { ...MOUSTACHE_MAN, clothes: '#f4f6fb', dress: <path fill="#3f9bd1" d="M374 770c40 70 90 110 166 116 60-8 100-46 130-112l70 40c-40 100-110 150-200 156-110-6-180-60-230-150z" /> },
  sister: {
    ...GIRL,
    clothes: '#2aa39a',
    over: (
      <>
        <GirlsHair />
        <Rollers />
      </>
    ),
  },
  brother: BOY,
  aunt: {
    ...WOMAN,
    skin: '#eec19b',
    clothes: '#5b4a9c',
    over: (
      <>
        <Scarf colour="#d9436f" fold="#9d2450" />
        <g fill="#2a2140" stroke={NAVY} strokeWidth="13">
          <path d="M398 562c50-16 110-16 160 0 4 60-20 100-76 100-56-2-88-40-84-100zM668 560c44-14 90-14 128-2 4 58-16 94-60 96-46-2-72-38-68-94z" />
          <path fill="none" d="M558 572c30-16 80-16 110-2" />
        </g>
      </>
    ),
  },
};

interface PersonProps extends Pick<React.SVGProps<SVGSVGElement>, 'x' | 'y' | 'width' | 'height'> {
  who: PersonId;
  /** Which of the neighbours, when he is one. */
  from?: NeighbourId;
  mood?: FamilyMood;
  /** The father waits for hot water with soap on his head. */
  soapy?: boolean;
}

/** Somebody of the house, down to the shoulders. */
export const Person = memo(function Person({ who, from = 'damascus', mood = 'calm', soapy = false, ...place }: PersonProps): React.ReactElement {
  const look = who === 'neighbour' ? NEIGHBOUR_LOOKS[from] : LOOKS[who];
  const shown: Look = soapy
    ? {
        ...look,
        edge: [...look.edge, FOAM],
        over: (
          <>
            {look.over}
            <path fill="#fff" stroke="#b9d3ea" strokeWidth="12" d={FOAM} />
            <Line colour="#b9d3ea" width={12} d="M390 260c30-30 70-24 86 6M610 230c40-26 80-10 90 20M440 380c20-24 60-20 70 4M720 350c26-20 60-10 66 16" />
          </>
        ),
      }
    : look;
  return (
    <svg viewBox="5 3.4 38 44" overflow="visible" aria-hidden="true" {...place}>
      <Portrait look={shown} mood={mood} wide />
    </svg>
  );
});
