import React from 'react';
import type { View } from '../../_lib/kahraba/scene';
import { LIMIT } from '../../_lib/kahraba/things';
import { cn } from '@/Lib/utils';
import { NAVY } from '../table/looks';
import { Bolt } from './Amps';

const CELLS = Array.from({ length: LIMIT }, (_, i) => i);
const NAMES: Record<View['breaker'], string> = { up: 'القاطع، مرفوع', hot: 'القاطع، نازل وحامي', down: 'القاطع نازل، لمسة بترفعو' };

/** The switch that falls when there is too much. */
export const Breaker = (): React.ReactElement => (
  <svg className="sz-kah__art sz-kah__breaker" viewBox="0 0 76 84" aria-hidden="true">
    <g stroke={NAVY} strokeWidth="3" strokeLinejoin="round">
      <rect x="3" y="3" width="70" height="78" rx="9" fill="#f3f5f9" />
      <rect x="20" y="12" width="36" height="58" rx="6" fill="#2a3252" />
      <circle className="sz-kah__led" cx="12" cy="13" r="4" strokeWidth="2.2" />
      <g className="sz-kah__lever">
        <path fill="#c43324" d="M17 36h42v12H17z" />
        <rect x="14" y="16" width="48" height="24" rx="6" fill="#e8483a" />
        <path fill="none" stroke="#fff" strokeWidth="3" opacity=".75" d="M22 24h32M22 31h32" />
      </g>
      <path fill="none" strokeWidth="2.6" d="M32 76h12" />
    </g>
    <g className="sz-kah__sizzle" fill="none" stroke="#ff8a3c" strokeWidth="3.4" strokeLinecap="round">
      <path d="M22 8c-5-5 4-7 0-13M38 8c-5-5 4-7 0-13M54 8c-5-5 4-7 0-13" />
    </g>
  </svg>
);

/** What is drawn now, out of what the breaker holds. */
export function Meter({ amps, live }: { amps: number; live: boolean }): React.ReactElement {
  const over = amps > LIMIT;
  return (
    <div className={cn('sz-kah__meter', over && 'sz-kah__meter--over', !live && 'sz-kah__meter--idle')} role="meter" aria-label="أمبير" aria-valuemin={0} aria-valuemax={LIMIT} aria-valuenow={Math.min(amps, LIMIT)} aria-valuetext={`${amps} من ${LIMIT}`}>
      <span className="sz-kah__cells">
        {CELLS.map((i) => (
          <i key={i} className={i < amps ? 'sz-kah__cell sz-kah__cell--on' : 'sz-kah__cell'} style={{ '--i': i } as React.CSSProperties} />
        ))}
      </span>
      <b className="sz-kah__amps" dir="ltr">
        <Bolt />
        {amps}
      </b>
    </div>
  );
}

export function Panel({ view }: { view: View }): React.ReactElement {
  const { breaker, amps, lamp, stage } = view;
  return (
    <div className={`sz-kah__panel sz-kah__panel--${breaker}`} inert={stage === 'card'}>
      <button type="button" data-place="lever" aria-label={NAMES[breaker]} className="sz-kah__switch">
        <Breaker />
      </button>
      <Meter amps={amps} live={lamp !== 'off'} />
    </div>
  );
}
