import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { BadgeCheck } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { kmTo, placeName, type Where } from '@/Domain/newsMap/places';
import { stepIndex, type Tales } from '@/Domain/newsMap/tales';
import { clockText, dateOf, dayText, type Reading } from '@/Domain/newsMap/time';
import type { Story } from '@/Domain/newsMap/types';
import { distanceText, onePerSource, placeText, sourceName } from '@/Domain/newsMap/words';
import { formatNumber } from '@/Lib/number';
import { useIsMobile } from '@/Lib/useIsMobile';
import { cn } from '@/Lib/utils';
import { useGlide } from '../_lib/useGlide';
import { MARK_TONE, NamedMark, ThingIcon } from './Marks';
import { StoryDetail } from './StoryDetail';
import { LARGE } from './styles';

interface StoryListProps {
  stories: readonly Story[];
  limit: number;
  open: Story | null;
  tales: Tales;
  where: Where;
  reading: Reading;
  /** What the list says when it has nothing. */
  empty: ReactNode;
  /** Ways to more news under the list. */
  further: ReactNode;
  onToggle: (story: Story) => void;
  onStep: (link: string) => void;
  onMore: () => void;
}

/** The stories in words, newest first, or nearest first around a town. The open one unfolds in its place; on a phone it stands first, right under its map. */
export function StoryList({ stories, limit, open, tales, where, reading, empty, further, onToggle, onStep, onMore }: StoryListProps) {
  const list = useRef<HTMLOListElement>(null);
  const small = useIsMobile('lg');
  const rows = useMemo(() => {
    const shown = stories.slice(0, limit);
    if (!open) return shown;
    const at = shown.findIndex((story) => tales.same(story, open));
    if (at >= 0 && !small) return shown.map((story, index) => (index === at ? open : story));
    return [open, ...shown.filter((_, index) => index !== at)];
  }, [stories, limit, open, small, tales]);
  const left = stories.length - limit;

  useGlide(list, rows.map((story) => story.link).join(), open?.link ?? null);
  // An open story is brought to the top of the list and stays there while more news arrives above it, until the reader scrolls.
  const brought = useRef<{ link: string; to: number } | null>(null);
  useLayoutEffect(() => {
    const element = list.current;
    const row = open && element?.querySelector<HTMLElement>('[data-open]');
    if (!element || !row) {
      brought.current = null;
      return;
    }
    if (brought.current?.link === open.link && brought.current.to !== element.scrollTop) return;
    element.scrollTop = row.offsetTop;
    brought.current = { link: open.link, to: element.scrollTop };
  }, [open, rows]);
  // Another place begins at its first story.
  const top = `${where.kind}${placeName(where)}`;
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [top]);

  return (
    <ol ref={list} aria-label="الأخبار" className="relative rounded-2xl bg-card [scrollbar-width:thin] lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      {stories.length === 0 && <li className="px-4 py-5 text-base leading-relaxed">{empty}</li>}
      {rows.map((story) => (
        <StoryRow key={story.link} story={story} isOpen={story === open} tales={tales} where={where} reading={reading} onToggle={onToggle} onStep={onStep} />
      ))}
      {left > 0 && <li className="p-3"><Button variant="outline" onClick={onMore} className="min-h-11 w-full rounded-xl text-base font-semibold">المزيد <span className="font-bold tabular-nums">{formatNumber(left)}</span></Button></li>}
      {further}
    </ol>
  );
}

interface StoryRowProps extends Pick<StoryListProps, 'tales' | 'where' | 'reading' | 'onToggle' | 'onStep'> {
  story: Story;
  isOpen: boolean;
}

function StoryRow({ story, isOpen, tales, where, reading, onToggle, onStep }: StoryRowProps) {
  const steps = useMemo(() => tales.steps(story), [tales, story]);
  const last = steps.at(-1);
  const sources = onePerSource(steps[stepIndex(steps, story.link)]?.links ?? []);
  const wentOn = last && stepIndex(steps, story.link) < steps.length - 1 ? last : null;
  const distance = where.kind === 'town' ? distanceText(kmTo(story, where.at), where.name) : '';
  return (
    <li
      data-story={story.link}
      data-open={isOpen ? '' : undefined}
      className={cn('border-b border-border last:border-b-0', isOpen && 'rounded-[0.875rem] border-transparent shadow-[inset_0_0_0_1.5px_currentColor]', isOpen && MARK_TONE[story.mark])}
    >
      <div className={cn(isOpen && 'rounded-[0.875rem] bg-current/8')}>
        <div className="text-card-foreground">
          <button type="button" aria-expanded={isOpen} onClick={() => onToggle(story)} className="group grid w-full grid-cols-[1.5rem_1fr] gap-x-3 gap-y-0.5 rounded-[0.875rem] px-3 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <ThingIcon thing={story.thing} className={cn('mt-1 size-[1.375rem]', MARK_TONE[story.mark])} />
            <span className={cn('text-pretty group-hover:text-primary', isOpen ? cn(LARGE, 'text-[1.4375rem] leading-snug') : 'line-clamp-3 text-base font-semibold leading-[1.65]')}>{isOpen ? story.title : story.short}</span>
            <span className={cn('col-start-2 flex flex-wrap gap-x-3 gap-y-1 text-sm', isOpen ? 'text-foreground/80' : 'text-muted-foreground')}>
              {distance && <span className="font-bold text-foreground">{distance}</span>}
              <span>{placeText(story, where)}</span>
              <time dateTime={story.toldAt}>{dayText(Math.floor(story.at), reading)}، {clockText(story.toldAt)}</time>
              {sources.length > 1 && (
                <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                  <BadgeCheck aria-hidden="true" className="size-4 shrink-0 text-success" />
                  {sources.map(sourceName).join('، ')}
                </span>
              )}
              {wentOn && !isOpen && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <NamedMark mark={wentOn.mark} className="size-2.5" />
                  آخر خبر عنه {lastDay(wentOn.at, story.at, reading)}
                </span>
              )}
            </span>
          </button>
          {isOpen && <StoryDetail story={story} steps={steps} reading={reading} onStep={onStep} />}
        </div>
      </div>
    </li>
  );
}

/** The year is said when the story went on into another one. */
function lastDay(at: number, from: number, reading: Reading): string {
  const text = dayText(Math.floor(at), reading);
  const year = dateOf(at).getUTCFullYear();
  return dateOf(from).getUTCFullYear() < year && !text.endsWith(String(year)) ? `${text} ${year}` : text;
}
