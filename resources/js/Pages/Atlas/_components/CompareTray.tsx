import { Fragment } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { COMPARE_LIMIT, COMPARE_MEASURES, highestOf } from '@/Domain/atlas/compare';
import { figureText, unitOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import type { AtlasSummary, AtlasUnit } from '@/Domain/atlas/units';

/**
 * Up to three units side by side, under the map: one column per unit, one
 * row per figure, the row's highest value marked (by weight and in words for
 * screen readers). A unit enters from its card («أضف إلى المقارنة») and
 * leaves from its column. The table scrolls sideways on a phone rather than
 * squeezing three columns of numbers into 390 px.
 */
export function CompareTray({
  units,
  summary,
  byId,
  onRemove,
  onClear,
}: {
  units: readonly AtlasUnit[];
  summary: AtlasSummary;
  byId: ReadonlyMap<string, AtlasUnit>;
  onRemove: (unitId: string) => void;
  onClear: () => void;
}) {
  const indicators = new Map(summary.indicators.map((indicator) => [indicator.key, indicator]));
  const values = summary.values as Record<string, Record<string, number>>;
  const rows = COMPARE_MEASURES.map((key) => indicators.get(key))
    .filter((indicator): indicator is AtlasIndicator => indicator !== undefined)
    .filter((indicator) => units.some((unit) => values[indicator.key]?.[unit.id] !== undefined));
  const parentName = (unit: AtlasUnit) => (unit.level === 'district' ? byId.get(`gov:${unit.governorate_id}`)?.name_ar : undefined);

  return (
    <section aria-labelledby="compare-heading" id="compare" className="scroll-mt-24 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="compare-heading" className="font-display text-xl font-bold text-foreground">
          المقارنة
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            <span dir="ltr" className="tabular-nums">{units.length}</span> من <span dir="ltr" className="tabular-nums">{COMPARE_LIMIT}</span>
            {units.length < COMPARE_LIMIT && ' · أضف وحدة من بطاقتها'}
          </span>
          <Button variant="ghost" size="sm" onClick={onClear}>
            مسح المقارنة
          </Button>
        </div>
      </div>

      <div role="region" aria-label="جدول المقارنة" tabIndex={0} className="relative mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="w-[32%] py-2 text-start text-xs font-normal text-muted-foreground">
                الرقم
              </th>
              {units.map((unit) => (
                <th key={unit.id} scope="col" className="py-2 text-end align-bottom font-normal">
                  <span className="flex items-start justify-end gap-1">
                    <span className="min-w-0">
                      <span className="block font-display font-bold text-foreground">{unit.name_ar}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {parentName(unit) ? `منطقة في محافظة ${parentName(unit)}` : 'محافظة'}
                      </span>
                    </span>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onRemove(unit.id)} aria-label={`أزل ${unit.name_ar} من المقارنة`} title="إزالة">
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((indicator) => {
              const row = units.map((unit) => values[indicator.key]?.[unit.id]);
              const top = highestOf(row);
              return (
                <tr key={indicator.key}>
                  <th scope="row" className="py-1.5 text-start text-xs font-normal text-muted-foreground">
                    {indicator.label_ar}
                    {unitOf(indicator) && <span className="ms-1">({unitOf(indicator)})</span>}
                  </th>
                  {row.map((value, index) => (
                    <td key={units[index].id} className={cn('py-1.5 text-end', index === top ? 'font-bold text-foreground' : 'text-foreground/90')}>
                      {value === undefined ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Fragment>
                          <span dir="ltr" className="tabular-nums">{figureText(value, indicator)}</span>
                          {index === top && <span className="sr-only"> (الأعلى)</span>}
                        </Fragment>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">«—» تعني لا بيانات. أرقام السكان والنزوح تقديرية، ومصادرها في قسم المصادر أدناه.</p>
    </section>
  );
}
