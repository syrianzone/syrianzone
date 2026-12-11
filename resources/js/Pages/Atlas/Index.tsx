import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, Search } from 'lucide-react';
import { PageShell } from '@/Components/layout';
import { Alert } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import MainLayout from '@/Layouts/MainLayout';
import { normalizeArabic } from '@/Lib/arabic';
import { copyText } from '@/Lib/copy';
import { ProjectIcon } from '@/Lib/projectIcons';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useIsMobile } from '@/Lib/useIsMobile';
import { useTabList } from '@/Lib/useTabList';
import { useAtlasEnvironment, type AtlasEnvironment } from '@/Domain/atlas/api';
import { ESTIMATE_NOTES, ESTIMATE_SOURCES, LIVE_SOURCES, citationNumbers, periodAr, sourceAnchor } from '@/Domain/atlas/datasets';
import { COMPARE_LIMIT, parseCompared, toggleCompared } from '@/Domain/atlas/compare';
import { DEFAULT_MEASURE, isLive, measureGroups, rankOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import { LEVELS, isLevel, type AtlasLevel, type AtlasSummary, type AtlasUnit } from '@/Domain/atlas/units';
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

/** The floating card's width (22rem) and its 1rem inset: the part of the pane it covers. */
const FLOAT_CARD_PX = 22 * 16 + 16;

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

/**
 * `/atlas`: the governorates and the 70 official districts on a drawn map,
 * coloured by one measure at a time (doc 06). Laid out as `/crossings` is:
 * from `lg` a pinned split, the sidebar (title, measure, level, sources,
 * search, ranked list) on the start side and the map filling the rest; below
 * it the map on top and everything else in the page's flow. Under the app,
 * the full table and the sources, server-rendered and crawlable.
 *
 * Everything on first paint comes from the one `atlas` prop and the drawing
 * that ships with the page; only the districts' outlines and the live weather
 * load later, and each fails inside its own corner.
 */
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
        <h1 className="font-display text-lg font-bold leading-tight text-foreground">أطلس سوريا</h1>
        <p className="text-[11px] leading-snug text-muted-foreground">السكان والنزوح والمناخ والتقسيمات الإدارية، حسب المحافظة والمنطقة</p>
        {asOf && <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">آخر تحديث للبيانات: {formatGregorianSyrianShort(asOf)}</p>}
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

  // The card renders after the list in the DOM: once a unit is picked, move
  // focus to its heading so its figures and actions follow.
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusDetailRef = useRef(false);
  useEffect(() => {
    if (selectedId === null || !focusDetailRef.current) return;
    focusDetailRef.current = false;
    detailHeadingRef.current?.focus({ preventScroll: true });
  }, [selectedId]);

  // A tap fires mouseenter with no mouseleave, which would latch a preview on a
  // phone: only devices that can hover preview. The list and the map share it.
  const preview = useCallback((unitId: string | null) => {
    if (unitId !== null && !window.matchMedia('(hover: hover)').matches) return;
    setHoveredId(unitId);
  }, []);

  // Picking a unit, from the list or the map, focuses its governorate.
  const select = useCallback(
    (unitId: string) => {
      const unit = byId.get(unitId);
      if (!unit) return;
      focusDetailRef.current = true;
      setSelectedId(unitId);
      setHoveredId(null);
      setFocused(unit.governorate_id);
    },
    [byId],
  );

  const closeDetail = useCallback(() => {
    setSelectedId(null);
    setHoveredId(null);
  }, []);
  const unfocus = useCallback(() => setFocused(null), []);

  // Escape closes the card, then leaves the focused governorate.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [role="dialog"]')) return;
      if (selectedId !== null) closeDetail();
      else if (focused !== null) unfocus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, focused, closeDetail, unfocus]);

  const levelTabs = useTabList<AtlasLevel>({ ids: LEVELS, active: level, onChange: setLevel });
  // One object per level: UnitList is memoized, and a fresh panel-prop object
  // on every page state change (a hover, a keystroke) would defeat it.
  const { panelProps } = levelTabs;
  const unitListPanelProps = useMemo(() => (live ? undefined : panelProps(level)), [live, level, panelProps]);

  // The list: the level's units, searched, then ranked or in the official order.
  const listGroups = useMemo<UnitGroup[]>(() => {
    const needle = normalizeArabic(query.trim());
    const matches = (unit: AtlasUnit) =>
      !needle || normalizeArabic(unit.name_ar).includes(needle) || (unit.name_en ?? '').toLowerCase().includes(query.trim().toLowerCase());
    // Focused at the district level, the list keeps to that governorate's districts.
    const units = atlas.units.filter(
      (unit) => unit.level === shownLevel && matches(unit) && (shownLevel === 'governorate' || focused === null || unit.governorate_id === focused),
    );
    const row = (unit: AtlasUnit): UnitRow => ({ unit, value: values?.[unit.id] });

    if (sort === 'value') {
      const rows = units.map((unit) => ({
        ...row(unit),
        parentName: shownLevel === 'district' && focused === null ? byId.get(`gov:${unit.governorate_id}`)?.name_ar : undefined,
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
  // A search, or a focused governorate at the district level, can filter the
  // selected unit out of the list. Below `lg` its card lives in its row, so
  // without this the figures would vanish; render the card under the list.
  const selectedInList = useMemo(
    () => selectedId !== null && listGroups.some((group) => group.rows.some((row) => row.unit.id === selectedId)),
    [listGroups, selectedId],
  );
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

  const narrow = useIsMobile('lg');
  const copyLink = useCallback(() => void copyText(window.location.href, { successMessage: 'تم نسخ الرابط' }), []);
  const detail = (placement: 'float' | 'inline') =>
    selected && (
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
        placement={placement}
        headingRef={detailHeadingRef}
        onClose={closeDetail}
        onCopyLink={copyLink}
        compare={{ added: compared.includes(selected.id), full: compared.length >= COMPARE_LIMIT, onToggle: () => toggleCompare(selected.id) }}
      />
    );

  const focusedUnit = focused === null ? null : byId.get(`gov:${focused}`);

  return (
    <MainLayout>
      {/*
        Two layouts from one DOM order, as /crossings: below lg the map sits on
        top at a fixed height and the sidebar follows in the page's flow (a
        viewport-height box with its own scroller is what phones handle worst);
        from lg the sidebar docks on the start side and the list scrolls alone.
      */}
      <div className="flex flex-col-reverse lg:h-[calc(100vh-var(--sz-navbar-h))] lg:flex-row lg:overflow-hidden">
        <aside className="flex flex-col border-border bg-card lg:min-h-0 lg:w-[26%] lg:min-w-[320px] lg:max-w-[440px] lg:border-e">
          <div className="border-b border-border p-4">
            <Title asOf={atlas.as_of} />
          </div>

          <div className="space-y-3 border-b border-border p-4">
            <MeasurePicker groups={groups} measure={measure} onChange={setMeasure} />
            {!live && <LevelSwitch tabs={levelTabs} level={level} />}
            <p className="text-xs leading-relaxed text-muted-foreground">
              المصدر:{' '}
              {dataset ? (
                <a href={dataset.landing_url ?? `#${sourceAnchor(dataset.source)}`} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
                  {[dataset.publisher_ar, dataset.title_ar].filter(Boolean).join(' — ')}
                </a>
              ) : liveSource ? (
                <a href={liveSource.landing_url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
                  {liveSource.publisher_ar}
                </a>
              ) : (
                'غير متاح'
              )}
              {dataset?.reference_period && <> ({periodAr(dataset.reference_period)})</>}
              {'. '}
              <a href={`#${sourceAnchor(indicator.source)}`} className="text-primary underline underline-offset-2 hover:no-underline">
                كيف حُسب؟
              </a>
            </p>
            {ESTIMATE_NOTES[indicator.source] && <p className="text-xs text-muted-foreground">{ESTIMATE_NOTES[indicator.source]}</p>}
            {live && <p className="text-xs text-muted-foreground">قراءة حيّة لمراكز المحافظات، لا تُخزَّن.</p>}
          </div>

          <div className="space-y-2 border-b border-border p-4">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={shownLevel === 'governorate' ? 'ابحث باسم المحافظة…' : 'ابحث باسم المنطقة…'}
                className="ps-9"
                aria-label={shownLevel === 'governorate' ? 'ابحث باسم المحافظة' : 'ابحث باسم المنطقة'}
              />
            </div>
            <p role="status" className="sr-only">
              {query.trim() ? `${matchCount} نتيجة مطابقة` : ''}
            </p>
            <FilterChip active={sort === 'value'} onClick={() => setSort(sort === 'value' ? 'official' : 'value')} className="min-h-8 text-xs">
              الأعلى أولاً
            </FilterChip>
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
            detail={narrow ? detail('inline') : null}
            panelProps={unitListPanelProps}
          />
          {narrow && selected && !selectedInList && detail('inline')}
        </aside>

        <div className="relative aspect-[1000/831] w-full shrink-0 overflow-hidden bg-background max-lg:max-h-[55vh] lg:aspect-auto lg:h-auto lg:min-h-0 lg:flex-1">
          <AtlasMap
            level={shownLevel}
            indicator={indicator}
            values={values}
            districts={districts.data}
            focused={focused}
            selectedId={selectedId}
            hoveredId={hoveredId}
            names={names}
            coveredRight={!narrow && selected ? FLOAT_CARD_PX : 0}
            onSelect={select}
            onHover={preview}
            onUnfocus={unfocus}
          />

          <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-end gap-2">
            {focusedUnit && (
              <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border bg-card/95 p-1 pe-3 text-sm shadow-sm backdrop-blur">
                <Button variant="ghost" size="sm" onClick={unfocus}>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  سوريا
                </Button>
                <span className="font-bold text-foreground">{focusedUnit.name_ar}</span>
                <Link href={`/governorates/${focusedUnit.governorate_id}`} className="ms-2 text-xs text-primary underline underline-offset-2 hover:no-underline">
                  صفحة المحافظة
                </Link>
              </div>
            )}
            {districts.status === 'loading' && (
              <p role="status" className="rounded-md bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm">
                جارٍ تحميل حدود المناطق…
              </p>
            )}
            {districts.status === 'error' && (
              <Alert variant="destructive" className="pointer-events-auto max-w-sm items-center py-2.5 text-xs">
                <span className="flex-1">تعذّر تحميل حدود المناطق. تحقّق من الاتصال وأعد المحاولة.</span>
                <Button variant="outline" size="sm" onClick={districts.retry}>
                  إعادة المحاولة
                </Button>
              </Alert>
            )}
            {live && environment.isError && (
              <p role="status" className="rounded-md bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm">
                تعذّر جلب القراءات الحيّة الآن.
              </p>
            )}
            {live && !environment.isError && environment.data?.sources.some((source) => source.key === liveKey && source.stale) === true && (
              <p role="status" className="rounded-md bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm">
                القراءات الحيّة على الخريطة محفوظة من قراءة سابقة.
              </p>
            )}
            {comparedUnits.length > 0 && (
              <a
                href="#compare"
                className="pointer-events-auto rounded-md border border-border bg-card/95 px-2.5 py-1 text-xs font-semibold text-primary shadow-sm backdrop-blur hover:underline"
              >
                المقارنة (<span dir="ltr" className="tabular-nums">{comparedUnits.length}</span>) ↓
              </a>
            )}
            {shownLevel === 'district' && focused === null && (
              <p className="rounded-md bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm md:hidden">
                اختر محافظة لرؤية مناطقها عن قرب.
              </p>
            )}
          </div>

          <AtlasLegend
            indicator={indicator}
            level={shownLevel}
            estimate={estimate}
            className="pointer-events-none absolute bottom-3 end-3 max-sm:max-w-[11rem] max-sm:p-2"
          />

          {!narrow && selected && (
            <div className="pointer-events-none absolute inset-y-4 start-4 z-10 flex items-start">{detail('float')}</div>
          )}
        </div>
      </div>

      {comparedUnits.length > 0 && (
        <PageShell className="pt-10">
          <CompareTray units={comparedUnits} summary={atlas} byId={byId} onRemove={toggleCompare} onClear={clearCompare} />
        </PageShell>
      )}

      <PageShell as="section" className="py-10">
        <h2 className="font-display text-xl font-bold text-foreground">جدول البيانات</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">
          كل الأرقام لكل محافظة ومناطقها. أرقام السكان والنزوح تقديرية؛ «—» تعني لا بيانات.
        </p>
        <DataTable summary={atlas} />
      </PageShell>

      <PageShell as="section" className="pb-14">
        <h2 id="sources" className="mb-4 font-display text-xl font-bold text-foreground">المصادر والمنهجية</h2>
        <SourcesSection datasets={atlas.datasets} citations={citations} />
      </PageShell>
    </MainLayout>
  );
}
