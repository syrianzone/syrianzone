import { useState } from 'react';
import { ChevronDown, LayoutGrid } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import { TOPICS, type TopicId } from '@/Domain/newsMap/topics';
import { newsCount } from '@/Domain/newsMap/words';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';
import { ThingIcon } from './Marks';
import { CHOICE, PANEL, PICKER } from './styles';

interface TopicPickerProps {
  chosen: readonly TopicId[];
  counts: Record<TopicId, number>;
  all: number;
  /** How many stories stand in the list now. */
  shown: number;
  /** When nothing is left, the next longer time that has something. */
  wider: { label: string; count: number; choose: () => void } | null;
  onToggle: (topic: TopicId | null) => void;
}

const showText = (count: number) => (count === 0 ? 'لا أخبار، أغلق' : `اعرض ${count === 1 ? 'الخبر' : count === 2 ? 'الخبرين' : newsCount(count)}`);

/** What the reader cares about: as many subjects as wanted. */
export function TopicPicker({ chosen, counts, all, shown, wider, onToggle }: TopicPickerProps) {
  const [open, setOpen] = useState(false);
  const first = TOPICS.find((topic) => chosen.includes(topic.id));
  const finish = () => {
    setOpen(false);
    wider?.choose();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger data-chosen={first ? '' : undefined} className={PICKER}>
        {first ? <ThingIcon thing={first.icon} className="text-primary" /> : <LayoutGrid aria-hidden="true" className="size-5 shrink-0 text-primary" />}
        <span className="min-w-0 flex-1 truncate leading-loose">{first?.label ?? 'كل المجالات'}</span>
        {chosen.length > 1 && <bdi dir="ltr" className="text-sm font-bold text-primary">+{chosen.length - 1}</bdi>}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} collisionPadding={12} aria-label="المجالات" className={cn(PANEL, 'w-[min(26rem,calc(100vw-1.5rem))]')}>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" aria-pressed={!first} onClick={() => onToggle(null)} className={cn(CHOICE, 'col-span-2')}>
            <LayoutGrid aria-hidden="true" className="size-5 text-primary" />
            كل المجالات
            <Count value={all} />
          </button>
          {TOPICS.map((topic) => (
            <button key={topic.id} type="button" aria-pressed={chosen.includes(topic.id)} onClick={() => onToggle(topic.id)} className={cn(CHOICE, 'last:col-span-2')}>
              <ThingIcon thing={topic.icon} className="text-primary" />
              {topic.label}
              <Count value={counts[topic.id]} />
            </button>
          ))}
        </div>
        <Button size="xl" onClick={finish} className="mt-2.5 w-full rounded-xl text-[1.0625rem] font-bold">
          {wider ? `${wider.label}: ${newsCount(wider.count)}` : showText(shown)}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export const Count = ({ value }: { value: number }) => <span className="text-[0.9375rem] font-bold tabular-nums opacity-80">{formatNumber(value)}</span>;
