import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, ArrowUpDown, ChevronDown } from 'lucide-react';
import { PageHeader, PageShell } from '@/Components/layout';
import { Alert } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { governorateOptions } from '@/Domain/geography/governorates';
import MainLayout from '@/Layouts/MainLayout';
import { copyText } from '@/Lib/copy';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useTabList } from '@/Lib/useTabList';
import { COMPARE_LIMIT, parseCompared, toggleCompared } from '@/Domain/atlas/compare';
import { drawingId } from '@/Domain/atlas/units';
import {
  ALL_CLASS_IDS,
  BY_ID,
  NAMES,
  UNITS,
  VEGETATION,
  parseClassFilter,
  serializeClassFilter,
  type VegetationUnit,
} from '@/Domain/atlas/vegetation/data';
import {
  CONDITION_MEASURES,
  DEFAULT_CONDITION_MEASURE,
  DEFAULT_LANDCOVER_MEASURE,
  DEFAULT_VIEW,
  LANDCOVER_MEASURES,
  MEASURES,
  NDVI_DELTA_INDICATOR,
  NDVI_FRAME_INDICATOR,
  VALUES,
  VIEWS,
  compareUnits,
  isConditionMeasure,
  isLandCoverMeasure,
  isView,
  type ConditionMeasure,
  type LandCoverMeasure,
  type VegetationMeasure,
  type VegetationView,
} from '@/Domain/atlas/vegetation/measures';
import {
  NDVI_COMPARE_PRESETS,
  NDVI_FRAMES,
  NDVI_MANIFEST,
  findFrameIndex,
  formatNdviMonthAr,
  type NdviCompareMode,
} from '@/Domain/atlas/vegetation/ndvi';
import { AtlasLegend } from './_components/AtlasLegend';
import { AtlasMap, type UnderlayFrame } from './_components/AtlasMap';
import { UnitList, type UnitGroup } from './_components/UnitList';
import { LandCoverLegend } from './_components/vegetation/LandCoverLegend';
import {
  NdviComparePanel,
  NdviTimelinePanel,
  type TimelineScope,
} from './_components/vegetation/NdviControls';
import { SwipeOverlay } from './_components/vegetation/SwipeOverlay';
import { VegetationCompareTray } from './_components/vegetation/VegetationCompareTray';
import {
  VegetationHistorical,
  VegetationNationalFigures,
  VegetationSources,
  VegetationTable,
} from './_components/vegetation/VegetationSections';
import { VegetationUnitCard, type ActiveMeasureOverride } from './_components/vegetation/VegetationUnitCard';
import {
  LANDCOVER_RASTER_BOX,
  useLandCoverRaster,
  type PixelInspection,
} from './_components/vegetation/useLandCoverRaster';
import { useNdviGrid } from './_components/vegetation/useNdviGrid';
import { focusFromParam, focusParam } from './_lib/focusParam';
import { useDistricts } from './_lib/geometry';
import { useUnitSelection } from './_lib/useUnitSelection';

const DEFAULT_PRESET = NDVI_COMPARE_PRESETS[0];
const DEFAULT_BEFORE_IDX = findFrameIndex(DEFAULT_PRESET?.beforeYm, Math.max(0, NDVI_FRAMES.length - 12));
const DEFAULT_AFTER_IDX = findFrameIndex(DEFAULT_PRESET?.afterYm, Math.max(0, NDVI_FRAMES.length - 1));
const DEFAULT_NDVI_IDX = Math.max(0, NDVI_FRAMES.length - 1);
const URL_SETTLE_MS = 160;
const ALL_GOV = '__all__';
const GOVERNORATE_OPTIONS = governorateOptions();
const VIEW_IDS = VIEWS.map((v) => v.id);
const STAGE_TAB =
  'min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-card aria-selected:text-foreground aria-selected:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-9';

function indicesForScope(scope: TimelineScope): number[] {
  return NDVI_FRAMES.map((frame, index) => ({ frame, index }))
    .filter(({ frame }) =>
      scope === 'spring'
        ? frame.month === 4
        : scope === 'recent'
          ? frame.year >= 2025
          : true,
    )
    .map(({ index }) => index);
}

/**
 * `/atlas/vegetation`: Syria's vegetation cover and monitoring on the Atlas
 * drawing — FAO 2024 10m-derived land cover raster, NASA MODIS 2012–2026 NDVI
 * timeline and Before/After swipe comparison, FAO GIEWS / ASIS dekadal
 * condition indicators, and 2001–2025 historical trends (docs/modules/atlas-vegetation.md).
 */
