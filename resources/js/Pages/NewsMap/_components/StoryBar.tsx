import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/Lib/utils';
import { OVER_MAP } from './styles';

const STEP = 'grid size-11 place-items-center rounded-xl transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 lg:size-12';

interface StoryBarProps {
  /** What one light of the drawing stands for, or a way around a closed road. */
  note: string;
  at: number;
  count: number;
  onStep: (by: 1 | -1) => void;
  share: ReactNode;
}

/** Under an open story: the one before it, the one after it, and sharing. */
export function StoryBar({ note, at, count, onStep, share }: StoryBarProps) {
  return (
    <div data-over-map className={cn(OVER_MAP, 'absolute inset-x-2.5 bottom-2.5 mx-auto grid max-w-fit min-w-[calc(100%-1.25rem)] grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-1 rounded-2xl p-1.5 text-center duration-300 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3 lg:inset-x-4 lg:bottom-3.5 lg:min-w-[min(32.5rem,calc(100%-2rem))]')}>
      <button type="button" aria-label="الخبر السابق" disabled={at <= 0} onClick={() => onStep(-1)} className={STEP}>
        <ChevronRight aria-hidden="true" className="size-5" />
      </button>
      <div className="min-w-0 px-1">
        {note && <p className="text-balance text-[0.9375rem] font-semibold leading-normal lg:text-base">{note}</p>}
        {count > 0 && <bdi dir="ltr" className="block text-sm tabular-nums text-muted-foreground">{at + 1} / {count}</bdi>}
      </div>
      <button type="button" aria-label="الخبر التالي" disabled={at >= count - 1} onClick={() => onStep(1)} className={STEP}>
        <ChevronLeft aria-hidden="true" className="size-5" />
      </button>
      {share}
    </div>
  );
}
