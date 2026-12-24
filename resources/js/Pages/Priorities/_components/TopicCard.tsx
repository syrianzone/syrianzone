import { useId, useState } from 'react';
import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { BUDGET_LIMIT, type Topic } from '../data';
import { STEP, countPoints } from '../_lib/plan';
import { tileToken } from '../_lib/tiles';
import { TOPIC_ICONS } from './topicIcons';

// aria-disabled, not disabled, so the button pressed down to the end keeps focus.
const STEP_BUTTON = 'size-11 shrink-0 rounded-full bg-muted aria-disabled:cursor-not-allowed aria-disabled:opacity-50 sm:size-10';

interface Props {
  topic: Topic;
  selected: string[];
  /** A plan opened from someone's link is read, not edited. */
  readOnly: boolean;
  onStep: (direction: 1 | -1) => void;
  onPoints: (value: number) => void;
  onToggleSubFile: (id: string) => void;
}

/** One file: its points, and folded under its name what it covers and its sub-files. */
export default function TopicCard({ topic, selected, readOnly, onStep, onPoints, onToggleSubFile }: Props) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const Icon = TOPIC_ICONS[topic.id];
  const chosen = topic.subFiles.filter((sub) => selected.includes(sub.id)).length;

  return (
    <div className="rounded-2xl bg-muted/35 p-4 transition-colors duration-200 hover:bg-muted/45"
      style={{ '--tile': `var(${tileToken(topic.id)})`, '--points': `${topic.points}%` } as React.CSSProperties}>
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[hsl(var(--tile)/0.12)] text-[hsl(var(--tile))]">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="text-[15px] font-bold leading-snug text-foreground sm:text-base">{topic.name}</h4>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={detailsId}
            className="flex min-h-8 items-center gap-1 text-start text-[13px] font-semibold text-primary hover:underline"
          >
            <span>الملفات الفرعية{chosen > 0 && ` (${chosen})`}<span className="sr-only">: {topic.shortName}</span></span>
            <ChevronDown className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
          </button>
        </div>
        <span className="sz-display shrink-0 text-2xl tabular-nums text-foreground" dir="ltr" aria-hidden="true">{topic.points}%</span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        {!readOnly && (
          <Button type="button" variant="ghost" size="icon" className={STEP_BUTTON}
            aria-label={`أنقص ${topic.shortName} ${STEP} نقاط`} aria-disabled={topic.points === 0} onClick={() => topic.points > 0 && onStep(-1)}>
            <Minus aria-hidden="true" />
          </Button>
        )}
        <input
          type="range"
          aria-label={`نسبة ${topic.shortName}`}
          aria-valuetext={countPoints(topic.points)}
          min={0}
          max={BUDGET_LIMIT}
          value={topic.points}
          disabled={readOnly}
          onChange={(event) => onPoints(Number(event.target.value))}
          className="sz-points-range min-w-0 flex-1"
        />
        {!readOnly && (
          <Button type="button" variant="ghost" size="icon" className={STEP_BUTTON}
            aria-label={`زِد ${topic.shortName} ${STEP} نقاط`} aria-disabled={topic.points === BUDGET_LIMIT} onClick={() => topic.points < BUDGET_LIMIT && onStep(1)}>
            <Plus aria-hidden="true" />
          </Button>
        )}
      </div>

      <div id={detailsId} hidden={!open} className="mt-3 border-t border-border/60 pt-4">
        <p className="text-sm leading-relaxed text-muted-foreground">{topic.desc}</p>
        <fieldset disabled={readOnly} className="mt-4">
          <legend className="mb-2 text-sm font-bold text-foreground">الملفات الفرعية الأكثر إلحاحاً:</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {topic.subFiles.map((sub) => {
              const checked = selected.includes(sub.id);
              return (
                <label
                  key={sub.id}
                  className={cn('flex items-start gap-2.5 rounded-lg p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
                    checked ? 'bg-[hsl(var(--tile)/0.1)] ring-1 ring-[hsl(var(--tile)/0.5)]' : cn('bg-card', !readOnly && 'hover:bg-background'),
                    !readOnly && 'cursor-pointer')}
                >
                  <input type="checkbox" checked={checked} onChange={() => onToggleSubFile(sub.id)} className="sr-only" />
                  <span aria-hidden="true"
                    className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm border',
                      checked ? 'border-transparent bg-[hsl(var(--tile))] text-card' : 'border-input bg-background')}>
                    {checked && <Check className="size-3.5 stroke-[3]" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold leading-snug text-foreground">{sub.name}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">{sub.desc}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
