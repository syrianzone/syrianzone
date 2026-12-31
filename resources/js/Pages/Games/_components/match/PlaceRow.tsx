import React, { useEffect, useId } from 'react';
import { cn } from '@/Lib/utils';
import { playSound } from '../../_lib/gameSounds';
import { STEPS, type Place } from '../../_lib/place';

/** The inside of the glass, in the drawing's own units. */
const TEA = { top: 6, bottom: 25 };
const GLASS = 'M6.2 3.5h11.6c-.5 4-1.9 6.2-1.9 9.3s1.9 5.2 1.5 8.9c-.2 2-1.3 3.3-2.8 3.3H9.4c-1.5 0-2.6-1.3-2.8-3.3-.4-3.7 1.5-5.8 1.5-8.9S6.7 7.5 6.2 3.5z';

/** A small tea glass on its saucer, filled as far as `level` (0 to 1). */
function TeaGlass({ level }: { level: number }): React.ReactElement {
  const clip = useId();
  const top = TEA.bottom - (TEA.bottom - TEA.top) * level;
  return (
    <svg viewBox="0 0 24 32" aria-hidden="true">
      <clipPath id={clip}>
        <path d={GLASS} />
      </clipPath>
      <rect className="sz-tea__level" x="4" width="16" y={top} height={TEA.bottom - top} clipPath={`url(#${clip})`} fill="hsl(var(--world-lamp))" />
      <path
        d={GLASS}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M4 28.5h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** The reader's place in the gathering: a glass of tea for every step from the door to the head of the table. */
export default function PlaceRow({ place, promoted }: { place: Place; promoted: boolean }): React.ReactElement {
  useEffect(() => {
    if (promoted) playSound('tea');
  }, [promoted]);
  const level = (i: number): number => (i < place.step ? 1 : i === place.step ? place.progress : 0);
  return (
    <div className={cn('sz-tea', promoted && 'sz-tea--promoted')}>
      <div className="sz-tea__glasses" aria-hidden="true">
        {Array.from({ length: STEPS }, (_, i) => (
          <span key={i} className={cn('sz-tea__glass', i === place.step - 1 && 'sz-tea__glass--last')}>
            <TeaGlass level={level(i)} />
          </span>
        ))}
      </div>
      <p>
        {promoted ? 'صار مكانك ' : 'مكانك '}
        <b>{place.name}</b>
      </p>
    </div>
  );
}
