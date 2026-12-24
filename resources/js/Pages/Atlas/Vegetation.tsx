import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, ArrowUpDown, ChevronDown } from 'lucide-react';
import { PageShell } from '@/Components/layout';
import { Alert } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import MainLayout from '@/Layouts/MainLayout';
import { copyText } from '@/Lib/copy';
import { ProjectIcon } from '@/Lib/projectIcons';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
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
import { AtlasLegend } from './_components/AtlasLegend';
import { AtlasMap } from './_components/AtlasMap';
import { Segmented } from './_components/Segmented';
import { UnitList, type UnitGroup } from './_components/UnitList';
import { LandCoverLegend } from './_components/vegetation/LandCoverLegend';
import { VegetationCompareTray } from './_components/vegetation/VegetationCompareTray';
import {
  VegetationHistorical,
  VegetationNationalFigures,
  VegetationSources,
  VegetationTable,
} from './_components/vegetation/VegetationSections';
import { VegetationUnitCard } from './_components/vegetation/VegetationUnitCard';
import {
  LANDCOVER_RASTER_BOX,
  useLandCoverRaster,
  type PixelInspection,
} from './_components/vegetation/useLandCoverRaster';
import { focusFromParam, focusParam } from './_lib/focusParam';
import { useDistricts } from './_lib/geometry';
import { useUnitSelection } from './_lib/useUnitSelection';

/**
 * `/atlas/vegetation`: Syria's vegetation cover and monitoring on the Atlas
 * drawing — FAO 2024 10m-derived land cover raster, governorate land cover
 * choropleths, FAO GIEWS / ASIS dekadal condition indicators, and 2001–2025
 * historical change (docs/modules/atlas-vegetation.md).
 */
