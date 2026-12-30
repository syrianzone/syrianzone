import React from 'react';
import { THROW_NAMES, THROW_STEPS } from '../../_lib/barsis';
import { cn } from '@/Lib/utils';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import { CowrieBack, CowrieMouth } from './Cowrie';
import RacePiece from './RacePiece';

const [MINE, THEIRS] = [0, 2];

/** Six shells, `up` of them with their mouths up. */
const Thrown = ({ up }: { up: number }): React.ReactElement => (
  <span className="sz-barsis-how__shells">
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <span key={i} style={{ rotate: `${[-14, 8, 20, 12, -10, 16][i]}deg` }}>
        {i < up ? <CowrieMouth /> : <CowrieBack />}
      </span>
    ))}
  </span>
);

const Worth = ({ children }: { children: React.ReactNode }): React.ReactElement => (
  <b className="sz-barsis-how__worth" dir="rtl">
    {children}
  </b>
);

interface Patch {
  on?: number;
  /** A شيرة square, marked with a cross. */
  safe?: boolean;
  /** The middle of the cloth. */
  kitchen?: boolean;
}

/** A few squares of the cloth. */
const Way = ({ squares }: { squares: readonly Patch[] }): React.ReactElement => (
  <span className="sz-barsis-how__way">
    {squares.map(({ on, safe, kitchen }, i) => (
      <span key={i} className={cn('sz-barsis-how__square', safe && 'sz-barsis-how__square--safe', kitchen && 'sz-barsis-how__square--kitchen')}>
        {safe && <b>✕</b>}
        {kitchen && <b>✦</b>}
        {on !== undefined && <RacePiece game="barsis" look={on} />}
      </span>
    ))}
  </span>
);

export const BARSIS_STEPS: readonly GuideStep[] = [
  {
    title: 'ارموا الودع',
    words: 'منعدّ يلي فتحتها لفوق: تنين يعني خطوتين',
    picture: (
      <>
        <Worth>{THROW_STEPS[2]}</Worth>
        <Thrown up={2} />
      </>
    ),
  },
  {
    title: 'الدست والبنج',
    words: 'وحدة لفوق 10، وخمسة 25، ومعهن خال ورمية تانية',
    picture: (
      <span className="sz-barsis-how__calls">
        {[1, 5].map((up) => (
          <span key={up}>
            <Worth>{THROW_NAMES[up]}</Worth>
            <Thrown up={up} />
          </span>
        ))}
      </span>
    ),
  },
  {
    title: 'الخال بيدخّل الحجر',
    words: 'هو خطوة وحدة، وبلاه ما بينزل حجر عاللوح',
    picture: (
      <Tapped>
        <Way squares={[{ kitchen: true }, { on: MINE }, {}]} />
      </Tapped>
    ),
  },
  {
    title: 'الأكل والشيرة',
    words: 'الوقفة على حجر الخصم بتطلّعو. وعلى ✕ ما حدا بياكل',
    picture: <Way squares={[{ on: MINE }, { on: THEIRS }, { safe: true, on: THEIRS }]} />,
  },
  {
    title: 'الأربعة عالمطبخ',
    words: 'دورة كاملة، والدخول بالعدد تمام. ويلي بيدخّلهن أول بيربح',
    picture: <Way squares={[{}, { on: MINE }, { kitchen: true }]} />,
  },
];
