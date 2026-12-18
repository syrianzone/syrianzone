import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Search, X } from 'lucide-react';
import { Link } from '@inertiajs/react';
import { PageShell } from '@/Components/layout';
import { Alert } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import MainLayout from '@/Layouts/MainLayout';
import { normalizeArabic } from '@/Lib/arabic';
import { copyText } from '@/Lib/copy';
import { ProjectIcon } from '@/Lib/projectIcons';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useAtlasEnvironment, type AtlasEnvironment } from '@/Domain/atlas/api';
import { ESTIMATE_NOTES, ESTIMATE_SOURCES, LIVE_SOURCES, citationNumbers, periodAr, sourceAnchor } from '@/Domain/atlas/datasets';
import { COMPARE_LIMIT, parseCompared, toggleCompared } from '@/Domain/atlas/compare';
import { DEFAULT_MEASURE, isLive, measureGroups, rankOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import { LEVEL_LABELS, isLevel, type AtlasLevel, type AtlasSummary, type AtlasUnit } from '@/Domain/atlas/units';
import { AtlasLegend } from './_components/AtlasLegend';
import { AtlasMap } from './_components/AtlasMap';
import { CompareTray } from './_components/CompareTray';
import { DataTable } from './_components/DataTable';
import { LevelSwitch, MeasurePicker } from './_components/MeasurePicker';
import { SourcesSection } from './_components/SourcesSection';
import { UnitDetail } from './_components/UnitDetail';
import { UnitList, type UnitGroup, type UnitRow } from './_components/UnitList';
import { GOVERNORATE_SHAPES, useDistricts } from './_lib/geometry';

type Sort = 'value' | 'official';

/** A live measure's reading of each governorate, from the environment answer. */
function liveValues(key: string, environment: AtlasEnvironment | undefined): Record<string, number> | null {
  if (!environment) return null;
  const values: Record<string, number> = {};
  for (const [unitId, live] of Object.entries(environment.units)) {
    const value = key === 'us_aqi' ? live.air?.us_aqi : live.weather?.temperature_c;
    if (value !== null && value !== undefined) values[unitId] = value;
  }
  return values;
}

export default function AtlasPage({ atlas }: { atlas: AtlasSummary }) {
  const groups = useMemo(() => measureGroups(atlas.indicators), [atlas.indicators]);
  if (groups.length === 0 || atlas.units.length === 0) return <EmptyAtlas />;
  return <Atlas atlas={atlas} groups={groups} />;
}

function Title({ asOf }: { asOf: string | null }) {
  return (
    <div className="flex items-start gap-2.5">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <ProjectIcon name="atlas" className="h-5 w-5" />
      </span>
      <div>
        <h1 className="font-display text-2xl font-bold leading-tight sm:text-3xl text-foreground">أطلس سوريا</h1>
        <p className="text-sm leading-snug text-muted-foreground">السكان والنزوح والمناخ والتقسيمات الإدارية، حسب المحافظة والمنطقة</p>
        {asOf && <p className="mt-1 text-xs leading-snug text-muted-foreground">آخر تحديث للبيانات: {formatGregorianSyrianShort(asOf)}</p>}
      </div>
    </div>
  );
}

function EmptyAtlas() {
  return (
    <MainLayout>
      <PageShell className="py-10">
        <Title asOf={null} />
        <Alert variant="info" role="status" className="mt-6">
          لم تُستورد بيانات الأطلس بعد. ستظهر هنا خريطة المحافظات والمناطق بأرقامها ومصادرها.
        </Alert>
      </PageShell>
    </MainLayout>
  );
}

function Atlas({ atlas, groups }: { atlas: AtlasSummary; groups: ReturnType<typeof measureGroups> }) {
  const indicators = useMemo(() => new Map(atlas.indicators.map((indicator) => [indicator.key, indicator])), [atlas.indicators]);
  const byId = useMemo(() => new Map(atlas.units.map((unit) => [unit.id, unit])), [atlas.units]);
  const names = useMemo(() => new Map(atlas.units.map((unit) => [unit.id, unit.name_ar])), [atlas.units]);
  const citations = useMemo(() => citationNumbers(atlas.datasets), [atlas.datasets]);
  const storedValues = atlas.values as Record<string, Record<string, number>>;

  const drawable = (key: string) => groups.some((group) => group.indicators.some((indicator) => indicator.key === key));
  const [measure, setMeasure] = useState(() => (drawable(DEFAULT_MEASURE) ? DEFAULT_MEASURE : groups[0].indicators[0].key));
  const [level, setLevel] = useState<AtlasLevel>('governorate');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('value');
  const [compared, setCompared] = useState<string[]>([]);

  const indicator = indicators.get(measure) as AtlasIndicator;
  const live = isLive(indicator);
  /** Which part of the live answer feeds the measure on the map. */
  const liveKey = indicator.source === 'open-meteo-air' ? 'air' : 'weather';
  // A live measure exists for the governorates only: the level switch goes away with it.
  const shownLevel: AtlasLevel = live ? 'governorate' : level;

  const environment = useAtlasEnvironment(null, live);
  const values = useMemo<Record<string, number> | null>(() => {
    if (!live) return storedValues[measure] ?? {};
    if (environment.isError) return {};
    return liveValues(measure, environment.data);
  }, [live, storedValues, measure, environment.isError, environment.data]);

  const selected = selectedId === null ? null : (byId.get(selectedId) ?? null);
  const districts = useDistricts(shownLevel === 'district' || focused !== null || selected?.level === 'district');

  // ?m=population_total&l=district&u=dist:aleppo/dayr-hafir&f=aleppo, read once
  // after mount (as /crossings reads ?c=), then kept in step without a history entry.
  const [urlRead, setUrlRead] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('m');
    if (m && drawable(m)) setMeasure(m);
    const l = params.get('l');
    const explicitLevel = isLevel(l);
    if (explicitLevel) setLevel(l);
    const u = params.get('u');
    const unit = u === null ? undefined : byId.get(u);
    if (unit) {
      setSelectedId(unit.id);
      // A unit-only link restores its level so its row exists in the list,
      // while an explicit `l=` (e.g. `l=district&u=gov:aleppo`) is preserved.
      if (!explicitLevel && isLevel(unit.level)) setLevel(unit.level);
      setFocused(unit.governorate_id);
    }
    const f = params.get('f');
    if (f && GOVERNORATE_SHAPES.has(f)) setFocused(f);
    setCompared(parseCompared(params.get('c'), (id) => byId.has(id)));
    setUrlRead(true);
    // Read once, on mount.
  }, []);

  useEffect(() => {
    if (!urlRead) return;
    const url = new URL(window.location.href);
    const set = (key: string, value: string | null) => (value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value));
    set('m', measure === DEFAULT_MEASURE ? null : measure);
    set('l', level === 'governorate' ? null : level);
    set('u', selectedId);
    set('f', focused);
    set('c', compared.length === 0 ? null : compared.join(','));
    const next = url.toString();
    if (next !== window.location.href) window.history.replaceState(window.history.state, '', next);
  }, [urlRead, measure, level, selectedId, focused, compared]);

  const mapHeadingRef = useRef<HTMLHeadingElement>(null);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const focusDetailRef = useRef(false);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (selectedId !== null && focusDetailRef.current) {
      focusDetailRef.current = false;
      detailHeadingRef.current?.focus();
    }
    if (selectedId === null && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      const origin = returnFocusRef.current;
      if (origin?.isConnected && origin.getClientRects().length > 0) origin.focus();
      else searchRef.current?.focus();
      returnFocusRef.current = null;
    }
  }, [selectedId]);

  // A tap fires mouseenter with no mouseleave, which would latch a preview on a
  // phone: only devices that can hover preview. The list and the map share it.
  const preview = useCallback((unitId: string | null) => {
    if (unitId !== null && !window.matchMedia('(hover: hover)').matches) return;
    setHoveredId(unitId);
  }, []);

  // Picking a unit, from the list or the map, focuses its governorate.
  const select = useCallback(
    (unitId: string, origin?: HTMLButtonElement) => {
      const unit = byId.get(unitId);
      if (!unit) return;
      if (unitId === selectedId) {
        detailHeadingRef.current?.focus();
      } else {
        returnFocusRef.current = origin ?? mapHeadingRef.current;
        focusDetailRef.current = true;
      }
      setSelectedId(unitId);
      setHoveredId(null);
      setFocused(unit.governorate_id);
    },
    [byId, selectedId],
  );

  const closeDetail = useCallback(() => {
    restoreFocusRef.current = true;
    setSelectedId(null);
    setHoveredId(null);
  }, []);
  const unfocus = useCallback(() => setFocused(null), []);

  // Escape closes the card, then leaves the focused governorate.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"]')) return;
      if (selectedId !== null) closeDetail();
      else if (focused !== null) unfocus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, focused, closeDetail, unfocus]);

  // The list: the level's units, searched, then ranked or in the official order.
  const listGroups = useMemo<UnitGroup[]>(() => {
    const needle = normalizeArabic(query.trim());
    const matches = (unit: AtlasUnit) =>
      !needle || normalizeArabic(unit.name_ar).includes(needle) || (unit.name_en ?? '').toLowerCase().includes(query.trim().toLowerCase());
    // A typed search can find districts anywhere, even when the map is focused.
    const units = atlas.units.filter(
      (unit) => unit.level === shownLevel && matches(unit) && (shownLevel === 'governorate' || focused === null || needle || unit.governorate_id === focused),
    );
    const row = (unit: AtlasUnit): UnitRow => ({ unit, value: values?.[unit.id] });

    if (sort === 'value') {
      const rows = units.map((unit) => ({
        ...row(unit),
        parentName: shownLevel === 'district' && (focused === null || needle) ? byId.get(`gov:${unit.governorate_id}`)?.name_ar : undefined,
      }));
      rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
      return [{ id: 'all', rows }];
    }
    if (shownLevel === 'governorate') return [{ id: 'all', rows: units.map(row) }];

    return atlas.units
      .filter((unit) => unit.level === 'governorate')
      .map((governorate) => ({
        id: governorate.id,
        heading: { name: governorate.name_ar, total: values?.[governorate.id] },
        rows: units.filter((unit) => unit.governorate_id === governorate.governorate_id).map(row),
      }))
      .filter((group) => group.rows.length > 0);
  }, [atlas.units, byId, focused, query, shownLevel, sort, values]);

  const matchCount = listGroups.reduce((n, group) => n + group.rows.length, 0);
  const max = useMemo(() => {
    let found = 0;
    for (const unit of atlas.units) {
      if (unit.level === shownLevel) found = Math.max(found, values?.[unit.id] ?? 0);
    }
    return found;
  }, [atlas.units, shownLevel, values]);

  const dataset = atlas.datasets.find((candidate) => candidate.source === indicator.source);
  const liveSource = LIVE_SOURCES.find((candidate) => candidate.source === indicator.source);
  const estimate = ESTIMATE_SOURCES.has(indicator.source);

  // The selected unit's place among its level by the measure shown.
  const selectedValue = selected === null ? undefined : values?.[selected.id];
  const rank = useMemo(() => {
    if (selected === null || values === null) return null;
    const ids = atlas.units.filter((unit) => unit.level === selected.level).map((unit) => unit.id);
    return rankOf(selected.id, ids, values);
  }, [atlas.units, selected, values]);

  const comparedUnits = useMemo(() => compared.map((id) => byId.get(id)).filter((unit): unit is AtlasUnit => unit !== undefined), [compared, byId]);
  const toggleCompare = useCallback((unitId: string) => setCompared((current) => toggleCompared(current, unitId)), []);
  const clearCompare = useCallback(() => setCompared([]), []);

  const copyLink = useCallback(() => void copyText(window.location.href, { successMessage: 'تم نسخ الرابط' }), []);
  const focusedUnit = focused === null ? null : byId.get(`gov:${focused}`);
  const resultLabel = LEVEL_LABELS[shownLevel];
  const searchLabel = shownLevel === 'governorate' ? 'ابحث باسم المحافظة' : 'ابحث باسم المنطقة';
  const sourceName = dataset ? [dataset.publisher_ar, dataset.title_ar].filter(Boolean).join(' — ') : liveSource?.publisher_ar;

  return (
    <MainLayout>
      <PageShell className="pb-2 pt-5 sm:pt-8">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <Title asOf={atlas.as_of} />
          <nav aria-label="أقسام الأطلس" className="flex flex-wrap gap-x-1">
            <Button asChild variant="ghost" size="sm"><Link href={focused ? `/atlas/nights?gov=${focused}` : '/atlas/nights'}>سوريا في الليل</Link></Button>
            <Button asChild variant="ghost" size="sm"><a href="#atlas-data">جدول البيانات</a></Button>
            <Button asChild variant="ghost" size="sm"><a href="#sources">المصادر</a></Button>
            {comparedUnits.length > 0 && (
              <Button asChild variant="ghost" size="sm">
                <a href="#compare">المقارنة ({comparedUnits.length})</a>
              </Button>
            )}
          </nav>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3 border-y border-border py-3">
          <div className="w-full min-w-0 sm:w-auto sm:max-w-md sm:flex-1">
            <MeasurePicker groups={groups} measure={measure} onChange={setMeasure} />
          </div>
          {!live && <LevelSwitch level={level} onChange={setLevel} />}
          <Button variant="link" size="sm" className="ms-auto h-11 px-0 sm:px-2 lg:hidden" asChild>
            <a href="#atlas-results">{selected ? 'عرض التفاصيل' : `قائمة ${resultLabel}`}</a>
          </Button>
        </div>

        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,2.4fr)] lg:gap-5">
          <section aria-labelledby="atlas-map-heading" className="min-w-0 self-start overflow-hidden rounded-xl border border-border bg-card lg:col-start-2 lg:row-start-1">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 sm:px-4">
              <h2 id="atlas-map-heading" tabIndex={-1} ref={mapHeadingRef} className="scroll-mt-24 font-display text-lg font-bold">
                {focusedUnit ? `خريطة محافظة ${focusedUnit.name_ar}` : 'خريطة سوريا'}
              </h2>
              {focusedUnit ? (
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => {
                  unfocus();
                  mapHeadingRef.current?.focus({ preventScroll: true });
                }}>
                  <ArrowRight aria-hidden="true" />
                  كل سوريا
                </Button>
              ) : shownLevel === 'district' ? (
                <span className="text-xs text-muted-foreground">اختر منطقة لتكبير الخريطة</span>
              ) : null}
            </div>

            {/* Limit the drawing’s aspect so the national view retains its outer borders. */}
            <div className="relative mx-auto aspect-[1000/831] max-h-[34rem] w-full overflow-hidden border-y border-border bg-muted lg:aspect-auto lg:h-[clamp(23rem,48svh,34rem)] [container-type:size]">
              <div className="mx-auto h-full w-[min(100%,calc(100cqh*1000/665))]">
                <AtlasMap
                  level={shownLevel}
                  indicator={indicator}
                  values={values}
                  districts={districts.data}
                  focused={focused}
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  names={names}
                  onSelect={select}
                  onHover={preview}
                  onUnfocus={unfocus}
                />
              </div>

              {districts.status === 'loading' && (
                <p role="status" className="absolute start-2 top-2 rounded-md bg-card px-2.5 py-1 text-xs text-muted-foreground">
                  جارٍ تحميل حدود المناطق…
                </p>
              )}
            </div>

            {districts.status === 'error' && (
              <Alert variant="destructive" className="m-3 w-auto flex-wrap items-center text-xs">
                <span className="flex-1">تعذّر تحميل حدود المناطق. تحقّق من الاتصال وأعد المحاولة.</span>
                <Button variant="outline" size="sm" onClick={districts.retry}>إعادة المحاولة</Button>
              </Alert>
            )}
            {live && environment.isError && (
              <p role="status" className="px-3 pt-3 text-sm text-muted-foreground">تعذّر جلب القراءات الحيّة الآن.</p>
            )}
            {live && !environment.isError && environment.data?.sources.some((source) => source.key === liveKey && source.stale) === true && (
              <p role="status" className="px-3 pt-3 text-sm text-muted-foreground">القراءات الحيّة على الخريطة محفوظة من قراءة سابقة.</p>
            )}

            <AtlasLegend indicator={indicator} level={shownLevel} estimate={estimate} />
            <details className="group border-t border-border px-3 sm:px-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
                مصدر المؤشر
                <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground group-open:rotate-180" />
              </summary>
              <div className="space-y-1 pb-3 text-sm leading-relaxed text-muted-foreground">
                <p>
                  {sourceName ?? 'غير متاح'}
                  {dataset?.reference_period && <> ({periodAr(dataset.reference_period)})</>}
                </p>
                {ESTIMATE_NOTES[indicator.source] && <p>{ESTIMATE_NOTES[indicator.source]}</p>}
                {live && <p>قراءة حيّة لمراكز المحافظات، لا تُخزَّن.</p>}
                <div className="flex flex-wrap gap-x-4">
                  <a href={`#${sourceAnchor(indicator.source)}`} className="inline-flex min-h-9 items-center text-primary underline underline-offset-2">كيف حُسب؟</a>
                  {(dataset?.landing_url || liveSource?.landing_url) && (
                    <a href={dataset?.landing_url ?? liveSource?.landing_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center text-primary underline underline-offset-2">موقع المصدر</a>
                  )}
                </div>
              </div>
            </details>
          </section>

          <section id="atlas-results" tabIndex={-1} aria-label="استكشاف الوحدات الإدارية" className="min-w-0 scroll-mt-24 rounded-xl border border-border bg-card lg:col-start-1 lg:row-start-1 lg:min-h-0 lg:overflow-hidden lg:[contain:size]">
            <div hidden={selected !== null} className="lg:h-full">
              <div className="flex h-full flex-col">
                <div className="space-y-2 border-b border-border p-3 sm:p-4">
                  <h2 className="font-display text-xl font-bold">{resultLabel}</h2>
                  <div className="relative">
                    <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      ref={searchRef}
                      type="text"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={`${searchLabel}…`}
                      className="h-11 ps-9 pe-12"
                      aria-label={searchLabel}
                    />
                    {query && (
                      <Button type="button" variant="ghost" size="icon" aria-label="مسح البحث" className="absolute end-0 top-0 size-11" onClick={() => {
                        setQuery('');
                        searchRef.current?.focus();
                      }}>
                        <X aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2">
                    <p role="status" className="text-xs text-muted-foreground">
                      {matchCount} نتيجة
                      {!query.trim() && shownLevel === 'district' && focusedUnit && ` في محافظة ${focusedUnit.name_ar}`}
                    </p>
                    <label className="text-sm text-foreground">
                      <span className="sr-only">ترتيب النتائج</span>
                      <select value={sort} onChange={(event) => setSort(event.target.value === 'official' ? 'official' : 'value')} className="min-h-11 max-w-full rounded-md bg-card px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9">
                        <option value="value">الأعلى أولاً</option>
                        <option value="official">الترتيب الرسمي</option>
                      </select>
                    </label>
                  </div>
                </div>
                <UnitList
                  groups={listGroups}
                  indicator={indicator}
                  level={shownLevel}
                  loading={values === null}
                  selectedId={selectedId}
                  max={max}
                  onSelect={select}
                  onHover={preview}
                />
              </div>
            </div>
            {selected && (
              <UnitDetail
                key={selected.id}
                unit={selected}
                summary={atlas}
                byId={byId}
                indicator={indicator}
                active={selectedValue}
                rank={rank}
                estimate={estimate}
                citations={citations}
                headingRef={detailHeadingRef}
                onClose={closeDetail}
                onCopyLink={copyLink}
                compare={{ added: compared.includes(selected.id), full: compared.length >= COMPARE_LIMIT, onToggle: () => toggleCompare(selected.id) }}
              />
            )}
          </section>
        </div>
      </PageShell>

      {comparedUnits.length > 0 && (
        <PageShell className="pt-10">
          <CompareTray units={comparedUnits} summary={atlas} byId={byId} onRemove={toggleCompare} onClear={clearCompare} />
        </PageShell>
      )}

      <PageShell as="section" className="py-10">
        <h2 id="atlas-data" className="scroll-mt-24 font-display text-xl font-bold text-foreground">جدول البيانات</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">
          كل الأرقام لكل محافظة ومناطقها. أرقام السكان والنزوح تقديرية؛ «—» تعني لا بيانات.
        </p>
        <DataTable summary={atlas} />
      </PageShell>

      <PageShell as="section" className="pb-14">
        <h2 id="sources" className="mb-4 scroll-mt-24 font-display text-xl font-bold text-foreground">المصادر والمنهجية</h2>
        <SourcesSection datasets={atlas.datasets} citations={citations} />
      </PageShell>
    </MainLayout>
  );
}
