import { useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { lastDays, periodText, presetOf, presets, shortPeriodText, type Period, type Reading } from '@/Domain/newsMap/time';
import { cn } from '@/Lib/utils';
import { isStill, SOFT } from '../_lib/motion';
import { DayPicker } from './DayPicker';
import { PANEL } from './styles';

const TAB = 'relative isolate min-h-11 flex-1 whitespace-nowrap rounded-[0.625rem] px-1.5 text-[0.9375rem] font-semibold text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-card aria-pressed:text-foreground dark:text-foreground dark:aria-pressed:bg-primary dark:aria-pressed:text-primary-foreground sm:px-4 sm:text-base';

interface PeriodPickerProps {
  period: Period;
  reading: Reading;
  perDay: () => number[];
  onChoose: (period: Period) => void;
  onOpenDays: () => void;
}

/** The time: four usual ones, or a year or any days from the calendar. */
export function PeriodPicker({ period, reading, perDay, onChoose, onOpenDays }: PeriodPickerProps) {
  const [open, setOpen] = useState(false);
  const preset = presetOf(period, reading);
  const pill = useRef<HTMLSpanElement>(null);
  const stood = useRef<DOMRect | null>(null);

  // The pill glides from the time that was chosen to the one that is.
  useLayoutEffect(() => {
    const element = pill.current;
    const now = element?.getBoundingClientRect() ?? null;
    const before = stood.current;
    stood.current = now;
    if (!element || !now || !before || isStill() || before.width === 0) return;
    const [left, right] = [before.left - now.left, now.right - before.right];
    if (Math.abs(left) + Math.abs(right) <= 1) return;
    // The chosen button takes its own colour once the pill has arrived under it.
    const button = element.parentElement!;
    button.style.backgroundColor = 'transparent';
    const glide = element.animate([{ left: `${left}px`, right: `${right}px` }, { left: '0px', right: '0px' }], { duration: 340, easing: SOFT });
    glide.onfinish = glide.oncancel = () => { button.style.backgroundColor = ''; };
  }, [preset?.span, open]);

  const back = <span ref={pill} className="absolute inset-0 -z-10 rounded-[0.625rem] bg-card shadow dark:bg-primary" />;
  return (
    <div role="group" aria-label="المدة" className="flex w-full rounded-2xl bg-muted p-1 lg:w-auto">
      {presets(reading).map(({ span, label }) => (
        <button key={span} type="button" aria-pressed={preset?.span === span} onClick={() => onChoose(lastDays(span, reading))} className={TAB}>
          {preset?.span === span && back}
          {label}
        </button>
      ))}
      <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) onOpenDays(); }}>
        <PopoverTrigger aria-label={preset ? 'اختر الأيام' : `الأيام: ${periodText(period, reading)}`} aria-pressed={!preset} className={cn(TAB, 'inline-flex items-center justify-center gap-2 px-3 sm:px-3', preset ? 'max-w-13' : 'max-[32.5rem]:max-w-13')}>
          {!preset && back}
          <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
          {!preset && <span className="max-[32.5rem]:hidden"><bdi dir="rtl">{shortPeriodText(period, reading)}</bdi></span>}
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={10} collisionPadding={12} onOpenAutoFocus={(event) => event.preventDefault()} aria-label="اختر الأيام" className={cn(PANEL, 'w-[min(22.25rem,calc(100vw-1.5rem))] p-3.5')}>
          <DayPicker period={period} reading={reading} counts={perDay()} onChoose={onChoose} />
        </PopoverContent>
      </Popover>
    </div>
  );
}
