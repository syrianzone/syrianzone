import { useId, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { searchTowns, suggestedTowns, type Town } from '@/Domain/atlas/towns';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';

const SUGGESTED = 6;
/** More names than anyone reads; a longer word narrows them. */
const MOST = 100;
const ROW = 'flex min-h-12 w-full rounded-lg px-3 py-2.5 text-start hover:bg-nights-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-nights-accent';

/** The search box and its results. With nothing typed it offers a few towns, unless one is already open. */
export function TownSearch({ towns, open, onPick }: { towns: Town[] | null; open: boolean; onPick: (town: Town) => void }) {
  const [query, setQuery] = useState('');
  const statusId = useId();
  const typed = query.trim() !== '';
  const suggested = useMemo(() => (towns ? suggestedTowns(towns, SUGGESTED) : []), [towns]);
  const results = useMemo(() => (towns ? searchTowns(towns, query, MOST + 1) : []), [towns, query]);
  const count = results.length > MOST ? `أكثر من ${MOST}` : String(results.length);

  function pick(town: Town) {
    setQuery('');
    onPick(town);
  }

  return (
    <form
      role="search"
      className="relative"
      onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
      onSubmit={(event) => {
        event.preventDefault();
        if (typed && results[0]) pick(results[0]);
      }}
    >
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-nights-muted" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          enterKeyHint="search"
          aria-label="اسم بلدتك أو قريتك"
          aria-describedby={statusId}
          placeholder="اسم بلدتك أو قريتك"
          className="h-[52px] w-full [color-scheme:dark] rounded-[10px] border border-nights-land-line bg-nights-surface pe-4 ps-12 text-[17px] text-nights-ink placeholder:text-nights-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nights-accent"
        />
      </div>
      <div className={typed ? 'absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-[10px] border border-nights-land-line bg-nights-surface shadow-2xl' : undefined}>
        <p id={statusId} role="status" className={typed && towns ? 'px-4 pb-1 pt-3 text-sm text-nights-muted' : 'sr-only'}>
          {typed && towns ? (results.length ? `النتائج: ${count}` : 'لم نجد هذا الاسم. جرّب كتابته بشكل آخر.') : ''}
        </p>
        {typed && results.length > 0 && (
          <ul className="max-h-[min(400px,50svh)] overflow-y-auto overscroll-contain p-1 [scrollbar-color:hsl(var(--nights-land-line))_transparent]">
            {results.slice(0, MOST).map((town) => (
              <li key={town.code}>
                <button type="button" onClick={() => pick(town)} className={`${ROW} flex-col`}>
                  <bdi className="text-base font-semibold">{town.name}</bdi>
                  <span className="text-sm text-nights-muted">{town.place}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!typed && !open && (
        <ul className="mt-2.5">
          {suggested.map((town, i) => (
            <li key={town.code} className={i > 2 ? 'max-lg:hidden' : undefined}>
              <button type="button" onClick={() => pick(town)} className={`${ROW} items-baseline justify-between gap-3`}>
                <bdi className="shrink-0 text-base font-semibold">{town.name}</bdi>
                <span className="text-end text-sm text-nights-muted">محافظة {GOVERNORATES_BY_ID[town.governorateId].nameAr}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
