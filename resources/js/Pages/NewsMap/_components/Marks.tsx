import type { Mark } from '@/Domain/newsMap/types';
import { MARKS, markLabel } from '@/Domain/newsMap/topics';
import { cn } from '@/Lib/utils';
import { THING_SHAPES } from '../_map/thingShapes';

/** The state of a story is told by a shape and a colour together; the map draws the same shapes. */
export const MARK_TONE: Record<Mark, string> = {
  open: 'text-warning',
  started: 'text-warning',
  announced: 'text-success',
  stopped: 'text-destructive',
  needed: 'text-primary',
};

const SHAPE: Record<Mark, string> = {
  open: 'rounded-full bg-current',
  started: 'rounded-full border-2 border-dashed border-current',
  announced: 'rotate-45 scale-[.85] rounded-[3px] bg-current',
  stopped: 'rounded-[3px] bg-current',
  needed: 'rounded-full border-[2.5px] border-current',
};

export const MarkShape = ({ mark, className }: { mark: Mark; className?: string }) => (
  <span aria-hidden="true" className={cn('block size-3 shrink-0', MARK_TONE[mark], SHAPE[mark], className)} />
);

/** A mark with its meaning for those who do not see it. */
export const NamedMark = ({ mark, className }: { mark: Mark; className?: string }) => (
  <>
    <MarkShape mark={mark} className={className} />
    <span className="sr-only">{markLabel(mark)}</span>
  </>
);

export const AllMarks = () => (
  <span aria-hidden="true" className="flex w-7 shrink-0 flex-wrap justify-center gap-0.5">
    {MARKS.map(({ id }) => <MarkShape key={id} mark={id} className="size-2 [border-width:1.5px]" />)}
  </span>
);

/** What a story is about, in the shapes the map uses. */
export const ThingIcon = ({ thing, className }: { thing: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn('size-5 shrink-0', className)}>
    {(THING_SHAPES[thing] ?? []).map((shape) => <path key={shape} d={shape} />)}
  </svg>
);
