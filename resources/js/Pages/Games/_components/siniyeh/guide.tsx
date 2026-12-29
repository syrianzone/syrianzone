import React from 'react';
import { cn } from '@/Lib/utils';
import type { Mode } from '../../_lib/siniyeh/game';
import { SWEET_NAMES } from '../../_lib/siniyeh/words';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import { Box } from './Box';
import { PieceView, pictureFor } from './PieceView';
import { Wanted } from './Counter';
import { Sweet } from './sweets';

/** A corner of the tray: a digit is a sweet, a capital the same sweet in a line that is full. */
function Corner({ rows, mode }: { rows: readonly string[]; mode: Mode }): React.ReactElement {
  const Picture = pictureFor(mode);
  return (
    <span className="sz-sin-how" style={{ '--n': rows[0].length, '--rows': rows.length } as React.CSSProperties}>
      {[...rows.join('')].map((cell, i) => (
        <span key={i} className={cn(/[A-G]/.test(cell) && 'sz-sin-how__full')}>
          {cell !== '.' && <Picture kind={/\d/.test(cell) ? Number(cell) : cell.charCodeAt(0) - 65} />}
        </span>
      ))}
    </span>
  );
}

const Arrow = (): React.ReactElement => (
  <svg viewBox="0 0 24 24" className="sz-sin-how__arrow">
    <path fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5" />
  </svg>
);

/** Which one is «مبرومة»? */
const Sweets = (): React.ReactElement => (
  <ul className="sz-sin-how__names">
    {SWEET_NAMES.map((name, kind) => (
      <li key={name}>
        <Sweet kind={kind} />
        {name}
      </li>
    ))}
  </ul>
);

/** How this way is played: the shop has customers, the others do not. */
export const stepsFor = (mode: Mode): readonly GuideStep[] => [
  {
    title: 'اسحبوا قطعة عالصينية',
    words: mode === 'today' ? 'تلاتة تلاتة، ونفس القطع لكل الناس' : 'متل Block Blast: إلكم تلات قطع كل مرة، وما بينلفّوا',
    picture: (
      <>
        <Tapped>
          <span className="sz-sin-how__piece">
            <PieceView piece={{ shape: 13, kind: 0 }} mode={mode} />
          </span>
        </Tapped>
        <Arrow />
        <Corner mode={mode} rows={['2..', '2..', '22.']} />
      </>
    ),
  },
  {
    title: 'كمّلوا خط',
    words: 'بالعرض أو بالطول، بيفضى مطرحو. وخط ورا خط بيضاعف النقاط',
    picture: <Corner mode={mode} rows={['..2...', 'AADDBB', '1.3...']} />,
  },
  ...(mode === 'shop'
    ? [
        {
          title: 'شوفوا الطلب',
          words: 'خط فيه 4 مبرومة؟ هي العلبة، ونقاطها دوبل',
          picture: (
            <>
              <Wanted want={{ of: 'sweet', kind: 1, count: 4 }} kinds={[]} />
              <Arrow />
              <span className="sz-sin-how__box">
                <Box />
              </span>
            </>
          ),
          below: <Sweets />,
        },
      ]
    : []),
  {
    title: 'خلّوا مطرح',
    words: 'إذا ما فاتت ولا قطعة، خلصت اللعبة',
    picture: (
      <>
        <Corner mode={mode} rows={['31.2', '.024', '2.31']} />
        <span className="sz-sin-how__piece sz-sin-how__piece--dead">
          <PieceView piece={{ shape: 9, kind: 5 }} mode={mode} />
        </span>
      </>
    ),
  },
];
