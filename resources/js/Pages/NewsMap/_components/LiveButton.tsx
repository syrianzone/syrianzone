import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { clockText, dayNumber, numericDay, todayInDamascus } from '@/Domain/newsMap/time';
import { newNewsCount } from '@/Domain/newsMap/words';
import { cn } from '@/Lib/utils';
import type { Stories } from '../_lib/useStories';

/** When the news was last read. A press asks again; news that arrived by itself waits here for a press. */
export function LiveButton({ live, readAt }: { live: Stories['live']; readAt: string }) {
  const { state, fresh, ask } = live;
  /** Known only in the browser: a saved copy of the page can be days old. */
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(todayInDamascus()), [readAt, state]);
  const lastRead = today && !readAt.startsWith(today) ? `${numericDay(dayNumber(readAt))}، ${clockText(readAt)}` : clockText(readAt);
  const text = state === 'asking' ? 'يحدّث…'
    : state === 'waiting' ? newNewsCount(fresh)
      : state === 'none' ? 'لا جديد'
        : state === 'failed' ? 'تعذّر التحديث. أعد المحاولة' : `آخر تحديث ${lastRead}`;
  return (
    <button
      type="button"
      onClick={ask}
      className={cn(
        'inline-flex min-h-11 items-center gap-2.5 rounded-xl border-[1.5px] px-3.5 text-[0.9375rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        state === 'waiting' ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
          : state === 'failed' ? 'border-destructive/60 bg-destructive/10 hover:bg-destructive/20' : 'border-success/45 bg-success/10 hover:bg-success/20',
      )}
    >
      <RefreshCw aria-hidden="true" className={cn('size-[1.125rem] shrink-0', state === 'asking' && 'motion-safe:animate-spin', state === 'failed' ? 'text-destructive' : state !== 'waiting' && 'text-success')} />
      <span role="status">{text}</span>
    </button>
  );
}
