import { Fragment } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { COMPARE_LIMIT, highestOf } from '@/Domain/atlas/compare';
import {
  VEGETATION,
  VEGETATION_CONDITION_META,
  croplandAreaKm2,
  forestAreaKm2,
  vegetationSharePct,
  type VegetationUnit,
} from '@/Domain/atlas/vegetation/data';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';

interface CompareRow {
  key: string;
  label: string;
  unit?: string;
  decimals: number;
  suffix?: string;
  color?: string;
  values: (number | undefined)[];
}

/**
 * Up to three governorates side by side under the vegetation map: land cover
 * areas, shares, and FAO GIEWS / ASIS current condition figures, with the
 * highest value in each numeric row highlighted (and announced to screen readers).
 */
export function VegetationCompareTray({
  units,
  onRemove,
  onClear,
}: {
  units: readonly VegetationUnit[];
  onRemove: (unitId: string) => void;
  onClear: () => void;
}) {
  const lcs = units.map((u) => VEGETATION.landCover.governorates[u.governorate_id]);
  const conds = units.map((u) => VEGETATION.currentCondition.governorates[u.governorate_id]);

  const rows: CompareRow[] = [
    {
      key: 'total',
      label: 'المساحة المحسوبة',
      unit: 'كم²',
      decimals: 0,
      values: lcs.map((lc) => lc?.totalKm2),
    },
    {
      key: 'forest',
      label: 'إجمالي الغابات',
      unit: 'كم²',
      decimals: 1,
      values: lcs.map((lc) => (lc ? forestAreaKm2(lc.classes) : undefined)),
    },
    {
      key: 'forest_pct',
      label: 'نسبة الغابات',
      decimals: 1,
      suffix: '%',
      values: lcs.map((lc) => (lc && lc.totalKm2 > 0 ? (forestAreaKm2(lc.classes) / lc.totalKm2) * 100 : undefined)),
    },
    {
      key: 'veg_pct',
      label: 'إجمالي الغطاء النباتي والزراعي',
      decimals: 1,
      suffix: '%',
      values: lcs.map((lc) => (lc ? vegetationSharePct(lc) : undefined)),
    },
    {
      key: 'orchards',
      label: 'البساتين',
      unit: 'كم²',
      decimals: 1,
      color: VEGETATION.landCover.classes.find((c) => c.id === 6)?.color,
      values: lcs.map((lc) => lc?.classes['6']),
    },
    {
      key: 'cropland',
      label: 'المحاصيل الزراعية (بعلي ومروي)',
      unit: 'كم²',
      decimals: 1,
      values: lcs.map((lc) => (lc ? croplandAreaKm2(lc.classes) : undefined)),
    },
    {
      key: 'irrigated',
      label: 'المحاصيل المروية',
      unit: 'كم²',
      decimals: 1,
      color: VEGETATION.landCover.classes.find((c) => c.id === 8)?.color,
      values: lcs.map((lc) => lc?.classes['8']),
    },
    {
      key: 'barren',
      label: 'الأراضي الجرداء',
      unit: 'كم²',
      decimals: 0,
      color: VEGETATION.landCover.classes.find((c) => c.id === 9)?.color,
      values: lcs.map((lc) => lc?.classes['9']),
    },
    {
      key: 'vhi',
      label: 'مؤشر الصحة النباتية (VHI)',
      decimals: 2,
      values: conds.map((c) => c?.vhi ?? undefined),
    },
    {
      key: 'asi',
      label: 'الإجهاد المائي الزراعي (ASI)',
      decimals: 1,
      suffix: '%',
      values: conds.map((c) => c?.asi ?? undefined),
    },
    {
      key: 'ndvi',
      label: 'مؤشر الاخضرار (NDVI)',
      decimals: 3,
      values: conds.map((c) => c?.ndvi ?? undefined),
    },
  ];

  return (
    <section aria-labelledby="veg-compare-heading" id="compare" className="scroll-mt-24 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="veg-compare-heading" className="font-display text-xl font-bold text-foreground">
          المقارنة
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            <span dir="ltr" className="tabular-nums">{units.length}</span> من <span dir="ltr" className="tabular-nums">{COMPARE_LIMIT}</span>
            {units.length < COMPARE_LIMIT && ' · أضف محافظة من بطاقتها'}
          </span>
          <Button variant="ghost" size="sm" onClick={onClear}>
            مسح المقارنة
          </Button>
        </div>
      </div>

      <div
        role="region"
        aria-label="جدول مقارنة المحافظات في الغطاء النباتي"
        tabIndex={0}
        className="relative mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="w-[34%] py-2 text-start text-xs font-normal text-muted-foreground">
                المؤشر
              </th>
              {units.map((unit) => (
                <th key={unit.id} scope="col" className="py-2 text-end align-bottom font-normal">
                  <span className="flex items-start justify-end gap-1">
                    <span className="min-w-0">
                      <span className="block font-display font-bold text-foreground">{unit.name_ar}</span>
                      <span className="block text-[11px] text-muted-foreground">محافظة</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => onRemove(unit.id)}
                      aria-label={`أزل ${unit.name_ar} من المقارنة`}
                      title="إزالة"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            <tr>
              <th scope="row" className="py-2 text-start text-xs font-normal text-muted-foreground">
                الحالة النباتية ({VEGETATION.currentCondition.dekadLabelAr})
              </th>
              {conds.map((cond, index) => {
                const meta = cond ? VEGETATION_CONDITION_META[cond.level] : null;
                return (
                  <td key={units[index].id} className="py-2 text-end text-xs font-semibold text-foreground">
                    {meta ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className={cn('inline-block size-2.5 rounded-full', meta.bgClass)} />
                        {meta.shortAr}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                );
              })}
            </tr>
            {rows.map((row) => {
              const top = highestOf(row.values);
              return (
                <tr key={row.key}>
                  <th scope="row" className="py-1.5 text-start text-xs font-normal text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      {row.color && (
                        <span
                          aria-hidden="true"
                          className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-foreground/15"
                          style={{ backgroundColor: row.color }}
                        />
                      )}
                      <span>
                        {row.label}
                        {row.unit && <span className="ms-1">({row.unit})</span>}
                      </span>
                    </span>
                  </th>
                  {row.values.map((value, index) => (
                    <td
                      key={units[index].id}
                      className={cn('py-1.5 text-end', index === top ? 'font-bold text-foreground' : 'text-foreground/90')}
                    >
                      {value === undefined ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Fragment>
                          <span dir="ltr" className="tabular-nums">
                            {formatNumber(value, row.decimals)}
                            {row.suffix ?? ''}
                          </span>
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
      <p className="mt-2 text-[11px] text-muted-foreground">
        أرقام المساحات من خريطة FAO {VEGETATION.landCover.year}، ومؤشرات الحالة من FAO GIEWS / ASIS ({VEGETATION.currentCondition.dekadLabelAr}).
      </p>
    </section>
  );
}
