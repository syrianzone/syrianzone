import { memo } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { CLASS_PRESETS, NAMES, VEGETATION } from '@/Domain/atlas/vegetation/data';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';
import type { PixelInspection } from './useLandCoverRaster';

const CLASS_BY_ID = new Map(VEGETATION.landCover.classes.map((cls) => [cls.id, cls]));

function sameSet(a: ReadonlySet<number>, b: readonly number[]): boolean {
  return a.size === b.length && b.every((id) => a.has(id));
}

/**
 * The interactive FAO 2024 land cover legend under the map: pixel inspection
 * readout (when a point is clicked), quick presets, and 11 class toggles.
 */
export const LandCoverLegend = memo(function LandCoverLegend({
  activeClasses,
  gridReady,
  inspected,
  onToggleClass,
  onSelectPreset,
  onDismissInspection,
}: {
  activeClasses: ReadonlySet<number>;
  gridReady: boolean;
  inspected: PixelInspection | null;
  onToggleClass: (id: number) => void;
  onSelectPreset: (ids: readonly number[]) => void;
  onDismissInspection: () => void;
}) {
  const inspectedClass = inspected ? CLASS_BY_ID.get(inspected.classId) : null;
  const inspectedGov = inspected ? NAMES.get(`gov:${inspected.govId}`) : null;

  return (
    <div className="space-y-3 px-3 py-3 text-xs sm:px-4">
      {inspected && inspectedClass && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-block h-3 w-3 shrink-0 rounded-sm border border-foreground/20"
              style={{ backgroundColor: inspectedClass.color }}
              aria-hidden="true"
            />
            <span className="font-semibold text-foreground">النقطة المحددة: {inspectedClass.nameAr}</span>
            {inspectedGov && <span className="text-muted-foreground">({inspectedGov})</span>}
            <span dir="ltr" className="tabular-nums text-muted-foreground">
              {inspected.lat.toFixed(2)}°N, {inspected.lon.toFixed(2)}°E
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs text-muted-foreground"
            onClick={onDismissInspection}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            إخفاء
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">
          تصنيفات الغطاء الأرضي — FAO {VEGETATION.landCover.year}
          <span className="ms-1.5 text-xs font-normal text-muted-foreground">
            (11 فئة · دقة المصدر {VEGETATION.landCover.resolutionMeters}م)
          </span>
        </p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="اختصارات تصفية الفئات">
          {CLASS_PRESETS.map((preset) => {
            const active = sameSet(activeClasses, preset.ids);
            return (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={active ? 'secondary' : 'outline'}
                disabled={!gridReady}
                aria-pressed={active}
                className="h-8 px-2.5 text-xs"
                onClick={() => onSelectPreset(preset.ids)}
              >
                {preset.label}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="إظهار أو إخفاء فئات الغطاء الأرضي">
        {VEGETATION.landCover.classes.map((cls) => {
          const active = activeClasses.has(cls.id);
          const km2 = VEGETATION.landCover.national.classes[String(cls.id)] ?? 0;
          const pct = VEGETATION.landCover.national.totalKm2 > 0
            ? (km2 / VEGETATION.landCover.national.totalKm2) * 100
            : 0;
          return (
            <FilterChip
              key={cls.id}
              active={active}
              disabled={!gridReady}
              onClick={() => onToggleClass(cls.id)}
              className="gap-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-foreground/20"
                style={{ backgroundColor: cls.color }}
                aria-hidden="true"
              />
              <span>{cls.nameAr}</span>
              <span dir="ltr" className={cn('tabular-nums', !active && 'text-muted-foreground')}>
                {formatNumber(pct, 1)}%
              </span>
            </FilterChip>
          );
        })}
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        شبكة العرض والفحص التفاعلي مجمّعة (~550م لكل نقطة)؛ اضغط على أي نقطة داخل الخريطة لعرض تصنيفها وتفاصيل المحافظة.
      </p>
    </div>
  );
});
