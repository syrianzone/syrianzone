import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { barCount, barEnd, endOf, momentText, periodText, startOf, type Period, type Reading } from '@/Domain/newsMap/time';
import { cn } from '@/Lib/utils';
import { arrive } from '../_lib/motion';
import { LARGE, OVER_MAP } from './styles';

interface MapBarProps {
  period: Period;
  reading: Reading;
  /** The moment the reader pulled the time back to, or null for the whole period. */
  moment: number | null;
  /** How many announcements stand behind each bar. */
  bars: readonly number[];
  loading: boolean;
  onMoment: (moment: number | null) => void;
  nearMe: ReactNode;
  share: ReactNode;
}

/** Under the map: what is around the reader, the time as bars that can be pulled back, and sharing. */
export function MapBar({ period, reading, moment, bars, loading, onMoment, nearMe, share }: MapBarProps) {
  const now = moment ?? endOf(period, reading);
  const last = barCount(period) - 1;
  const reached = Math.min(last, Math.max(0, Math.ceil(((now - startOf(period, reading)) / period.span) * (last + 1) - 1e-6) - 1));
  const most = Math.max(1, ...bars);
  const text = momentText(now, period, reading);
  const date = useRef<HTMLSpanElement>(null);
  const said = useRef(text);
  useLayoutEffect(() => {
    if (said.current !== text && moment === null && date.current) arrive(date.current, { opacity: 0 }, 260);
    said.current = text;
  }, [text, moment]);

  return (
    <div data-over-map className={cn(OVER_MAP, 'absolute inset-x-2.5 bottom-2.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-2xl px-3 py-2 lg:inset-x-4 lg:bottom-3.5 lg:grid-cols-[auto_minmax(0,1fr)_minmax(9.5rem,max-content)_auto] lg:gap-x-3.5 lg:px-3.5 lg:py-2.5')}>
      <div className="col-start-1 row-span-2 row-start-1 lg:row-span-1">{nearMe}</div>
      <div className="relative col-start-2 row-start-2 h-8 rounded-md has-focus-visible:ring-2 has-focus-visible:ring-ring lg:row-start-1 lg:h-13">
        <div aria-hidden="true" className={cn('flex h-full items-end justify-between', bars.length <= 92 ? 'gap-px' : 'lg:gap-px')}>
          {bars.map((count, index) => (
            <span
              key={index}
              className={cn('min-w-0 max-w-9 flex-1 rounded-t-[3px] transition-[height,background-color] duration-300 motion-reduce:transition-none', index <= reached ? 'bg-warning' : 'bg-muted-foreground/35')}
              style={{ height: count ? `max(3px, ${(count / most) * 100}%)` : '1.5px' }}
            />
          ))}
        </div>
        <input
          type="range"
          aria-label="الوقت"
          aria-valuetext={moment === null ? periodText(period, reading) : text}
          min={0}
          max={last}
          step={1}
          value={reached}
          disabled={loading}
          onChange={(event) => {
            const bar = Number(event.target.value);
            onMoment(bar >= last ? null : barEnd(bar, period, reading));
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      <span ref={date} className={cn(LARGE, 'col-start-2 row-start-1 truncate text-xl leading-tight lg:col-start-3 lg:text-end lg:text-2xl')}>{text}</span>
      <div className="col-start-3 row-span-2 row-start-1 lg:col-start-4 lg:row-span-1">{share}</div>
    </div>
  );
}
