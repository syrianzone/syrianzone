import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import type { Town } from '@/Domain/atlas/towns';
import { FIRST_OPTIONS, placeName, searchPlaces, type Where } from '@/Domain/newsMap/places';
import { cn } from '@/Lib/utils';
import { arrive } from '../_lib/motion';
import { PANEL } from './styles';

const MOST = 200;

interface PlacePickerProps {
  place: Where;
  towns: readonly Town[] | null;
  townsFailed: boolean;
  onAskTowns: () => void;
  onChoose: (where: Where) => void;
}

/** The place in the page's title. Pressed, it asks for another: Syria, a governorate, any town, or a country abroad. */
export function PlacePicker({ place, towns, townsFailed, onAskTowns, onChoose }: PlacePickerProps) {
  const [open, setOpen] = useState(false);
  const name = placeName(place);
  const words = useRef<HTMLSpanElement>(null);
  const said = useRef(name);
  useLayoutEffect(() => {
    if (said.current !== name && words.current) arrive(words.current, { opacity: 0, transform: 'translateY(.18em)' });
    said.current = name;
  }, [name]);

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next && townsFailed) onAskTowns(); }}>
      <PopoverTrigger className="inline-flex max-w-full items-center gap-3 rounded-2xl border-[1.5px] border-border bg-card px-4 pb-1.5 pt-0.5 text-start text-primary transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=open]:border-primary">
        <span ref={words}>{name}</span>
        <ChevronDown aria-hidden="true" className="size-6 shrink-0" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} collisionPadding={12} aria-label="اختر مكاناً" className={cn(PANEL, 'w-[min(28.75rem,calc(100vw-1.5rem))] font-sans')}>
        <PlaceSearch towns={towns} townsFailed={townsFailed} onChoose={(where) => { setOpen(false); onChoose(where); }} />
      </PopoverContent>
    </Popover>
  );
}

function PlaceSearch({ towns, townsFailed, onChoose }: Pick<PlacePickerProps, 'towns' | 'townsFailed' | 'onChoose'>) {
  const id = useId();
  const [query, setQuery] = useState('');
  const typed = query.trim() !== '';
  const options = useMemo(() => (typed ? searchPlaces(query, towns ?? [], MOST) : FIRST_OPTIONS), [query, typed, towns]);
  const [at, setAt] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  const optionId = (index: number) => `${id}-${index}`;

  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const count = options.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count) setAt((before) => (event.key === 'ArrowDown' ? (before + 1) % count : (before <= 0 ? count : before) - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (options[at]) onChoose(options[at].where);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2.5 rounded-xl border-[1.5px] border-input bg-background px-3.5 focus-within:ring-2 focus-within:ring-ring">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={options[at] ? optionId(at) : undefined}
          aria-label="مدينة أو قرية أو بلد"
          placeholder="مدينة أو قرية أو بلد"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setAt(event.target.value.trim() ? 0 : -1); }}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label="الأماكن"
        className={cn('mt-2.5 max-h-[min(24rem,52vh)] overflow-y-auto [scrollbar-width:thin]', !typed && 'grid grid-cols-2 gap-0.5 sm:grid-cols-3')}
      >
        {options.map((option, index) => (
          <li
            key={option.key}
            id={optionId(index)}
            role="option"
            aria-selected={index === at}
            onClick={() => onChoose(option.where)}
            className="flex min-h-11 cursor-pointer items-baseline justify-between gap-3 rounded-lg px-3 py-2.5 leading-normal transition-colors hover:bg-accent hover:text-accent-foreground aria-selected:bg-accent aria-selected:text-accent-foreground"
          >
            <span className="text-base font-semibold">{option.name}</span>
            {option.detail && <span className="text-sm opacity-80">{option.detail}</span>}
          </li>
        ))}
      </ul>
      {typed && (!towns || options.length === 0) && (
        <p role="status" className="px-3 py-2.5 text-base text-muted-foreground">
          {towns ? 'لا مكان بهذا الاسم' : townsFailed ? 'تعذّر تحميل قائمة المدن' : 'يحمّل قائمة المدن…'}
        </p>
      )}
    </>
  );
}