export default function AtlasVegetationPage() {
  const [view, setView] = useState<VegetationView>(DEFAULT_VIEW);
  const [landCoverMeasure, setLandCoverMeasure] = useState<LandCoverMeasure>(DEFAULT_LANDCOVER_MEASURE);
  const [conditionMeasure, setConditionMeasure] = useState<ConditionMeasure>(DEFAULT_CONDITION_MEASURE);
  const [activeClasses, setActiveClasses] = useState<Set<number>>(() => new Set(ALL_CLASS_IDS));
  const [inspected, setInspected] = useState<PixelInspection | null>(null);
  const [compared, setCompared] = useState<string[]>([]);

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

  const activeMeasure: VegetationMeasure = view === 'condition' ? conditionMeasure : landCoverMeasure;
  const indicator = MEASURES[activeMeasure];
  const selected = selectedId === null ? null : (BY_ID.get(selectedId) ?? null);
  const districts = useDistricts(focused !== null);
  const raster = useLandCoverRaster(view === 'landcover', activeClasses);
  const { inspectPoint } = raster;

  // Restore deep link state once after mount: ?v=&m=&u=&f=&c=&cls=
  const [urlRead, setUrlRead] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('v');
    const nextView = isView(v) ? v : DEFAULT_VIEW;
    setView(nextView);

    const m = params.get('m');
    if (isConditionMeasure(m)) {
      setConditionMeasure(m);
      if (!isView(v)) setView('condition');
    } else if (isLandCoverMeasure(m)) {
      setLandCoverMeasure(m);
    }

    const clsParam = params.get('cls');
    if (clsParam) setActiveClasses(parseClassFilter(clsParam));

    const unit = BY_ID.get(params.get('u') ?? '');
    if (unit) setSelectedId(unit.id);
    setFocused(focusFromParam(params.get('f'), unit));
    setCompared(parseCompared(params.get('c'), (id) => BY_ID.has(id)));
    setUrlRead(true);
    // Read once on mount.
  }, []);

  useEffect(() => {
    if (!urlRead) return;
    const url = new URL(window.location.href);
    const set = (key: string, value: string | null) =>
      value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value);

    const defaultMeasureForView = view === 'condition' ? DEFAULT_CONDITION_MEASURE : DEFAULT_LANDCOVER_MEASURE;
    set('v', view === DEFAULT_VIEW ? null : view);
    set('m', activeMeasure === defaultMeasureForView ? null : activeMeasure);
    set('u', selectedId);
    set('f', focusParam(focused, selectedId));
    set('c', compared.length === 0 ? null : compared.join(','));
    set('cls', view === 'landcover' ? serializeClassFilter(activeClasses) : null);

    const next = url.toString();
    if (next !== window.location.href) window.history.replaceState(window.history.state, '', next);
  }, [urlRead, view, activeMeasure, selectedId, focused, compared, activeClasses]);

  const listGroups = useMemo<UnitGroup[]>(() => {
    const rows = [...UNITS]
      .sort((a, b) => compareUnits(activeMeasure, a.id, b.id))
      .map((unit) => ({ unit, value: VALUES[activeMeasure][unit.id] }));
    return [{ id: 'all', rows }];
  }, [activeMeasure]);

  const max = useMemo(() => {
    if (activeMeasure === 'condition_level') return 4;
    return Math.max(0, ...UNITS.map((unit) => VALUES[activeMeasure][unit.id] ?? 0));
  }, [activeMeasure]);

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
      if (view !== 'landcover') return;
      setInspected(inspectPoint(x, y, drawingId(unitId)));
    },
    [view, inspectPoint],
  );

  const handleUnfocus = useCallback(() => {
    unfocus();
    setInspected(null);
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

  const copyLink = useCallback(() => void copyText(window.location.href, { successMessage: 'تم نسخ الرابط' }), []);
  const focusedName = focused === null ? null : NAMES.get(`gov:${focused}`);

  const rasterUnderlay = useMemo(
    () =>
      view === 'landcover' ? (
        <image
          href={raster.href}
          x={LANDCOVER_RASTER_BOX.x}
          y={LANDCOVER_RASTER_BOX.y}
          width={LANDCOVER_RASTER_BOX.width}
          height={LANDCOVER_RASTER_BOX.height}
          preserveAspectRatio="none"
        />
      ) : undefined,
    [view, raster.href],
  );

  return (
    <MainLayout>
      <PageShell className="pb-2 pt-5 sm:pt-8">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="flex items-start gap-2.5">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ProjectIcon name="ghars" className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold leading-tight text-foreground sm:text-3xl">
                الغطاء النباتي في سوريا
              </h1>
              <p className="text-sm leading-snug text-muted-foreground">
                خريطة الغطاء الأرضي بدقة 10 أمتار (FAO 2024)، ورصد الجفاف والاخضرار (GIEWS)، والتغير التاريخي
              </p>
              <p className="mt-1 text-xs leading-snug text-muted-foreground">
                آخر مراجعة للبيانات: {formatGregorianSyrianShort(VEGETATION.meta.lastReviewed)}
                {' · '}
                آخر رصد عشري: {VEGETATION.currentCondition.dekadLabelAr}
              </p>
            </div>
          </div>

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
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3 border-y border-border py-3">
          <Segmented
            label="العرض"
            options={VIEWS}
            value={view}
            onChange={(next) => {
              setView(next);
              if (next !== 'landcover') setInspected(null);
            }}
          />

          <Button variant="link" size="sm" className="ms-auto h-11 px-0 sm:px-2 lg:hidden" asChild>
            <a href="#veg-results">{selected ? 'عرض التفاصيل' : 'قائمة المحافظات'}</a>
          </Button>
        </div>

        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,2.4fr)] lg:gap-5">
          <section
            aria-labelledby="veg-map-heading"
            className="min-w-0 self-start overflow-hidden rounded-xl border border-border bg-card lg:col-start-2 lg:row-start-1"
          >
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 sm:px-4">
              <h2 id="veg-map-heading" tabIndex={-1} ref={mapHeadingRef} className="scroll-mt-24 font-display text-lg font-bold">
                {focusedName ? `محافظة ${focusedName}` : 'خريطة الغطاء النباتي في سوريا'}
              </h2>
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
                    : `خريطة FAO ${VEGETATION.landCover.year} · دقة التصنيف ${VEGETATION.landCover.overallAccuracyPct}%`}
                </p>
              )}
            </div>

            <div className="relative mx-auto aspect-[1000/831] max-h-[34rem] w-full overflow-hidden border-y border-border bg-muted lg:aspect-auto lg:h-[clamp(23rem,48svh,34rem)] [container-type:size]">
              <div className="mx-auto h-full w-[min(100%,calc(100cqh*1000/665))]">
                <AtlasMap
                  level="governorate"
                  indicator={indicator}
                  values={view === 'landcover' ? null : VALUES[activeMeasure]}
                  districts={districts.data}
                  focused={focused}
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  names={NAMES}
                  onSelect={select}
                  onSelectPoint={view === 'landcover' ? handleSelectPoint : undefined}
                  onHover={preview}
                  onUnfocus={handleUnfocus}
                  underlay={rasterUnderlay}
                  transparentFills={view === 'landcover'}
                />
              </div>

              {view === 'landcover' && raster.status === 'loading' && (
                <p role="status" className="absolute start-2 top-2 rounded-md bg-card px-2.5 py-1 text-xs text-muted-foreground">
                  جارٍ تجهيز التصفية التفاعلية للخريطة…
                </p>
              )}
            </div>

            {view === 'landcover' && raster.status === 'error' && (
              <Alert variant="destructive" className="m-3 w-auto flex-wrap items-center text-xs">
                <span className="flex-1">
                  تعذّر تحميل شبكة التصفية التفاعلية؛ تُعرض الخريطة كنظرة عامة غير مفلترة دون فحص النقاط.
                </span>
                <Button variant="outline" size="sm" onClick={raster.retry}>
                  إعادة المحاولة
                </Button>
              </Alert>
            )}

            {view === 'landcover' ? (
              <LandCoverLegend
                activeClasses={activeClasses}
                gridReady={raster.ready}
                inspected={inspected}
                onToggleClass={toggleClass}
                onSelectPreset={selectPreset}
                onDismissInspection={() => setInspected(null)}
              />
            ) : (
              <AtlasLegend indicator={indicator} level="governorate" estimate={false} />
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
                  <div className="space-y-1.5">
                    <label
                      htmlFor="veg-measure"
                      className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                    >
                      <ArrowUpDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>{view === 'landcover' ? 'ترتيب المحافظات حسب' : 'المؤشر وترتيب المحافظات'}</span>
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
                </div>

                <UnitList
                  groups={listGroups}
                  indicator={indicator}
                  level="governorate"
                  loading={false}
                  selectedId={selectedId}
                  max={max}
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
