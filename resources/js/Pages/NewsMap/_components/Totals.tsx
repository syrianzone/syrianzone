import type { TotalKind } from '@/Domain/newsMap/types';
import { roundedDown, totalText } from '@/Domain/newsMap/words';
import { cn } from '@/Lib/utils';
import { LARGE } from './styles';

/** What came back to people, only by the numbers the announcements give. A press shows the announcements behind a number. */
export function Totals({ totals, chosen, onChoose }: { totals: readonly { what: TotalKind; count: number }[]; chosen: TotalKind | null; onChoose: (what: TotalKind) => void }) {
  if (totals.length === 0) return null;
  const alone = totals.length === 1;
  return (
    <div role="group" aria-label="ما عاد إلى الناس" className="mb-2.5 grid auto-cols-fr grid-flow-col gap-2">
      {totals.map(({ what, count }) => (
        <button
          key={what}
          type="button"
          aria-pressed={chosen === what}
          onClick={() => onChoose(what)}
          className={cn(
            'rounded-2xl border-[1.5px] border-transparent bg-warning/10 px-3 py-2.5 text-start transition-colors hover:bg-warning/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-warning',
            alone ? 'flex min-h-13 flex-wrap items-baseline gap-x-2.5' : 'grid min-h-22 content-start gap-1',
          )}
        >
          <span className={cn(LARGE, 'whitespace-nowrap text-[1.75rem] leading-tight text-warning')}>{roundedDown(count)}</span>
          <span className="text-sm font-semibold leading-snug">{totalText(what, count)}</span>
        </button>
      ))}
    </div>
  );
}
