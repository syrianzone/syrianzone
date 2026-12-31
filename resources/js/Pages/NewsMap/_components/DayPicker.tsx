import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { dayText, daysBetween, monthDays, monthOf, numericDay, yearOf, yearPeriod, yearsOf, type Period, type Reading } from '@/Domain/newsMap/time';
import { newsCount } from '@/Domain/newsMap/words';
import { cn } from '@/Lib/utils';
import { arrive } from '../_lib/motion';
import { LARGE } from './styles';

const WEEK = ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'];
const STEPS: Record<string, number> = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7, PageDown: 30, PageUp: -30 };
const BOX = 'min-h-11 min-w-0 rounded-lg border-[1.5px] border-border px-3 font-semibold transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary aria-pressed:bg-primary/10';
const ARROW = 'grid size-11 place-items-center rounded-lg transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35';

interface DayPickerProps {
  period: Period;
  reading: Reading;
  /** How many stories spoke on each day. */
  counts: readonly number[];
  onChoose: (period: Period) => void;
}

/** A whole year, or the days from one to another. A press on a day sets the end that is marked, and marks the other one. */
export function DayPicker({ period, reading, counts, onChoose }: DayPickerProps) {
  const [month, setMonth] = useState(() => monthOf(period.end - 1));
  const [setting, setSetting] = useState<'from' | 'to'>('from');
  const [focused, setFocused] = useState(period.end - 1);
  const grid = useRef<HTMLDivElement>(null);
  const shownMonth = useRef(month);
  const byKeys = useRef(true);

  useEffect(() => {
    if (shownMonth.current !== month && grid.current) arrive(grid.current, { opacity: 0, transform: `translateX(${month > shownMonth.current ? -18 : 18}px)` }, 260);
    shownMonth.current = month;
  }, [month]);
  useEffect(() => {
    if (byKeys.current) grid.current?.querySelector<HTMLElement>(`[data-day="${focused}"]`)?.focus({ preventScroll: true });
    byKeys.current = false;
  }, [focused, month]);

  const { title, lead, days } = monthDays(month);
  const most = Math.max(1, ...counts);
  const [from, to] = [period.end - period.span, period.end - 1];
  const stop = days.includes(focused) ? focused : days.findLast((day) => day >= 0 && day < reading.days);

  const press = (day: number) => {
    setFocused(day);
    onChoose(setting === 'from' ? daysBetween(day, Math.max(day, to)) : daysBetween(Math.min(day, from), day));
    setSetting(setting === 'from' ? 'to' : 'from');
  };
  const show = (day: number) => {
    setFocused(day);
    setMonth(monthOf(day));
  };
  const year = yearOf(period, reading);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step || stop === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(reading.days - 1, stop + step));
    byKeys.current = true;
    setFocused(next);
    setMonth(monthOf(next));
  };

  return (
    <>
      <div role="group" aria-label="السنة" className="mb-2 grid auto-cols-fr grid-flow-col gap-1.5">
        {yearsOf(reading).map((entry) => (
          <button
            key={entry}
            type="button"
            aria-pressed={year === entry}
            onClick={() => {
              const whole = yearPeriod(entry, reading);
              onChoose(whole);
              setSetting('from');
              show(whole.end - 1);
            }}
            className={cn(BOX, 'text-center tabular-nums')}
          >
            {entry}
          </button>
        ))}
      </div>
      <div role="group" aria-label="من يوم إلى يوم" className="mb-3 grid grid-cols-2 gap-1.5">
        {([['from', 'من', from], ['to', 'إلى', to]] as const).map(([end, word, day]) => (
          <button key={end} type="button" aria-pressed={setting === end} onClick={() => { setSetting(end); show(day); }} className={cn(BOX, 'flex items-center gap-2 text-start')}>
            <span className="text-sm text-muted-foreground">{word}</span>
            <bdi dir="ltr" className="tabular-nums">{numericDay(day)}</bdi>
          </button>
        ))}
      </div>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="الشهر السابق" disabled={month <= monthOf(0)} onClick={() => setMonth(month - 1)} className={ARROW}>
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
        <span aria-live="polite" className={cn(LARGE, 'text-2xl')}>{title}</span>
        <button type="button" aria-label="الشهر التالي" disabled={month >= monthOf(reading.days - 1)} onClick={() => setMonth(month + 1)} className={ARROW}>
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div ref={grid} role="group" aria-label="الأيام" onKeyDown={onKeyDown} className="grid grid-cols-7 gap-y-1">
        {WEEK.map((name) => <span key={name} aria-hidden="true" className="py-1 text-center text-sm font-semibold text-muted-foreground">{name}</span>)}
        {days.map((day, index) => {
          const outside = day < 0 || day >= reading.days;
          const inside = !outside && day >= from && day <= to;
          const count = outside ? 0 : counts[day] ?? 0;
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              disabled={outside}
              aria-pressed={inside}
              aria-label={outside ? dayText(day, reading) : `${dayText(day, reading)}، ${newsCount(count)}`}
              tabIndex={day === stop ? 0 : -1}
              onClick={() => press(day)}
              style={index === 0 ? { gridColumnStart: lead + 1 } : undefined}
              className={cn(
                'relative h-11 pb-2 text-base font-semibold tabular-nums transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                outside && 'font-normal text-muted-foreground opacity-45',
                !outside && !inside && 'rounded-lg hover:bg-accent hover:text-accent-foreground',
                inside && 'bg-accent text-accent-foreground',
                inside && (day === from || day === to) && 'rounded-lg bg-primary text-primary-foreground',
              )}
            >
              {index + 1}
              {count > 0 && (
                <span
                  className={cn('absolute bottom-1.5 left-1/2 h-[3px] max-w-6 -translate-x-1/2 rounded-full bg-warning', inside && (day === from || day === to) && 'bg-current')}
                  style={{ width: `${Math.max(14, (count / most) * 100)}%` }}
                />
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}
