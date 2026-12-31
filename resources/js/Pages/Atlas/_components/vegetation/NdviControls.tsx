import { memo, useMemo } from 'react';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { NAMES } from '@/Domain/atlas/vegetation/data';
import {
  DELTA_LEGEND_SWATCHES,
  NDVI_COMPARE_PRESETS,
  NDVI_FRAMES,
  NDVI_LEGEND_SWATCHES,
  formatNdviMonthAr,
  frameMeanFor,
  type NdviCompareMode,
  type NdviFrame,
} from '@/Domain/atlas/vegetation/ndvi';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';
import { SWIPE_EDGE_INSET } from './SwipeOverlay';
import type { NdviInspection } from './useNdviGrid';

export type TimelineScope = 'all' | 'spring' | 'recent';
const SWIPE_RIGHT_EDGE = 100 - SWIPE_EDGE_INSET;
const SWIPE_TRAVEL = 100 - 2 * SWIPE_EDGE_INSET;
const NO_NDVI_READING = 'لا توجد قراءة صالحة';

function NdviLegend({ changes = false }: { changes?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border/60 pt-2.5">
      {(changes ? DELTA_LEGEND_SWATCHES : NDVI_LEGEND_SWATCHES).map((swatch) => (
        <li key={swatch.label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-3 w-3.5 shrink-0 rounded-sm border border-foreground/15"
            style={{ backgroundColor: swatch.color }}
          />
          <span className="text-muted-foreground">{swatch.label}</span>
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="h-3 w-3.5 shrink-0 rounded-sm border border-foreground/15 bg-muted"
          style={{ backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 3px, hsl(var(--muted-foreground) / 0.35) 3px 5px)' }}
        />
        <span className="text-muted-foreground">{changes ? 'لا تتوفّر قراءتان للمقارنة' : NO_NDVI_READING}</span>
      </li>
    </ul>
  );
}

function NdviPointValue({ value }: { value: number | null }) {
  return value === null ? NO_NDVI_READING : <span dir="ltr" className="tabular-nums">{formatNumber(value, 2)}</span>;
}

function TrendBars({
  frames,
  activeYm,
  govId,
  onPick,
}: {
  frames: readonly NdviFrame[];
  activeYm: string;
  govId: string | null;
  onPick: (ym: string) => void;
}) {
  const values = frames.map((f) => frameMeanFor(f, govId) ?? 0);
  const maxVal = Math.max(0.45, ...values);

  return (
    <div className="flex h-12 items-end gap-[2px]" role="group" aria-label="مسار الاخضرار عبر التواريخ">
      {frames.map((frame, i) => {
        const val = values[i];
        const heightPct = Math.max(8, Math.round((val / maxVal) * 100));
        const active = frame.ym === activeYm;
        return (
          <button
            key={frame.ym}
            type="button"
            onClick={() => onPick(frame.ym)}
            title={`${formatNdviMonthAr(frame.ym)}: ${formatNumber(val, 2)}`}
            aria-label={`${formatNdviMonthAr(frame.ym)}: متوسط الاخضرار ${formatNumber(val, 2)}`}
            aria-pressed={active}
            className="group flex h-full flex-1 items-end focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <span
              className={cn(
                'block w-full rounded-t-sm transition-colors',
                active ? 'bg-primary' : 'bg-atlas-seq-3/70 group-hover:bg-atlas-seq-4',
              )}
              style={{ height: `${heightPct}%` }}
            />
          </button>
        );
      })}
    </div>
  );
}

/** Timeline scrubber, Play/Pause, trend bars, and NDVI legend under the map. */
export const NdviTimelinePanel = memo(function NdviTimelinePanel({
  scope,
  onScopeChange,
  frameIdx,
  playing,
  focusedGovId,
  inspected,
  onFrameChange,
  onDragging,
  onTogglePlay,
  onDismissInspection,
}: {
  scope: TimelineScope;
  onScopeChange: (scope: TimelineScope) => void;
  frameIdx: number;
  playing: boolean;
  focusedGovId: string | null;
  inspected: NdviInspection | null;
  onFrameChange: (index: number) => void;
  onDragging: (dragging: boolean) => void;
  onTogglePlay: () => void;
  onDismissInspection: () => void;
}) {
  const scopedIndices = useMemo(() => {
    return NDVI_FRAMES.map((frame, index) => ({ frame, index }))
      .filter(({ frame }) =>
        scope === 'spring'
          ? frame.month === 4
          : scope === 'recent'
            ? frame.year >= 2025
            : true,
      );
  }, [scope]);

  const activeFrame = NDVI_FRAMES[frameIdx] ?? NDVI_FRAMES[NDVI_FRAMES.length - 1];
  const posInScope = Math.max(0, scopedIndices.findIndex((item) => item.index === frameIdx));
  const mean = frameMeanFor(activeFrame, focusedGovId);
  const scopeLabel = focusedGovId ? `محافظة ${NAMES.get(`gov:${focusedGovId}`) ?? focusedGovId}` : 'سوريا';

  const stepBy = (delta: number) => {
    const nextPos = Math.max(0, Math.min(scopedIndices.length - 1, posInScope + delta));
    const target = scopedIndices[nextPos];
    if (target) onFrameChange(target.index);
  };

  return (
    <div className="space-y-3 px-3 py-3 text-xs sm:px-4">
      {inspected && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">
              اخضرار النقطة (NDVI):{' '}
              <NdviPointValue value={inspected.ndvi} />
              {inspected.ndvi === null && ' في ' + formatNdviMonthAr(activeFrame.ym)}
            </span>
            {NAMES.get(`gov:${inspected.govId}`) && (
              <span className="text-muted-foreground">({NAMES.get(`gov:${inspected.govId}`)})</span>
            )}
            <span dir="ltr" className="tabular-nums text-muted-foreground">
              {inspected.lat.toFixed(2)}°N, {inspected.lon.toFixed(2)}°E
            </span>
          </div>
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground" onClick={onDismissInspection}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            إخفاء
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={playing ? 'secondary' : 'default'}
            className="h-9 gap-1.5"
            onClick={onTogglePlay}
          >
            {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            {playing ? 'إيقاف' : 'تشغيل'}
          </Button>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="h-9 w-9"
              disabled={posInScope <= 0}
              aria-label="التاريخ السابق"
              onClick={() => stepBy(-1)}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="h-9 w-9"
              disabled={posInScope >= scopedIndices.length - 1}
              aria-label="التاريخ التالي"
              onClick={() => stepBy(1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="ms-1">
            <p className="text-sm font-bold text-foreground">{formatNdviMonthAr(activeFrame.ym)}</p>
            <p className="text-[11px] text-muted-foreground">
              متوسط {scopeLabel}:{' '}
              <span dir="ltr" className="font-semibold tabular-nums text-foreground">
                {mean !== null ? formatNumber(mean, 2) : '—'}
              </span>
              {!focusedGovId && activeFrame.greenShare !== null && (
                <>
                  {' · '}المساحة الخضراء:{' '}
                  <span dir="ltr" className="font-semibold tabular-nums text-foreground">
                    {formatNumber(activeFrame.greenShare * 100, 1)}%
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="نطاق السلسلة الزمنية">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'spring', label: 'الربيع (2012–2026)' },
              { id: 'recent', label: 'شهري (2025–2026)' },
            ] as const
          ).map((opt) => (
            <Button
              key={opt.id}
              type="button"
              size="sm"
              variant={scope === opt.id ? 'secondary' : 'outline'}
              aria-pressed={scope === opt.id}
              className="h-8 px-2.5 text-xs"
              onClick={() => onScopeChange(opt.id)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <TrendBars
          frames={scopedIndices.map((s) => s.frame)}
          activeYm={activeFrame.ym}
          govId={focusedGovId}
          onPick={(ym) => {
            const found = NDVI_FRAMES.findIndex((f) => f.ym === ym);
            if (found >= 0) onFrameChange(found);
          }}
        />
        <label htmlFor="ndvi-timeline-range" className="sr-only">
          اختر التاريخ على الخط الزمني
        </label>
        <input
          id="ndvi-timeline-range"
          type="range"
          dir="rtl"
          min={0}
          max={Math.max(0, scopedIndices.length - 1)}
          step={1}
          value={posInScope}
          aria-valuetext={formatNdviMonthAr(activeFrame.ym)}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            onDragging(true);
          }}
          onLostPointerCapture={() => onDragging(false)}
          onChange={(event) => {
            const target = scopedIndices[Number(event.target.value)];
            if (target) onFrameChange(target.index);
          }}
          className="h-2 w-full cursor-pointer accent-primary"
        />
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>{formatNdviMonthAr(scopedIndices[0]?.frame.ym ?? activeFrame.ym)}</span>
          <span>{formatNdviMonthAr(scopedIndices[scopedIndices.length - 1]?.frame.ym ?? activeFrame.ym)}</span>
        </div>
      </div>

      <NdviLegend />
    </div>
  );
});

function DateSelect({
  id,
  label,
  value,
  disabledYm,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabledYm: string;
  onChange: (ym: string) => void;
}) {
  const years = useMemo(() => [...new Set(NDVI_FRAMES.map((f) => f.year))], []);
  return (
    <div className="min-w-0 flex-1 space-y-1">
      <label htmlFor={id} className="block text-[11px] font-medium text-muted-foreground">
        {label}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-9 w-full bg-background text-xs font-semibold">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((yr) => (
            <SelectGroup key={yr}>
              <SelectLabel>{String(yr)}</SelectLabel>
              {NDVI_FRAMES.filter((f) => f.year === yr).map((frame) => (
                <SelectItem key={frame.ym} value={frame.ym} disabled={frame.ym === disabledYm}>
                  {formatNdviMonthAr(frame.ym)}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Before/After comparison controls: date pickers, presets, swipe vs delta toggle, and live delta summary. */
export const NdviComparePanel = memo(function NdviComparePanel({
  beforeIdx,
  afterIdx,
  compareMode,
  split,
  focusedGovId,
  inspected,
  onBeforeChange,
  onAfterChange,
  onSwap,
  onCompareModeChange,
  onSplitChange,
  onDismissInspection,
}: {
  beforeIdx: number;
  afterIdx: number;
  compareMode: NdviCompareMode;
  split: number;
  focusedGovId: string | null;
  inspected: NdviInspection | null;
  onBeforeChange: (index: number) => void;
  onAfterChange: (index: number) => void;
  onSwap: () => void;
  onCompareModeChange: (mode: NdviCompareMode) => void;
  onSplitChange: (split: number) => void;
  onDismissInspection: () => void;
}) {
  const beforeFrame = NDVI_FRAMES[beforeIdx] ?? NDVI_FRAMES[0];
  const afterFrame = NDVI_FRAMES[afterIdx] ?? NDVI_FRAMES[NDVI_FRAMES.length - 1];
  const beforeVal = frameMeanFor(beforeFrame, focusedGovId);
  const afterVal = frameMeanFor(afterFrame, focusedGovId);
  const delta = beforeVal !== null && afterVal !== null ? afterVal - beforeVal : null;
  const scopeLabel = focusedGovId ? `محافظة ${NAMES.get(`gov:${focusedGovId}`) ?? focusedGovId}` : 'سوريا';
  const sliderPosition = Math.round((SWIPE_RIGHT_EDGE - split) * 100 / SWIPE_TRAVEL);

  const pickYm = (ym: string, setter: (idx: number) => void) => {
    const idx = NDVI_FRAMES.findIndex((f) => f.ym === ym);
    if (idx >= 0) setter(idx);
  };

  return (
    <div className="space-y-3 px-3 py-3 text-xs sm:px-4">
      {inspected && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">
              النقطة المحددة:{' '}
              {inspected.beforeNdvi == null || inspected.ndvi === null ? (
                <>
                  {formatNdviMonthAr(beforeFrame.ym)}{' '}<NdviPointValue value={inspected.beforeNdvi ?? null} />
                  {' · '}
                  {formatNdviMonthAr(afterFrame.ym)}{' '}<NdviPointValue value={inspected.ndvi} />
                </>
              ) : (
                <>
                  <NdviPointValue value={inspected.beforeNdvi} />
                  {' ← '}
                  <NdviPointValue value={inspected.ndvi} />
                </>
              )}
              {inspected.delta !== null && inspected.delta !== undefined && (
                <span
                  dir="ltr"
                  className={cn(
                    'ms-1.5 inline-block rounded px-1.5 py-0.5 tabular-nums',
                    inspected.delta >= 0.03
                      ? 'bg-success/15 text-success'
                      : inspected.delta <= -0.03
                        ? 'bg-destructive/15 text-destructive'
                        : 'bg-muted text-muted-foreground',
                  )}
                >
                  {inspected.delta > 0 ? '+' : ''}
                  {formatNumber(inspected.delta, 2)}
                </span>
              )}
            </span>
            {NAMES.get(`gov:${inspected.govId}`) && (
              <span className="text-muted-foreground">({NAMES.get(`gov:${inspected.govId}`)})</span>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground" onClick={onDismissInspection}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            إخفاء
          </Button>
        </div>
      )}

      {/* Curated quick comparisons */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="مقارنات مقترحة">
        {NDVI_COMPARE_PRESETS.map((preset) => {
          const active = beforeFrame.ym === preset.beforeYm && afterFrame.ym === preset.afterYm;
          return (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant={active ? 'secondary' : 'outline'}
              aria-pressed={active}
              className="h-8 px-2.5 text-xs"
              onClick={() => {
                pickYm(preset.beforeYm, onBeforeChange);
                pickYm(preset.afterYm, onAfterChange);
              }}
            >
              {preset.label}
            </Button>
          );
        })}
      </div>

      {/* Date selectors + display mode */}
      <div className="flex flex-wrap items-end gap-2">
        <DateSelect
          id="ndvi-before-date"
          label="قبل (اليمين)"
          value={beforeFrame.ym}
          disabledYm={afterFrame.ym}
          onChange={(ym) => pickYm(ym, onBeforeChange)}
        />
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-9 w-9 shrink-0"
          aria-label="تبديل التاريخين"
          title="تبديل التاريخين"
          onClick={onSwap}
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
        </Button>
        <DateSelect
          id="ndvi-after-date"
          label="بعد (اليسار)"
          value={afterFrame.ym}
          disabledYm={beforeFrame.ym}
          onChange={(ym) => pickYm(ym, onAfterChange)}
        />

        <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="طريقة عرض المقارنة">
          <Button
            type="button"
            size="sm"
            variant={compareMode === 'swipe' ? 'outline' : 'ghost'}
            aria-pressed={compareMode === 'swipe'}
            className="h-7 px-2.5 text-xs"
            onClick={() => onCompareModeChange('swipe')}
          >
            مقارنة بالسحب
          </Button>
          <Button
            type="button"
            size="sm"
            variant={compareMode === 'delta' ? 'outline' : 'ghost'}
            aria-pressed={compareMode === 'delta'}
            className="h-7 px-2.5 text-xs"
            onClick={() => onCompareModeChange('delta')}
          >
            خريطة التغيّر
          </Button>
        </div>
      </div>

      {/* Keyboard-accessible split slider for swipe mode */}
      {compareMode === 'swipe' && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <label htmlFor="ndvi-swipe-range">موضع الفاصل (اسحب على الخريطة أو حرّك الشريط)</label>
            <span dir="ltr" className="tabular-nums">{sliderPosition}%</span>
          </div>
          <input
            id="ndvi-swipe-range"
            type="range"
            dir="rtl"
            min={0}
            max={100}
            step={1}
            value={sliderPosition}
            aria-valuetext={`${sliderPosition}%`}
            onChange={(event) => onSplitChange(SWIPE_RIGHT_EDGE - Number(event.target.value) * SWIPE_TRAVEL / 100)}
            className="h-2 w-full cursor-pointer accent-primary"
          />
        </div>
      )}

      {/* Summary delta readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
        <span className="text-muted-foreground">
          متوسط الاخضرار في <strong className="text-foreground">{scopeLabel}</strong>:
        </span>
        <span className="flex items-center gap-2 font-semibold text-foreground">
          <span dir="ltr" className="tabular-nums">
            {beforeVal !== null ? formatNumber(beforeVal, 2) : '—'}
          </span>
          <span aria-hidden="true">←</span>
          <span dir="ltr" className="tabular-nums">
            {afterVal !== null ? formatNumber(afterVal, 2) : '—'}
          </span>
          {delta !== null && (
            <span
              dir="ltr"
              className={cn(
                'rounded px-1.5 py-0.5 text-xs font-bold tabular-nums',
                delta >= 0.02
                  ? 'bg-success/15 text-success'
                  : delta <= -0.02
                    ? 'bg-destructive/15 text-destructive'
                    : 'bg-muted text-muted-foreground',
              )}
            >
              {delta > 0 ? '+' : ''}
              {formatNumber(delta, 2)}
            </span>
          )}
        </span>
      </div>

      <NdviLegend changes={compareMode === 'delta'} />
    </div>
  );
});
