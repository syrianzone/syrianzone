import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Link } from '@inertiajs/react';
import { guidesOf } from '@/Domain/newsMap/places';
import { shownSteps, stepIndex, type TaleStep } from '@/Domain/newsMap/tales';
import { dateOf, dayText, type Reading } from '@/Domain/newsMap/time';
import { ministriesIn } from '@/Domain/newsMap/topics';
import type { Story } from '@/Domain/newsMap/types';
import { exactness, newsCount, onePerSource, sourceLinkText } from '@/Domain/newsMap/words';
import { cn } from '@/Lib/utils';
import { NamedMark } from './Marks';

const LINK = 'inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-4 hover:no-underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface StoryDetailProps {
  story: Story;
  steps: readonly TaleStep[];
  reading: Reading;
  onStep: (link: string) => void;
}

/** Under an open story: what happened in order, how exactly the source named the place, the source itself, and the site's own pages about it. */
export function StoryDetail({ story, steps, reading, onStep }: StoryDetailProps) {
  return (
    <div className="px-3 pb-3.5 ps-12 text-[0.9375rem] leading-[1.7]">
      {steps.length > 1 && <Steps story={story} steps={steps} reading={reading} onStep={onStep} />}
      <p className="mb-2">{exactness(story)}</p>
      <div className="flex flex-wrap gap-x-5">
        {onePerSource(steps[stepIndex(steps, story.link)]?.links ?? [story.link]).map((link) => (
          <a key={link} href={link} target="_blank" rel="noopener noreferrer" className={LINK}>
            {sourceLinkText(link)}
            <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        ))}
        {[...ministriesIn(story), ...guidesOf(story)].map(({ href, label }) => <Link key={href} href={href} className={LINK}>{label}</Link>)}
      </div>
    </div>
  );
}

function Steps({ story, steps, reading, onStep }: StoryDetailProps) {
  const [whole, setWhole] = useState(false);
  const current = stepIndex(steps, story.link);
  const shown = whole ? steps.map((_, index) => index) : shownSteps(steps, current);
  // A story of two years writes the year on every step.
  const manyYears = steps[0].toldAt.slice(0, 4) !== steps.at(-1)!.toldAt.slice(0, 4);
  const day = (step: TaleStep) => {
    const text = dayText(Math.floor(step.at), reading);
    const year = String(dateOf(step.at).getUTCFullYear());
    return manyYears && !text.endsWith(year) ? `${text} ${year}` : text;
  };
  return (
    <ol aria-label="ما حدث بالترتيب" className="mb-3">
      {shown.map((index, i) => {
        const step = steps[index];
        const between = index - (shown[i - 1] ?? -1) - 1;
        const here = index === current;
        return [
          between > 0 && (
            <li key="between" className="relative before:absolute before:-bottom-2 before:start-[5px] before:top-2 before:border-s-2 before:border-dashed before:border-border">
              <button type="button" onClick={() => setWhole(true)} className="min-h-11 ps-6 text-start font-semibold text-primary hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {newsCount(between)} بينها
              </button>
            </li>
          ),
          <li key={step.link} className={cn('relative', i < shown.length - 1 && 'before:absolute before:-bottom-3 before:start-[5px] before:top-7 before:w-0.5 before:rounded before:bg-border')}>
            <button
              type="button"
              aria-current={here ? 'step' : undefined}
              onClick={() => { if (!here) onStep(step.link); }}
              className="group grid min-h-11 w-full grid-cols-[0.8125rem_minmax(0,1fr)] gap-x-3 py-1.5 text-start focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current]:cursor-default"
            >
              <span className="mt-1.5"><NamedMark mark={step.mark} className="relative" /></span>
              <time dateTime={step.toldAt} className={cn('text-sm font-semibold', here ? 'text-foreground' : 'text-foreground/80')}>{day(step)}</time>
              <span className={cn('col-start-2 line-clamp-2 leading-relaxed', here ? 'font-bold' : 'group-hover:text-primary')}>{here ? 'هذا الخبر' : step.title}</span>
            </button>
          </li>,
        ];
      })}
    </ol>
  );
}
