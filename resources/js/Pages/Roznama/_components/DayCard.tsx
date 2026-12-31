import { CalendarPlus } from 'lucide-react';
import { Node } from '@/Components/brand/Node';
import { Button } from '@/Components/ui/button';
import {
  SEASON_LABELS, eventTokens, gregorianText, hijriText, relativeText, seasonOf, utc, weekdayName, type WheelEvent,
} from '../_lib/yearWheel';

/** What falls on the chosen day — open Al-Madar editorial summary separated by a hairline. */
export default function DayCard({ day, today, off, events, onAdd }: {
  day: number;
  today: number;
  off: number;
  events: WheelEvent[];
  /** Null while looking at a shared wheel. */
  onAdd: (() => void) | null;
}) {
  const onDay = events.filter((e) => e.start <= day && e.end >= day);
  return (
    <section
      aria-label="اليوم المختار"
      className="flex flex-col gap-4 border-b border-border pb-6"
    >
      <div aria-live="polite" className="min-w-0">
        <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-primary">
          <Node size="xs" />
          <span>اليوم المختار</span>
          <span className="text-muted-foreground" aria-hidden="true">·</span>
          <span className="text-muted-foreground">{relativeText(day, today)}</span>
        </div>
        <h2 className="font-display text-2xl font-extrabold leading-tight text-foreground md:text-[28px]">
          {weekdayName(day)} {gregorianText(day)} {utc(day).getUTCFullYear()}
        </h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[15px]">
          <span className="font-bold text-primary">{hijriText(day, off, true)} هـ</span>
          <span className="text-border" aria-hidden="true">·</span>
          <span className="text-muted-foreground">فصل {SEASON_LABELS[seasonOf(day)]}</span>
        </p>
        {onDay.length > 0 && (
          <ul className="mt-3 grid gap-1.5">
            {onDay.map((e) => (
              <li key={e.no} className="flex items-baseline gap-2 text-[15px] text-foreground">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-foreground/20"
                  style={{ background: `hsl(var(${eventTokens(e).fill}))` }}
                />
                <span className="[overflow-wrap:anywhere]">
                  <b>{e.name}</b>
                  {e.note && <span className="text-[13px] text-muted-foreground"> ({e.note})</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {onAdd && (
        <div>
          <Button type="button" className="h-11 gap-2 px-5 font-bold" onClick={onAdd}>
            <CalendarPlus aria-hidden="true" />
            أضف موعداً في هذا اليوم
          </Button>
        </div>
      )}
    </section>
  );
}
