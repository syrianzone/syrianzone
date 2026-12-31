import { memo } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ScrollArea } from '@/Components/ui/scroll-area';
import { cn } from '@/Lib/utils';
import { figureOf, swatchFor, type AtlasIndicator } from '@/Domain/atlas/indicators';
import type { AtlasLevel, AtlasUnit } from '@/Domain/atlas/units';

export interface UnitRow {
  unit: Pick<AtlasUnit, 'id' | 'name_ar'>;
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
 * doubles as the legend in context.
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
}: {
  groups: UnitGroup[];
  indicator: AtlasIndicator;
  level: AtlasLevel;
  /** The live values are still loading. */
  loading: boolean;
  selectedId: string | null;
  /** The largest value shown, for the bars' lengths. */
  max: number;
  onSelect: (unitId: string, origin: HTMLButtonElement) => void;
  /** Previews the unit and outlines it on the map; `null` clears it. */
  onHover: (unitId: string | null) => void;
}) {
  const empty = groups.every((group) => group.rows.length === 0);

  return (
    <ScrollArea
      dir="ltr"
      type="auto"
      className="lg:min-h-0 lg:flex-1"
      viewportClassName="focus-visible:ring-inset"
      scrollbarClassName="w-2 border-0 p-0.5"
      thumbClassName="bg-muted-foreground/30 transition-colors hover:bg-muted-foreground/55"
    >
      <div dir="rtl" className="lg:ps-1.5">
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
                  const share =
                    row.value === undefined || max <= 0
                      ? 0
                      : Math.max(0.02, Math.min(1, Math.abs(row.value) / max));

                  return (
                    <li
                      key={row.unit.id}
                      className={cn('border-b border-border/60', selected && 'bg-accent')}
                      onMouseEnter={() => onHover(row.unit.id)}
                      onMouseLeave={() => onHover(null)}
                    >
                      <button
                        type="button"
                        onClick={(event) => onSelect(row.unit.id, event.currentTarget)}
                        aria-current={selected}
                        className="block min-h-12 w-full px-3 py-2.5 text-start transition-colors hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
                      >
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 text-sm font-bold text-foreground">
                            {row.unit.name_ar}
                            {row.parentName && <span className="block text-xs font-normal text-muted-foreground">{row.parentName}</span>}
                          </span>
                          {loading ? (
                            <span className="text-xs text-muted-foreground">…</span>
                          ) : row.value === undefined ? (
                            <span className="text-xs text-muted-foreground">لا بيانات</span>
                          ) : (
                            <Value value={row.value} indicator={indicator} />
                          )}
                          <ChevronLeft aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        </span>
                        <span aria-hidden="true" className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn('block h-full rounded-full', row.value === undefined && !loading ? 'sz-atlas-hatch' : swatch.bg)}
                            style={{ width: row.value === undefined ? '100%' : `${share * 100}%` }}
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </ScrollArea>
  );
});

function Value({ value, indicator }: { value: number; indicator: AtlasIndicator }) {
  const { digits, word } = figureOf(value, indicator, true);
  return (
    <span className="shrink-0 text-sm font-semibold text-foreground">
      {digits && <span dir="ltr" className="tabular-nums">{digits}</span>}
      {word && <span className={cn(digits ? 'ms-1 text-xs font-normal text-muted-foreground' : 'text-xs font-medium text-foreground')}>{word}</span>}
    </span>
  );
}
