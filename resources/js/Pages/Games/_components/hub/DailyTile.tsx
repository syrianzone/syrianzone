import React from 'react';
import { Link } from '@inertiajs/react';
import { Check, Play } from 'lucide-react';
import { formatGregorianSyrian } from '@/Lib/syrian-date';
import { clock } from '../../_lib/clock';
import { daysText, type Daily } from '../../_lib/daily';
import OrangeTree from '../solitaire/OrangeTree';
import { openWorld } from './openWorld';

const SUITS = ['S', 'H', 'D', 'C'] as const;

/** «دست اليوم»: one deal for everybody, and the days of this week it was finished on. */
export default function DailyTile({ day, daily }: { day: string | null; daily: Daily | null }): React.ReactElement {
  const done = daily?.today ?? null;
  const streak = daysText(daily?.days ?? 0);
  return (
    <Link href="/games/solitaire?today" {...openWorld('solitare')} className="sz-hub__tile sz-hub__daily sz-world sz-world--solitare">
      <span className="sz-hub__scene" aria-hidden="true">
        <span className="sz-hub__orchard">
          {SUITS.map((suit, i) => (
            <OrangeTree key={suit} suit={suit} count={done === null ? [4, 9, 6, 11][i] : 13} still />
          ))}
        </span>
      </span>
      <span className="sz-hub__head">
        <span className="sz-hub__title">دست اليوم</span>
        <span className="sz-hub__date">{day && formatGregorianSyrian(new Date(`${day}T12:00:00`))}</span>
        {streak && <span className="sz-hub__streak">{streak}</span>}
      </span>
      <span className="sz-hub__play">
        {done === null ? <Play aria-hidden="true" /> : <Check aria-hidden="true" />}
        {done !== null && (
          <>
            <span className="sr-only">خلص بوقت </span>
            <b dir="ltr">{clock(done)}</b>
          </>
        )}
      </span>
    </Link>
  );
}
