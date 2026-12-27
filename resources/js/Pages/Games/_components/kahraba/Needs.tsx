import React from 'react';
import type { View } from '../../_lib/kahraba/scene';
import { THINGS } from '../../_lib/kahraba/things';
import { cn } from '@/Lib/utils';
import { Art } from './Art';

const MARKS = { done: 'M4 13l6 6L21 6', gone: 'M6 6l13 13M19 6L6 19' };

const Mark = ({ kind }: { kind: keyof typeof MARKS }): React.ReactElement => (
  <svg className="sz-kah__mark" viewBox="0 0 25 25" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={MARKS[kind]} stroke="#1b1035" strokeWidth="9" />
    <path d={MARKS[kind]} stroke="#fff" strokeWidth="4.5" />
  </svg>
);

/** What the family still needs tonight: one part of the bar for each thing. */
export function Needs({ needs, things }: Pick<View, 'needs' | 'things'>): React.ReactElement {
  const ready = needs.filter((id) => things[id].done && !things[id].gone).length;
  return (
    <div className="sz-kah__needs" role="img" aria-label={`خلص ${ready} من ${needs.length}: ${needs.map((id) => THINGS[id].name).join('، ')}`}>
      {needs.map((id) => {
        const { done, gone, runs } = things[id];
        return (
          <span key={id} data-need={id} className={cn('sz-kah__need', done && 'sz-kah__need--done', gone && 'sz-kah__need--gone', runs && 'sz-kah__need--runs')}>
            <Art id={id} riding={false} />
            {(done || gone) && <Mark kind={gone ? 'gone' : 'done'} />}
          </span>
        );
      })}
    </div>
  );
}
