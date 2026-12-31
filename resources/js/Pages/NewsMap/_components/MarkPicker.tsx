import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { MARKS, markLabel } from '@/Domain/newsMap/topics';
import type { Mark } from '@/Domain/newsMap/types';
import { cn } from '@/Lib/utils';
import { AllMarks, MarkShape } from './Marks';
import { CHOICE, PANEL, PICKER } from './styles';
import { Count } from './TopicPicker';

/** The state of the news, and the key to the map's shapes. */
export function MarkPicker({ chosen, counts, onChoose }: { chosen: Mark | null; counts: Record<Mark, number>; onChoose: (mark: Mark | null) => void }) {
  const [open, setOpen] = useState(false);
  const choose = (mark: Mark | null) => {
    setOpen(false);
    onChoose(mark);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger data-chosen={chosen ? '' : undefined} className={PICKER}>
        {chosen ? <MarkShape mark={chosen} /> : <AllMarks />}
        <span className="min-w-0 flex-1 truncate leading-loose">{chosen ? markLabel(chosen) : 'كل الحالات'}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} collisionPadding={12} aria-label="الحالة" className={cn(PANEL, 'grid w-[min(18.5rem,calc(100vw-1.5rem))] gap-1')}>
        {MARKS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={chosen === id} onClick={() => choose(id)} className={CHOICE}>
            <MarkShape mark={id} className="justify-self-center" />
            {label}
            <Count value={counts[id]} />
          </button>
        ))}
        {chosen && (
          <button type="button" onClick={() => choose(null)} className={cn(CHOICE, 'grid-cols-1 text-center text-primary')}>كل الحالات</button>
        )}
      </PopoverContent>
    </Popover>
  );
}
