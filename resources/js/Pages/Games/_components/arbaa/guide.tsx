import React from 'react';
import type { Player } from '../../_lib/arbaa';
import { cn } from '@/Lib/utils';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import { Disc } from './Disc';

/** A corner of the tin, a row of windows for each word: 1 and 2 are sweets, a capital is one of the four. */
function Corner({ rows }: { rows: readonly string[] }): React.ReactElement {
  return (
    <span className="sz-arbaa-how" style={{ '--n': rows[0].length, '--rows': rows.length } as React.CSSProperties}>
      {[...rows.join('')].map((cell, i) => (
        <span key={i} className={cn('sz-arbaa-how__window', cell === 'A' && 'sz-arbaa-how__window--line')}>
          {cell !== '.' && <Disc player={(cell === '2' ? 2 : 1) as Player} />}
        </span>
      ))}
    </span>
  );
}

export const ARBAA_STEPS: readonly GuideStep[] = [
  {
    title: 'لمسة عالعمود',
    words: 'الحبّة بتنزل لآخر العمود، وبعدها دور التاني',
    picture: (
      <Tapped>
        <Corner rows={['...1.', '...1.', '.2212']} />
      </Tapped>
    ),
  },
  {
    title: 'أربعة ورا بعض',
    words: 'بالعرض أو بالطول أو بالورب، ويلي بيصفّهن أول بيربح',
    picture: (
      <Corner rows={['...A', '..A2', '.A21', 'AAAA']} />
    ),
  },
  {
    title: 'سكّروا الطريق',
    words: 'إذا ناقص التاني حبّة، حطّوا حبّتكن مطرحها',
    picture: (
      <Tapped>
        <Corner rows={['....', '..1.', '22.2']} />
      </Tapped>
    ),
  },
];
