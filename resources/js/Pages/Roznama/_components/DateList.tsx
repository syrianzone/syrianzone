import type { ReactNode } from 'react';
import { eventDates, eventTokens, eventsByMonth, type WheelEvent } from '../_lib/yearWheel';

/** The numbered dates under month headings, in two columns where there is room. */
export default function DateList({ events, from, off, onSelect }: {
  events: WheelEvent[];
  from: number;
  off: number;
  onSelect: (day: number) => void;
}): ReactNode {
  if (events.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">لا تواريخ ظاهرة. فعّل فئة من الفئات أعلاه.</p>;
  }
  return (
    <div className="space-y-5 md:columns-2 md:gap-x-8 md:space-y-0 lg:columns-1 lg:space-y-5">
      {eventsByMonth(events, from).map((month) => (
        <section key={month.key} className="break-inside-avoid pb-5">
          <h3 className="border-b border-border pb-1.5 font-display text-lg font-extrabold text-foreground">{month.label}</h3>
          <ol>
            {month.events.map((event) => {
              const { fill, text } = eventTokens(event);
              const dates = eventDates(event, off);
              return (
                <li key={event.no} className="border-b border-border/60 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onSelect(Math.max(from, event.start))}
                    className="flex w-full items-start gap-3 rounded-md px-1 py-2.5 text-start transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums"
                      style={{ background: `hsl(var(${fill}))`, color: `hsl(var(${text}))` }}
                    >
                      {event.no}
                    </span>
                    <span className="min-w-0 text-sm leading-relaxed text-foreground">
                      <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{event.name}</span>
                      <span className="block">{dates.gregorian}</span>
                      <span className="block text-primary">{dates.hijri}</span>
                      {event.note && <span className="block text-[13px] text-muted-foreground">{event.note}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
