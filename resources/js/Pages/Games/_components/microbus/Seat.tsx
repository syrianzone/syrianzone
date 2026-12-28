import React, { useLayoutEffect, useRef } from 'react';
import { waits } from '../../_lib/microbus/ride';
import { wantOf, type Bubble, type View } from '../../_lib/microbus/scene';
import { cn } from '@/Lib/utils';
import { Chip } from './Note';
import { Passenger } from './Passenger';
import { Crowd } from './Things';

/** What they say or wait for. It moves aside so that it never leaves the bus. */
function Said({ bubble }: { bubble: Bubble }): React.ReactElement {
  const box = useRef<HTMLSpanElement>(null);
  const text = bubble.kind === 'ask' ? '' : bubble.text;
  useLayoutEffect(() => {
    const said = box.current!;
    const [bus, seat] = [said.closest('.sz-bus')!, said.parentElement!].map((part) => part.getBoundingClientRect());
    const half = said.offsetWidth / 2 + 2;
    const middle = seat.left + seat.width / 2 - bus.left;
    said.style.translate = `${Math.max(half - middle, 0) + Math.min(bus.width - half - middle, 0)}px`;
  }, [text]);
  return (
    <span ref={box} className={`sz-bus__said sz-bus__said--${bubble.kind}`}>
      {bubble.kind === 'ask' ? (
        <>
          <Crowd people={bubble.people} />
          <Chip value={bubble.paid} />
        </>
      ) : (
        text
      )}
      {(bubble.kind === 'ask' || bubble.kind === 'call' || bubble.kind === 'sleep') && <i className="sz-bus__left" />}
    </span>
  );
}

interface SeatProps {
  at: number;
  seat: View['seats'][number];
  rising: View['rising'];
}

export function Seat({ at, seat: { who, mood, state, bubble }, rising }: SeatProps): React.ReactElement {
  const waiting = waits({ state });
  // The last one stays while they get off.
  const last = useRef(who);
  useLayoutEffect(() => {
    if (who !== null) last.current = who;
  }, [who]);
  const shown = who ?? last.current;
  return (
    <button type="button" data-place={`seat-${at}`} disabled={!waiting} aria-label={wantOf(at, waiting ? bubble : null)} className={cn('sz-bus__seat', who !== null && 'sz-bus__seat--taken', mood === 'angry' && 'sz-bus__seat--angry')}>
      <span className="sz-bus__back" />
      <span className="sz-bus__who">{shown !== null && <Passenger who={shown} mood={mood} />}</span>
      {bubble && <Said key={bubble.kind === 'ask' ? 'ask' : bubble.text} bubble={bubble} />}
      {rising.map(({ id, text, good }) => (
        <span key={id} dir="ltr" className={`sz-bus__rise sz-bus__rise--${good ? 'good' : 'bad'}`}>
          {text}
        </span>
      ))}
    </button>
  );
}
