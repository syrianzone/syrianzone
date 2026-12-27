import React from 'react';
import { CITIES } from '../../_lib/microbus/cities';
import { NOTES } from '../../_lib/microbus/money';
import type { View } from '../../_lib/microbus/scene';
import { cn } from '@/Lib/utils';
import { Animal, Note } from './Note';
import { BusStop, Horn, SmallBus } from './Things';

function Sum({ hint, fare }: { hint: NonNullable<View['hint']>; fare: number }): React.ReactElement {
  const { people, paid, change } = hint;
  return (
    <span className="sz-bus__sum">
      {paid} − {people > 1 && `${people} × `}
      {fare} = <b>{change}</b>
    </span>
  );
}

function Pile({ note, count, asked }: { note: (typeof NOTES)[number]; count: number; asked: boolean }): React.ReactElement {
  return (
    <button
      type="button"
      data-place={`pile-${note}`}
      aria-label={count > 0 ? `ورقة ${note}، معك ${count}` : `ورقة ${note}، ما ضل منها، طلب فراطة`}
      className={cn('sz-bus__pile', count === 0 && 'sz-bus__pile--empty', asked && 'sz-bus__pile--asked')}
      style={{ '--thick': Math.min(count, 6) } as React.CSSProperties}
    >
      <Note value={note} />
      <span className="sz-bus__hop">
        <Animal value={note} />
      </span>
      {count > 0 ? <em>{count}</em> : <span className="sz-bus__none">فراطة؟</span>}
    </button>
  );
}

/** The driver's shelf: how far the line is, the fare, the open hand, the horn and the money. */
export function Shelf({ view }: { view: View }): React.ReactElement {
  const { city, way, customers, palm, held, hint, tray, wanted, toot } = view;
  const { fare } = CITIES[city];
  return (
    <section className="sz-bus__lap" aria-label="الدرج">
      <div className="sz-bus__way" style={{ '--way': way, '--customers': customers } as React.CSSProperties} aria-hidden="true">
        <BusStop />
        <SmallBus />
      </div>
      <div className="sz-bus__hold">
        <p className="sz-bus__fare">
          <span>الأجرة</span>
          <b>{fare}</b>
        </p>
        <button type="button" data-place="palm" dir="ltr" disabled={palm.length === 0} aria-label={palm.length > 0 ? `بإيدك ${held}، رجّعها` : 'إيدك فاضية'} className="sz-bus__palm">
          {palm.length > 0 && (
            <>
              <span className="sz-bus__notes" style={{ '--gaps': Math.max(palm.length - 1, 1) } as React.CSSProperties}>
                {palm.map((note, i) => (
                  <span key={i}>
                    <Note value={note} />
                  </span>
                ))}
              </span>
              <b className="sz-bus__total">{held}</b>
            </>
          )}
          {hint && <Sum hint={hint} fare={fare} />}
        </button>
        <button type="button" data-place="horn" aria-label="زمّور" className={cn('sz-bus__horn', toot && 'sz-bus__horn--now')}>
          <Horn />
        </button>
      </div>
      <div className="sz-bus__tray" data-focus-group="tray">
        {NOTES.map((note) => (
          <Pile key={note} note={note} count={tray[note]} asked={wanted === note} />
        ))}
      </div>
    </section>
  );
}
