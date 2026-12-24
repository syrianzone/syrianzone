import type { Ref } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowLeftRight, ArrowRight, Check, Link2, Sprout } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { ScrollArea } from '@/Components/ui/scroll-area';
import { figureText, swatchFor, unitOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import { VEGETATION, VEGETATION_CONDITION_META, type VegetationUnit } from '@/Domain/atlas/vegetation/data';
import { MEASURES, VALUES, placeOf, type VegetationMeasure } from '@/Domain/atlas/vegetation/measures';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';

export interface ActiveMeasureOverride {
  indicator: AtlasIndicator;
  label: string;
  value: number | undefined;
  rank?: { rank: number; of: number };
  signed?: boolean;
  comparison?: {
    beforeLabel: string;
    afterLabel: string;
    beforeValue: number | null;
    afterValue: number | null;
  };
}

/**
 * Governorate vegetation detail card in the Atlas results panel: active measure
 * readout + rank, dekadal FAO GIEWS / ASIS condition metrics, stacked FAO 2024
 * land cover breakdown, compare toggle, share link, and cross-links to Atlas
 * climate and Ghars home-planting advisor.
 */
export function VegetationUnitCard({
  unit,
  measure,
  activeOverride,
  headingRef,
  compare,
  onClose,
  onCopyLink,
}: {
  unit: VegetationUnit;
  measure: VegetationMeasure;
  activeOverride?: ActiveMeasureOverride;
  headingRef: Ref<HTMLHeadingElement>;
  compare: { added: boolean; full: boolean; onToggle: () => void };
  onClose: () => void;
  onCopyLink: () => void;
}) {
  const indicator = activeOverride ? activeOverride.indicator : MEASURES[measure];
  const label = activeOverride ? activeOverride.label : indicator.label_ar;
  const value = activeOverride ? activeOverride.value : VALUES[measure][unit.id];
  const place = activeOverride ? activeOverride.rank : placeOf(measure, unit);
  const lc = VEGETATION.landCover.governorates[unit.governorate_id];
  const cond = VEGETATION.currentCondition.governorates[unit.governorate_id];
  const condMeta = cond ? VEGETATION_CONDITION_META[cond.level] : null;
  const history = VEGETATION.currentCondition.annualHistory?.governorates[unit.governorate_id] ?? [];
  const unitText = unitOf(indicator);
  const formattedValue =
    value === undefined
      ? ''
      : `${activeOverride?.signed && value > 0 ? '+' : ''}${figureText(value, indicator)}`;

  const visibleClasses = lc
    ? VEGETATION.landCover.classes
        .map((cls) => {
          const km2 = lc.classes[String(cls.id)] ?? 0;
          const pct = lc.totalKm2 > 0 ? (km2 / lc.totalKm2) * 100 : 0;
          return { cls, km2, pct };
        })
        .filter((item) => item.km2 >= 0.5)
    : [];

  return (
    <ScrollArea
      dir="ltr"
      type="auto"
      className="lg:h-full"
      viewportClassName="focus-visible:ring-inset"
      scrollbarClassName="w-2 border-0 p-0.5"
      thumbClassName="bg-muted-foreground/30 transition-colors hover:bg-muted-foreground/55"
    >
      <div dir="rtl" className="px-3 pb-4 pt-2 text-sm sm:px-4 lg:ps-5">
      <Button variant="ghost" size="sm" className="-ms-2 mb-1 h-11 sm:h-9" onClick={onClose}>
        <ArrowRight aria-hidden="true" />
        العودة إلى القائمة
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24 font-display text-xl font-bold leading-snug text-foreground">
            {unit.name_ar}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            محافظة
            {lc && (
              <>
                {' · '}
                <span dir="ltr" className="tabular-nums">{formatNumber(lc.totalKm2, 0)}</span> كم²
              </>
            )}
          </p>
        </div>
        {condMeta && (
          <Badge variant="outline" className={cn('text-[11px]', condMeta.badgeClass)}>
            {condMeta.shortAr}
          </Badge>
        )}
      </div>

      <div className="mt-3 border-y border-border py-3">
        <p className="text-xs text-muted-foreground">{label}</p>
        {value === undefined ? (
          <p className="mt-0.5 text-muted-foreground">لا بيانات متاحة لهذا المؤشر.</p>
        ) : (
          <p className="mt-0.5 flex items-center gap-2 text-foreground">
            <span aria-hidden="true" className={cn('size-3 shrink-0 rounded-full', swatchFor(indicator, 'governorate', value).bg)} />
            <span
              dir={indicator.kind === 'veg_condition' ? undefined : 'ltr'}
              className="font-display text-2xl font-bold tabular-nums"
            >
              {formattedValue}
            </span>
            {unitText && <span className="text-muted-foreground">{unitText}</span>}
          </p>
        )}
        {activeOverride?.comparison && (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span>
              {activeOverride.comparison.beforeLabel}:{' '}
              <span dir="ltr" className="font-semibold tabular-nums text-foreground">
                {activeOverride.comparison.beforeValue !== null ? formatNumber(activeOverride.comparison.beforeValue, 2) : '—'}
              </span>
            </span>
            <span aria-hidden="true">←</span>
            <span>
              {activeOverride.comparison.afterLabel}:{' '}
              <span dir="ltr" className="font-semibold tabular-nums text-foreground">
                {activeOverride.comparison.afterValue !== null ? formatNumber(activeOverride.comparison.afterValue, 2) : '—'}
              </span>
            </span>
          </p>
        )}
        {place && (activeOverride || measure !== 'condition_level') && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            المرتبة <span dir="ltr" className="tabular-nums">{place.rank}</span> من{' '}
            <span dir="ltr" className="tabular-nums">{place.of}</span> بين المحافظات
            {!activeOverride && measure === 'asi' ? ' (الأعلى إجهاداً)' : ''}
          </p>
        )}
      </div>

      {cond && (
        <div className="border-b border-border py-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-foreground">الحالة الراهنة (FAO GIEWS)</h3>
            <span className="text-[11px] text-muted-foreground">{VEGETATION.currentCondition.dekadLabelAr}</span>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-muted/40 px-2.5 py-2">
              <dt className="text-[11px] text-muted-foreground">الصحة النباتية (VHI)</dt>
              <dd className="mt-0.5 font-bold text-foreground">
                {cond.vhi !== null ? <span dir="ltr" className="tabular-nums">{formatNumber(cond.vhi, 2)}</span> : '—'}
              </dd>
            </div>
            <div className="rounded-lg bg-muted/40 px-2.5 py-2">
              <dt className="text-[11px] text-muted-foreground">المتوسط الموسمي (MVHI)</dt>
              <dd className="mt-0.5 font-bold text-foreground">
                {cond.mvhi !== null ? <span dir="ltr" className="tabular-nums">{formatNumber(cond.mvhi, 2)}</span> : '—'}
              </dd>
            </div>
            <div className="rounded-lg bg-muted/40 px-2.5 py-2">
              <dt className="text-[11px] text-muted-foreground">الإجهاد المائي (ASI)</dt>
              <dd className="mt-0.5 font-bold text-foreground">
                {cond.asi !== null ? <span dir="ltr" className="tabular-nums">{formatNumber(cond.asi, 1)}%</span> : '—'}
              </dd>
            </div>
            <div className="rounded-lg bg-muted/40 px-2.5 py-2">
              <dt className="text-[11px] text-muted-foreground">الاخضرار (NDVI)</dt>
              <dd className="mt-0.5 font-bold text-foreground">
                {cond.ndvi !== null ? <span dir="ltr" className="tabular-nums">{formatNumber(cond.ndvi, 3)}</span> : '—'}
              </dd>
            </div>
          </dl>

          {history.length >= 2 && (
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>المسار السنوي للصحة النباتية (MVHI)</span>
                <span dir="ltr" className="tabular-nums">
                  {history[0].year}–{history[history.length - 1].year}
                </span>
              </div>
              <div className="flex h-10 items-end gap-[3px]" aria-hidden="true">
                {history.map((pt) => {
                  const val = pt.mvhi ?? 0;
                  const pct = Math.max(8, Math.round(Math.min(1, val / 0.85) * 100));
                  const low = val > 0 && val < 0.35;
                  return (
                    <span
                      key={pt.year}
                      title={`${pt.year}: MVHI ${pt.mvhi !== null ? formatNumber(pt.mvhi, 2) : '—'}${pt.asi !== null ? ` · ASI ${formatNumber(pt.asi, 0)}%` : ''}`}
                      className={cn(
                        'block flex-1 rounded-t-sm',
                        pt.mvhi === null ? 'bg-muted' : low ? 'bg-destructive/80' : 'bg-atlas-veg-4',
                      )}
                      style={{ height: `${pct}%` }}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {lc && visibleClasses.length > 0 && (
        <div className="border-b border-border py-3">
          <h3 className="mb-2 text-xs font-bold text-foreground">توزيع الغطاء الأرضي ({VEGETATION.landCover.year})</h3>
          <div className="mb-3 flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {visibleClasses.map(({ cls, pct }) => (
              <div
                key={cls.id}
                style={{ width: `${pct}%`, backgroundColor: cls.color }}
                title={`${cls.nameAr}: ${formatNumber(pct, 1)}%`}
              />
            ))}
          </div>
          <ul className="space-y-2">
            {visibleClasses.map(({ cls, km2, pct }) => (
              <li key={cls.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-foreground">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-foreground/15"
                      style={{ backgroundColor: cls.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{cls.nameAr}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    <span dir="ltr" className="tabular-nums">{formatNumber(km2, km2 >= 100 ? 0 : 1)}</span> كم² (
                    <span dir="ltr" className="tabular-nums">{formatNumber(pct, 1)}%</span>)
                  </span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, pct)}%`, backgroundColor: cls.color }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-3">
        <Button
          type="button"
          variant={compare.added ? 'secondary' : 'outline'}
          size="sm"
          className="h-11 gap-1.5 sm:h-9"
          disabled={!compare.added && compare.full}
          onClick={compare.onToggle}
        >
          {compare.added ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />}
          {compare.added ? 'في المقارنة' : 'أضف إلى المقارنة'}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-11 gap-1.5 sm:h-9" onClick={onCopyLink}>
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          نسخ الرابط
        </Button>
      </div>

      <div className="mt-3 flex flex-col gap-1 border-t border-border/60 pt-3 text-xs">
        <Link
          href={`/atlas?u=${encodeURIComponent(unit.id)}&f=${encodeURIComponent(unit.governorate_id)}`}
          className="inline-flex min-h-8 items-center text-primary underline-offset-2 hover:underline"
        >
          السكان والأمطار والمناخ في أطلس سوريا
        </Link>
        <Link
          href={`/ghars/advisor?gov=${encodeURIComponent(unit.governorate_id)}`}
          className="inline-flex min-h-8 items-center gap-1.5 text-primary underline-offset-2 hover:underline"
        >
          <Sprout className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          نباتات تناسب محافظة {unit.name_ar} في غرس
        </Link>
        <Link
          href={`/governorates/${unit.governorate_id}`}
          className="inline-flex min-h-8 items-center text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          صفحة محافظة {unit.name_ar}
        </Link>
      </div>
      </div>
    </ScrollArea>
  );
}
