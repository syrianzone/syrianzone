import { memo, useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/Lib/utils';
import { figureOf, swatchFor, type AtlasIndicator } from '@/Domain/atlas/indicators';
import type { AtlasLevel, AtlasUnit } from '@/Domain/atlas/units';

export interface UnitRow {
  unit: AtlasUnit;
  value: number | undefined;
  /** The governorate's name, shown under a district in the ranked (ungrouped) list. */
  parentName?: string;
}

export interface UnitGroup {
  /** The governorate's unit id, or `all` for the ungrouped list. */
  id: string;
  /** Shown as a sticky heading when the list is grouped. */
  heading?: { name: string; total: number | undefined };
  rows: UnitRow[];
}

/**
 * Every unit of the level shown, ranked or in the official order: the
 * keyboard and screen-reader route to the map (accessibility.md § Maps). Each
 * row's bar takes the same class token as the unit's fill, so the list
 * doubles as the legend in context. Below `lg` the selected row opens its
 * card inline (`detail`), so a phone never loses its place.
 *
 * Memoized: hovering a unit or changing the comparison must not rebuild the
 * list; only the search, the level, the measure and the selection change it.
 */
export const UnitList = memo(function UnitList({
  groups,
  indicator,
  level,
  loading,
  selectedId,
  max,
  onSelect,
  onHover,
  detail,
  panelProps,
}: {
  groups: UnitGroup[];
  indicator: AtlasIndicator;
  level: AtlasLevel;
  /** The live values are still loading. */
  loading: boolean;
  selectedId: string | null;
  /** The largest value shown, for the bars' lengths. */
  max: number;
  onSelect: (unitId: string) => void;
  /** Previews the unit and outlines it on the map; `null` clears it. */
  onHover: (unitId: string | null) => void;
  /** The selected unit's card, when it opens inside the list (below `lg`). */
  detail: ReactNode;
  panelProps?: HTMLAttributes<HTMLDivElement>;
}) {
  // A unit picked on the map may be scrolled out of the list: bring its row
  // into view by scrolling the list alone. Below lg the list is part of the
  // page, and scrolling the page would carry the map off screen, so it stays.
  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    const list = listRef.current;
    const row = selectedId === null ? undefined : rowRefs.current.get(selectedId);
    if (!list || !row || getComputedStyle(list).overflowY === 'visible') return;

    const rowBox = row.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    // A group's heading sticks to the top of the list and would cover the row.
    const top = listBox.top + (row.closest('section')?.querySelector('h2')?.offsetHeight ?? 0);
    if (rowBox.top < top) list.scrollTop -= top - rowBox.top;
    else if (rowBox.bottom > listBox.bottom) list.scrollTop += rowBox.bottom - listBox.bottom;
  }, [selectedId]);

  const empty = groups.every((group) => group.rows.length === 0);

  return (
    <div ref={listRef} {...panelProps} className="focus-visible:outline-none lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
      {empty ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">لا توجد نتائج مطابقة لبحثك.</p>
      ) : (
        groups.map((group) => (
          <section key={group.id} aria-label={group.heading?.name}>
            {group.heading && (
              <h2 className="z-10 flex items-center justify-between gap-2 border-y border-border bg-muted/80 px-4 py-2 text-xs font-bold text-muted-foreground backdrop-blur lg:sticky lg:top-0">
                <span>محافظة {group.heading.name}</span>
                {group.heading.total !== undefined && <Value value={group.heading.total} indicator={indicator} />}
              </h2>
            )}
            <ul>
              {group.rows.map((row) => {
                const selected = row.unit.id === selectedId;
                const swatch = swatchFor(indicator, level, row.value);
                const share = row.value === undefined || max <= 0 ? 0 : Math.max(0.02, Math.min(1, row.value / max));

                return (
                  <li
                    key={row.unit.id}
                    ref={(el) => {
                      if (el) rowRefs.current.set(row.unit.id, el);
                      else rowRefs.current.delete(row.unit.id);
                    }}
                    className={cn('border-b border-border/60', selected && 'bg-accent')}
                    onMouseEnter={() => onHover(row.unit.id)}
                    onMouseLeave={() => onHover(null)}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(row.unit.id)}
                      aria-current={selected}
                      className="block w-full px-4 py-2.5 text-start transition-colors hover:bg-accent/60"
                    >
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">
                          {row.unit.name_ar}
                          {row.parentName && <span className="ms-1.5 text-xs font-normal text-muted-foreground">{row.parentName}</span>}
                        </span>
                        {loading ? (
                          <span className="text-xs text-muted-foreground">…</span>
                        ) : row.value === undefined ? (
                          <span className="text-xs text-muted-foreground">لا بيانات</span>
                        ) : (
                          <Value value={row.value} indicator={indicator} />
                        )}
                      </span>
                      <span aria-hidden="true" className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className={cn('block h-full rounded-full', row.value === undefined && !loading ? 'sz-atlas-hatch' : swatch.bg)}
                          style={{ width: row.value === undefined ? '100%' : `${share * 100}%` }}
                        />
                      </span>
                    </button>
                    {selected && detail}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
});

function Value({ value, indicator }: { value: number; indicator: AtlasIndicator }) {
  const { digits, word } = figureOf(value, indicator, true);
  return (
    <span className="shrink-0 text-sm font-semibold text-foreground">
      <span dir="ltr" className="tabular-nums">{digits}</span>
      {word && <span className="ms-1 text-xs font-normal text-muted-foreground">{word}</span>}
    </span>
  );
}