export default function AtlasVegetationPage() {
  const [view, setView] = useState<VegetationView>(DEFAULT_VIEW);
  const [landCoverStyle, setLandCoverStyle] = useState<'raster' | 'choropleth'>('raster');
  const [landCoverMeasure, setLandCoverMeasure] = useState<LandCoverMeasure>(DEFAULT_LANDCOVER_MEASURE);
  const [conditionMeasure, setConditionMeasure] = useState<ConditionMeasure>(DEFAULT_CONDITION_MEASURE);
  const [activeClasses, setActiveClasses] = useState<Set<number>>(() => new Set(ALL_CLASS_IDS));
  const [inspected, setInspected] = useState<PixelInspection | null>(null);
  const [ndviPoint, setNdviPoint] = useState<{ x: number; y: number; govId: string } | null>(null);
  const [compared, setCompared] = useState<string[]>([]);

  // NASA MODIS NDVI timeline & Before/After compare state
  const [timelineScope, setTimelineScope] = useState<TimelineScope>('all');
  const [ndviIdx, setNdviIdx] = useState<number>(DEFAULT_NDVI_IDX);
  const [playing, setPlaying] = useState(false);
  const [beforeIdx, setBeforeIdx] = useState<number>(DEFAULT_BEFORE_IDX);
  const [afterIdx, setAfterIdx] = useState<number>(DEFAULT_AFTER_IDX);
  const [compareMode, setCompareMode] = useState<NdviCompareMode>('swipe');
  const [split, setSplit] = useState<number>(50);
  const [timelineDragging, setTimelineDragging] = useState(false);

  const {
    selectedId,
    setSelectedId,
    hoveredId,
    focused,
    setFocused,
    mapHeadingRef,
    detailHeadingRef,
    preview,
    select,
    closeDetail,
    unfocus,
  } = useUnitSelection(BY_ID);

  const isRasterLandCover = view === 'landcover' && landCoverStyle === 'raster';
  const isNdviView = view === 'ndvi' || view === 'compare';
  const activeMeasure: VegetationMeasure = view === 'condition' ? conditionMeasure : landCoverMeasure;
  const selected = selectedId === null ? null : (BY_ID.get(selectedId) ?? null);
  const districts = useDistricts(focused !== null);
  const raster = useLandCoverRaster(isRasterLandCover, activeClasses);
  const ndviGrid = useNdviGrid(isNdviView);
  const { inspectPoint: inspectLandCover } = raster;
  const { inspectPoint: inspectNdvi, getFrameHref, getDeltaHref } = ndviGrid;

  const activeNdviFrame = NDVI_FRAMES[ndviIdx] ?? NDVI_FRAMES[DEFAULT_NDVI_IDX];
  const beforeFrame = NDVI_FRAMES[beforeIdx] ?? NDVI_FRAMES[DEFAULT_BEFORE_IDX];
  const afterFrame = NDVI_FRAMES[afterIdx] ?? NDVI_FRAMES[DEFAULT_AFTER_IDX];

  // Recompute inspected MODIS pixel reading whenever readiness, dates, or view change.
  const ndviInspected = useMemo(() => {
    if (!ndviPoint || !ndviGrid.ready) return null;
    if (view === 'ndvi') return inspectNdvi(ndviPoint.x, ndviPoint.y, ndviPoint.govId, ndviIdx);
    if (view === 'compare') return inspectNdvi(ndviPoint.x, ndviPoint.y, ndviPoint.govId, afterIdx, beforeIdx);
    return null;
  }, [ndviPoint, ndviGrid.ready, view, inspectNdvi, ndviIdx, afterIdx, beforeIdx]);

  // Auto-advance timeline while playing; pause on tab hide or view switch.
  const scopedIndices = useMemo(() => indicesForScope(timelineScope), [timelineScope]);

  useEffect(() => {
    if (!playing || view !== 'ndvi' || !ndviGrid.ready) return;
    const onVisibility = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      setNdviIdx((current) => {
        const pos = scopedIndices.indexOf(current);
        if (pos < 0 || pos >= scopedIndices.length - 1) {
          setPlaying(false);
          return scopedIndices[scopedIndices.length - 1] ?? current;
        }
        return scopedIndices[pos + 1];
      });
    }, 520);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [playing, view, ndviGrid.ready, scopedIndices]);

  // Restore deep link state once after mount.
  const [urlRead, setUrlRead] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('v');
    if (v === 'metrics') {
      setView('landcover');
      setLandCoverStyle('choropleth');
    } else if (isView(v)) {
      setView(v);
    }

    const m = params.get('m');
    if (isConditionMeasure(m)) {
      setConditionMeasure(m);
      if (!isView(v)) setView('condition');
    } else if (isLandCoverMeasure(m)) {
      setLandCoverMeasure(m);
    }

    if (params.get('style') === 'choropleth') setLandCoverStyle('choropleth');

    const clsParam = params.get('cls');
    if (clsParam) setActiveClasses(parseClassFilter(clsParam));

    const ym = params.get('ym');
    if (ym) setNdviIdx(findFrameIndex(ym, DEFAULT_NDVI_IDX));
    const b = params.get('b');
    if (b) setBeforeIdx(findFrameIndex(b, DEFAULT_BEFORE_IDX));
    const a = params.get('a');
    if (a) setAfterIdx(findFrameIndex(a, DEFAULT_AFTER_IDX));
    if (params.get('cm') === 'delta') setCompareMode('delta');

    const unit = BY_ID.get(params.get('u') ?? '');
    if (unit) setSelectedId(unit.id);
    setFocused(focusFromParam(params.get('f'), unit));
    setCompared(parseCompared(params.get('c'), (id) => BY_ID.has(id)));
    setUrlRead(true);
    // Read once on mount.
  }, []);

  const viewUrl = useCallback((href: string) => {
    const url = new URL(href);
    const set = (key: string, value: string | null) =>
      value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value);

    const defaultMeasureForView = view === 'condition' ? DEFAULT_CONDITION_MEASURE : DEFAULT_LANDCOVER_MEASURE;
    set('v', view === DEFAULT_VIEW ? null : view);
    set('style', view === 'landcover' && landCoverStyle === 'choropleth' ? 'choropleth' : null);
    set('m', !isNdviView && activeMeasure !== defaultMeasureForView ? activeMeasure : null);
    set('u', selectedId);
    set('f', focusParam(focused, selectedId));
    set('c', compared.length === 0 ? null : compared.join(','));
    set('cls', isRasterLandCover ? serializeClassFilter(activeClasses) : null);
    set('ym', view === 'ndvi' && ndviIdx !== DEFAULT_NDVI_IDX ? activeNdviFrame.ym : null);
    set('b', view === 'compare' ? beforeFrame.ym : null);
    set('a', view === 'compare' ? afterFrame.ym : null);
    set('cm', view === 'compare' && compareMode !== 'swipe' ? compareMode : null);
    url.searchParams.delete('sp'); // Remove the divider position from older links.

    return url.toString();
  }, [
    view,
    landCoverStyle,
    isNdviView,
    isRasterLandCover,
    activeMeasure,
    selectedId,
    focused,
    compared,
    activeClasses,
    ndviIdx,
    activeNdviFrame.ym,
    beforeFrame.ym,
    afterFrame.ym,
    compareMode,
  ]);

  useEffect(() => {
    if (!urlRead || timelineDragging || playing) return;
    // Coalesce repeated inputs before writing to WebKit's rate-limited history.
    const timer = window.setTimeout(() => {
      const current = window.location.href;
      const next = viewUrl(current);
      if (next !== current) window.history.replaceState(window.history.state, '', next);
    }, URL_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [urlRead, timelineDragging, playing, viewUrl]);

  // Dynamic values & indicator for sidebar UnitList in every view
  const sidebarData = useMemo(() => {
    if (view === 'ndvi') {
      const vals: Record<string, number> = {};
      for (const u of UNITS) {
        const v = activeNdviFrame.governorates[u.governorate_id];
        if (v !== null && v !== undefined) vals[u.id] = v;
      }
      const rows = [...UNITS]
        .sort((a, b) => (vals[b.id] ?? -Infinity) - (vals[a.id] ?? -Infinity))
        .map((unit) => ({ unit, value: vals[unit.id] }));
      return {
        indicator: NDVI_FRAME_INDICATOR,
        groups: [{ id: 'all', rows }] as UnitGroup[],
        max: Math.max(0.5, ...Object.values(vals)),
      };
    }

    if (view === 'compare') {
      const vals: Record<string, number> = {};
      for (const u of UNITS) {
        const va = beforeFrame.governorates[u.governorate_id];
        const vb = afterFrame.governorates[u.governorate_id];
        if (va !== null && va !== undefined && vb !== null && vb !== undefined) {
          vals[u.id] = Number((vb - va).toFixed(3));
        }
      }
      const rows = [...UNITS]
        .sort((a, b) => (vals[b.id] ?? -Infinity) - (vals[a.id] ?? -Infinity))
        .map((unit) => ({ unit, value: vals[unit.id] }));
      return {
        indicator: NDVI_DELTA_INDICATOR,
        groups: [{ id: 'all', rows }] as UnitGroup[],
        max: Math.max(0.25, ...Object.values(vals).map((v) => Math.abs(v))),
      };
    }

    const indicator = MEASURES[activeMeasure];
    const rows = [...UNITS]
      .sort((a, b) => compareUnits(activeMeasure, a.id, b.id))
      .map((unit) => ({ unit, value: VALUES[activeMeasure][unit.id] }));
    const max =
      activeMeasure === 'condition_level'
        ? 4
        : Math.max(0, ...UNITS.map((unit) => VALUES[activeMeasure][unit.id] ?? 0));
    return { indicator, groups: [{ id: 'all', rows }] as UnitGroup[], max };
  }, [view, activeNdviFrame, beforeFrame, afterFrame, activeMeasure]);

  const comparedUnits = useMemo(
    () => compared.map((id) => BY_ID.get(id)).filter((unit): unit is VegetationUnit => unit !== undefined),
    [compared],
  );
  const toggleCompare = useCallback((unitId: string) => setCompared((current) => toggleCompared(current, unitId)), []);
  const clearCompare = useCallback(() => setCompared([]), []);

  const toggleClass = useCallback((id: number) => {
    setActiveClasses((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectPreset = useCallback((ids: readonly number[]) => {
    setActiveClasses(new Set(ids));
  }, []);

  const handleSelectPoint = useCallback(
    ({ unitId, x, y }: { unitId: string; x: number; y: number }) => {
      const govId = drawingId(unitId);
      if (isRasterLandCover) {
        setInspected(inspectLandCover(x, y, govId));
      } else if (view === 'ndvi' || view === 'compare') {
        setNdviPoint({ x, y, govId });
      }
    },
    [isRasterLandCover, view, inspectLandCover],
  );

  const handleUnfocus = useCallback(() => {
    unfocus();
    setInspected(null);
    setNdviPoint(null);
  }, [unfocus]);

  const handleTableSelect = useCallback(
    (unitId: string) => {
      select(unitId);
      mapHeadingRef.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      });
    },
    [select, mapHeadingRef],
  );

  const copyLink = useCallback(
    () => void copyText(viewUrl(window.location.href), { successMessage: 'تم نسخ الرابط' }),
    [viewUrl],
  );
  const focusedName = focused === null ? null : NAMES.get(`gov:${focused}`);

  const ndviHref = view === 'ndvi' ? getFrameHref(ndviIdx) : null;
  const beforeHref = view === 'compare' && compareMode === 'swipe' ? getFrameHref(beforeIdx) : null;
  const afterHref = view === 'compare' && compareMode === 'swipe' ? getFrameHref(afterIdx) : null;
  const deltaHref = view === 'compare' && compareMode === 'delta' ? getDeltaHref(beforeIdx, afterIdx) : null;

  const mapUnderlay = useMemo(() => {
    if (isRasterLandCover) {
      return (
        <image
          href={raster.href}
          x={LANDCOVER_RASTER_BOX.x}
          y={LANDCOVER_RASTER_BOX.y}
          width={LANDCOVER_RASTER_BOX.width}
          height={LANDCOVER_RASTER_BOX.height}
          preserveAspectRatio="none"
        />
      );
    }
    if (view === 'ndvi' && ndviHref) {
      return (
        <image
          href={ndviHref}
          x={LANDCOVER_RASTER_BOX.x}
          y={LANDCOVER_RASTER_BOX.y}
          width={LANDCOVER_RASTER_BOX.width}
          height={LANDCOVER_RASTER_BOX.height}
          preserveAspectRatio="none"
        />
      );
    }
    if (view === 'compare' && compareMode === 'delta' && deltaHref) {
      return (
        <image
          href={deltaHref}
          x={LANDCOVER_RASTER_BOX.x}
          y={LANDCOVER_RASTER_BOX.y}
          width={LANDCOVER_RASTER_BOX.width}
          height={LANDCOVER_RASTER_BOX.height}
          preserveAspectRatio="none"
        />
      );
    }
    if (view === 'compare' && compareMode === 'swipe' && beforeHref && afterHref) {
      return ({ splitX }: UnderlayFrame) => {
        const sx = Math.max(0, Math.min(1000, splitX(split)));
        return (
          <g>
            <defs>
              <clipPath id="ndvi-swipe-after">
                <rect x={0} y={0} width={sx} height={831} />
              </clipPath>
              <clipPath id="ndvi-swipe-before">
                <rect x={sx} y={0} width={1000 - sx} height={831} />
              </clipPath>
            </defs>
            <image
              href={afterHref}
              clipPath="url(#ndvi-swipe-after)"
              x={LANDCOVER_RASTER_BOX.x}
              y={LANDCOVER_RASTER_BOX.y}
              width={LANDCOVER_RASTER_BOX.width}
              height={LANDCOVER_RASTER_BOX.height}
              preserveAspectRatio="none"
            />
            <image
              href={beforeHref}
              clipPath="url(#ndvi-swipe-before)"
              x={LANDCOVER_RASTER_BOX.x}
              y={LANDCOVER_RASTER_BOX.y}
              width={LANDCOVER_RASTER_BOX.width}
              height={LANDCOVER_RASTER_BOX.height}
              preserveAspectRatio="none"
            />
          </g>
        );
      };
    }
    return undefined;
  }, [isRasterLandCover, raster.href, view, ndviHref, compareMode, deltaHref, beforeHref, afterHref, split]);

  const usesTransparentFills = isRasterLandCover || isNdviView;

  const handleViewChange = useCallback((next: VegetationView) => {
    setView(next);
    setPlaying(false);
    setTimelineDragging(false);
    setInspected(null);
    setNdviPoint(null);
  }, []);

  const tabs = useTabList({ ids: VIEW_IDS, active: view, onChange: handleViewChange });

  const handleScopeChange = useCallback(
    (value: string) => {
      if (value === ALL_GOV) {
        setSelectedId(null);
        handleUnfocus();
        return;
      }
      select(`gov:${value}`);
    },
    [setSelectedId, handleUnfocus, select],
  );

  return (
    <MainLayout>
      <PageHeader
        title="الغطاء النباتي في سوريا"
        description="خريطة الغطاء الأرضي بدقة 10 أمتار (FAO 2024)، والاخضرار عبر الزمن والمقارنة قبل وبعد (NASA MODIS)، ورصد الجفاف (GIEWS)"
        subtitle={
          <>
            آخر مراجعة للبيانات: {formatGregorianSyrianShort(VEGETATION.meta.lastReviewed)}
            {' · '}
            آخر رصد عشري: {VEGETATION.currentCondition.dekadLabelAr}
          </>
        }
        breadcrumbs={[{ label: 'أطلس سوريا', href: '/atlas' }, { label: 'الغطاء النباتي في سوريا' }]}
        actions={
          <nav aria-label="أقسام الأطلس" className="flex flex-wrap gap-x-1">
            <Button asChild variant="ghost" size="sm">
              <Link href={focused ? `/atlas?u=gov%3A${focused}&f=${focused}` : '/atlas'}>أطلس سوريا</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={focused ? `/atlas/nights?gov=${focused}` : '/atlas/nights'}>سوريا في الليل</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/atlas/my-town">بلدتي اليوم</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={focused ? `/atlas/telecom?f=${focused}` : '/atlas/telecom'}>خريطة الاتصالات</Link>
            </Button>
          </nav>
        }
      />

      <PageShell className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-y border-border py-3">
          <div
            {...tabs.tabListProps}
            aria-label="أوضاع خريطة الغطاء النباتي"
            className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1"
          >
            {VIEWS.map((opt) => (
              <button key={opt.id} type="button" {...tabs.tabProps(opt.id)} className={STAGE_TAB}>
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {view === 'landcover' && (
              <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="أسلوب عرض الغطاء الأرضي">
                <Button
                  type="button"
                  size="sm"
                  variant={landCoverStyle === 'raster' ? 'outline' : 'ghost'}
                  aria-pressed={landCoverStyle === 'raster'}
                  className="h-9 px-2.5 text-xs sm:h-7"
                  onClick={() => setLandCoverStyle('raster')}
                >
                  تفصيلي 10م
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={landCoverStyle === 'choropleth' ? 'outline' : 'ghost'}
                  aria-pressed={landCoverStyle === 'choropleth'}
                  className="h-9 px-2.5 text-xs sm:h-7"
                  onClick={() => {
                    setLandCoverStyle('choropleth');
                    setInspected(null);
                  }}
                >
                  تلوين المحافظات
                </Button>
              </div>
            )}

            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <label htmlFor="veg-scope" className="sr-only">نطاق العرض الجغرافي</label>
              <Select value={focused ?? ALL_GOV} onValueChange={handleScopeChange}>
                <SelectTrigger id="veg-scope" className="h-11 min-w-[11rem] bg-card sm:h-9">
                  <SelectValue placeholder="كل سوريا" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_GOV}>كل سوريا</SelectItem>
                  {GOVERNORATE_OPTIONS.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      محافظة {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button variant="link" size="sm" className="h-11 px-0 sm:px-2 lg:hidden" asChild>
              <a href="#veg-results">{selected ? 'عرض التفاصيل' : 'قائمة المحافظات'}</a>
            </Button>
          </div>
        </div>

        <div
          {...tabs.panelProps(view)}
          className="mt-4 grid min-w-0 gap-4 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,2.4fr)] lg:gap-5"
        >
          <section
            aria-labelledby="veg-map-heading"
            className="min-w-0 self-start overflow-hidden rounded-xl border border-border bg-card lg:col-start-2 lg:row-start-1"
          >
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 sm:px-4">
              <h2 id="veg-map-heading" tabIndex={-1} ref={mapHeadingRef} className="scroll-mt-24 font-display text-lg font-bold">
                {focusedName ? `محافظة ${focusedName}` : 'خريطة الغطاء النباتي في سوريا'}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {focusedName ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-11 sm:h-9"
                    onClick={() => {
                      handleUnfocus();
                      mapHeadingRef.current?.focus({ preventScroll: true });
                    }}
                  >
                    <ArrowRight aria-hidden="true" />
                    كل سوريا
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {view === 'condition'
                      ? `رصد FAO GIEWS: ${VEGETATION.currentCondition.dekadLabelAr}`
                      : view === 'ndvi'
                        ? `NASA MODIS · ${formatNdviMonthAr(activeNdviFrame.ym)}`
                        : view === 'compare'
                          ? `${formatNdviMonthAr(beforeFrame.ym)} ← ${formatNdviMonthAr(afterFrame.ym)}`
                          : `FAO ${VEGETATION.landCover.year} · دقة التصنيف ${VEGETATION.landCover.overallAccuracyPct}%`}
                  </p>
                )}
              </div>
            </div>

            <div className="relative mx-auto aspect-[1000/831] max-h-[34rem] w-full overflow-hidden border-y border-border bg-muted lg:aspect-auto lg:h-[clamp(23rem,48svh,34rem)] [container-type:size]">
              <div className="relative mx-auto h-full w-[min(100%,calc(100cqh*1000/665))]">
                <AtlasMap
                  level="governorate"
                  indicator={sidebarData.indicator}
                  values={usesTransparentFills ? null : VALUES[activeMeasure]}
                  districts={districts.data}
                  focused={focused}
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  names={NAMES}
                  onSelect={select}
                  onSelectPoint={usesTransparentFills ? handleSelectPoint : undefined}
                  onHover={preview}
                  onUnfocus={handleUnfocus}
                  underlay={mapUnderlay}
                  hatchUnderlayGaps={isNdviView}
                  transparentFills={usesTransparentFills}
                />

                {view === 'compare' && compareMode === 'swipe' && ndviGrid.ready && (
                  <SwipeOverlay
                    split={split}
                    beforeLabel={formatNdviMonthAr(beforeFrame.ym)}
                    afterLabel={formatNdviMonthAr(afterFrame.ym)}
                    onSplit={setSplit}
                  />
                )}
              </div>

              {isRasterLandCover && raster.status === 'loading' && (
                <p role="status" className="absolute start-2 top-2 rounded-md bg-card px-2.5 py-1 text-xs text-muted-foreground">
                  جارٍ تجهيز التصفية التفاعلية للخريطة…
                </p>
              )}

              {isNdviView && ndviGrid.status === 'loading' && (
                <p role="status" className="absolute start-2 top-2 rounded-md bg-card px-2.5 py-1 text-xs text-muted-foreground">
                  جارٍ تحميل خرائط NASA MODIS ({Math.round(NDVI_MANIFEST.grid.packedBytes / 1024)} كيلوبايت)…
                </p>
              )}
            </div>

            {isRasterLandCover && raster.status === 'error' && (
              <Alert variant="destructive" className="m-3 w-auto flex-wrap items-center text-xs">
                <span className="flex-1">
                  تعذّر تحميل شبكة التصفية التفاعلية؛ تُعرض الخريطة كنظرة عامة غير مفلترة دون فحص النقاط.
                </span>
                <Button variant="outline" size="sm" onClick={raster.retry}>
                  إعادة المحاولة
                </Button>
              </Alert>
            )}

            {isNdviView && ndviGrid.status === 'error' && (
              <Alert variant="destructive" className="m-3 w-auto flex-wrap items-center text-xs">
                <span className="flex-1">
                  تعذّر تحميل بيانات خرائط الاخضرار (NASA MODIS). تحقّق من الاتصال وأعد المحاولة.
                </span>
                <Button variant="outline" size="sm" onClick={ndviGrid.retry}>
                  إعادة المحاولة
                </Button>
              </Alert>
            )}

            {isRasterLandCover ? (
              <LandCoverLegend
                activeClasses={activeClasses}
                gridReady={raster.ready}
                inspected={inspected}
                onToggleClass={toggleClass}
                onSelectPreset={selectPreset}
                onDismissInspection={() => setInspected(null)}
              />
            ) : view === 'ndvi' ? (
              <NdviTimelinePanel
                scope={timelineScope}
                onScopeChange={(nextScope) => {
                  setTimelineScope(nextScope);
                  setPlaying(false);
                  const nextIndices = indicesForScope(nextScope);
                  if (nextIndices.length > 0 && !nextIndices.includes(ndviIdx)) {
                    setNdviIdx(nextIndices[nextIndices.length - 1]);
                  }
                }}
                frameIdx={ndviIdx}
                playing={playing}
                focusedGovId={focused}
                inspected={ndviInspected}
                onFrameChange={(idx) => {
                  setPlaying(false);
                  setNdviIdx(idx);
                }}
                onDragging={setTimelineDragging}
                onTogglePlay={() => {
                  if (!playing) {
                    const pos = scopedIndices.indexOf(ndviIdx);
                    if (pos < 0 || pos >= scopedIndices.length - 1) {
                      setNdviIdx(scopedIndices[0] ?? 0);
                    }
                  }
                  setPlaying((p) => !p);
                }}
                onDismissInspection={() => setNdviPoint(null)}
              />
            ) : view === 'compare' ? (
              <NdviComparePanel
                beforeIdx={beforeIdx}
                afterIdx={afterIdx}
                compareMode={compareMode}
                split={split}
                focusedGovId={focused}
                inspected={ndviInspected}
                onBeforeChange={setBeforeIdx}
                onAfterChange={setAfterIdx}
                onSwap={() => {
                  setBeforeIdx(afterIdx);
                  setAfterIdx(beforeIdx);
                }}
                onCompareModeChange={setCompareMode}
                onSplitChange={setSplit}
                onDismissInspection={() => setNdviPoint(null)}
              />
            ) : (
              <AtlasLegend indicator={sidebarData.indicator} level="governorate" estimate={false} />
            )}

            <details className="group border-t border-border px-3 sm:px-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
                مصدر الطبقة والمنهجية
                <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground group-open:rotate-180" />
              </summary>
              <div className="space-y-1.5 pb-3 text-xs leading-relaxed text-muted-foreground">
                {view === 'condition' ? (
                  <>
                    <p>
                      منظمة الأغذية والزراعة للأمم المتحدة (FAO GIEWS / ASIS) — {VEGETATION.currentCondition.dekadLabelAr} (
                      {VEGETATION.currentCondition.asOf}).
                    </p>
                    <p>{VEGETATION.currentCondition.disclaimerAr}</p>
                  </>
                ) : isNdviView ? (
                  <p>
                    صور الأقمار الصناعية NASA {NDVI_MANIFEST.source.product} ({NDVI_MANIFEST.source.satellite}، دقة أصلية{' '}
                    {NDVI_MANIFEST.source.resolutionMeters}م، رخصة مفتوحة للملكية العامة) مجمّعة على شبكة{' '}
                    <span dir="ltr" className="tabular-nums">
                      {NDVI_MANIFEST.grid.width}×{NDVI_MANIFEST.grid.height}
                    </span>{' '}
                    لمتابعة تذبذب الاخضرار بين مواسم المطر والجفاف من 2012 حتى 2026.
                  </p>
                ) : (
                  <p>
                    خريطة الغطاء الأرضي لسوريا لعام {VEGETATION.landCover.year} من منظمة الأغذية والزراعة (FAO) برخصة{' '}
                    {VEGETATION.landCover.license}، بدقة أصلية {VEGETATION.landCover.resolutionMeters} أمتار ودقة تصنيف إجمالية{' '}
                    {VEGETATION.landCover.overallAccuracyPct}%.
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 pt-1">
                  <a href="#sources" className="inline-flex min-h-8 items-center text-primary underline underline-offset-2">
                    كل المصادر وقاعدة التصنيف
                  </a>
                  <Link href="/ghars" className="inline-flex min-h-8 items-center text-primary underline underline-offset-2">
                    دليل غرس للزراعة المنزلية
                  </Link>
                </div>
              </div>
            </details>
          </section>

          <section
            id="veg-results"
            tabIndex={-1}
            aria-label="استكشاف المحافظات"
            className="min-w-0 scroll-mt-24 rounded-xl border border-border bg-card lg:col-start-1 lg:row-start-1 lg:min-h-0 lg:overflow-hidden lg:[contain:size]"
          >
            <div hidden={selected !== null} className="lg:h-full">
              <div className="flex h-full flex-col">
                <div className="space-y-3 border-b border-border p-3 sm:p-4">
                  <h2 className="font-display text-xl font-bold">المحافظات</h2>
                  {isNdviView ? (
                    <p className="text-xs text-muted-foreground">
                      {view === 'ndvi'
                        ? `متوسط الاخضرار (NDVI) — ${formatNdviMonthAr(activeNdviFrame.ym)}`
                        : `التغيّر في الاخضرار: ${formatNdviMonthAr(beforeFrame.ym)} ← ${formatNdviMonthAr(afterFrame.ym)}`}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="veg-measure"
                        className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        <span>{isRasterLandCover ? 'ترتيب المحافظات حسب' : 'المؤشر وترتيب المحافظات'}</span>
                      </label>
                      {view === 'condition' ? (
                        <Select
                          value={conditionMeasure}
                          onValueChange={(val) => isConditionMeasure(val) && setConditionMeasure(val)}
                        >
                          <SelectTrigger
                            id="veg-measure"
                            className="h-10 w-full rounded-lg border-border/80 bg-muted/40 text-sm font-medium transition-colors hover:bg-muted/70"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CONDITION_MEASURES.map((opt) => (
                              <SelectItem key={opt.id} value={opt.id}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Select
                          value={landCoverMeasure}
                          onValueChange={(val) => isLandCoverMeasure(val) && setLandCoverMeasure(val)}
                        >
                          <SelectTrigger
                            id="veg-measure"
                            className="h-10 w-full rounded-lg border-border/80 bg-muted/40 text-sm font-medium transition-colors hover:bg-muted/70"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LANDCOVER_MEASURES.map((opt) => (
                              <SelectItem key={opt.id} value={opt.id}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  )}
                </div>

                <UnitList
                  groups={sidebarData.groups}
                  indicator={sidebarData.indicator}
                  level="governorate"
                  loading={false}
                  selectedId={selectedId}
                  max={sidebarData.max}
                  onSelect={select}
                  onHover={preview}
                />
              </div>
            </div>

            {selected && (
              <VegetationUnitCard
                key={selected.id}
                unit={selected}
                measure={activeMeasure}
                activeOverride={(() => {
                  if (!isNdviView) return undefined;
                  const rows = sidebarData.groups[0]?.rows ?? [];
                  const validRows = rows.filter((r) => r.value !== undefined);
                  const idx = validRows.findIndex((r) => r.unit.id === selected.id);
                  const row = rows.find((r) => r.unit.id === selected.id);
                  const rank = idx >= 0 ? { rank: idx + 1, of: validRows.length } : undefined;
                  if (view === 'ndvi') {
                    return {
                      indicator: NDVI_FRAME_INDICATOR,
                      label: `${NDVI_FRAME_INDICATOR.label_ar} — ${formatNdviMonthAr(activeNdviFrame.ym)}`,
                      value: row?.value,
                      rank,
                    } satisfies ActiveMeasureOverride;
                  }
                  return {
                    indicator: NDVI_DELTA_INDICATOR,
                    label: `${NDVI_DELTA_INDICATOR.label_ar} — ${formatNdviMonthAr(beforeFrame.ym)} ← ${formatNdviMonthAr(afterFrame.ym)}`,
                    value: row?.value,
                    rank,
                    signed: true,
                    comparison: {
                      beforeLabel: formatNdviMonthAr(beforeFrame.ym),
                      afterLabel: formatNdviMonthAr(afterFrame.ym),
                      beforeValue: beforeFrame.governorates[selected.governorate_id] ?? null,
                      afterValue: afterFrame.governorates[selected.governorate_id] ?? null,
                    },
                  } satisfies ActiveMeasureOverride;
                })()}
                headingRef={detailHeadingRef}
                onClose={closeDetail}
                onCopyLink={copyLink}
                compare={{
                  added: compared.includes(selected.id),
                  full: compared.length >= COMPARE_LIMIT,
                  onToggle: () => toggleCompare(selected.id),
                }}
              />
            )}
          </section>
        </div>
        {VIEWS.filter((opt) => opt.id !== view).map((opt) => (
          <div key={opt.id} {...tabs.panelProps(opt.id)} hidden />
        ))}
      </PageShell>

      {comparedUnits.length > 0 && (
        <PageShell className="pt-10">
          <VegetationCompareTray units={comparedUnits} onRemove={toggleCompare} onClear={clearCompare} />
        </PageShell>
      )}

      <PageShell as="section" className="pt-10">
        <h2 className="mb-4 font-display text-xl font-bold text-foreground">سوريا في أربعة أرقام</h2>
        <VegetationNationalFigures />
      </PageShell>

      <PageShell as="section" className="pt-12">
        <h2 id="history" className="scroll-mt-24 font-display text-xl font-bold text-foreground">
          التغير التاريخي ({VEGETATION.historical.periodLabel})
        </h2>
        <p className="mb-5 mt-1 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
          رصد خسارة الغطاء الشجري وتراجع المساحات المروية مقارنة بالمعدلات التاريخية، مع التوضيحات المنهجية وحدود البيانات.
        </p>
        <VegetationHistorical />
      </PageShell>

      <PageShell as="section" className="pt-12">
        <h2 id="veg-data" className="mb-1 scroll-mt-24 font-display text-xl font-bold text-foreground">
          جدول البيانات
        </h2>
        <VegetationTable selectedId={selectedId} onSelect={handleTableSelect} />
      </PageShell>

      <PageShell as="section" className="pb-14 pt-12">
        <h2 id="sources" className="mb-4 scroll-mt-24 font-display text-xl font-bold text-foreground">
          المصادر والمنهجية
        </h2>
        <VegetationSources />
      </PageShell>
    </MainLayout>
  );
}
