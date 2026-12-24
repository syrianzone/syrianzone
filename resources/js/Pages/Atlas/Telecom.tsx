import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight } from 'lucide-react';
import { PageShell } from '@/Components/layout';
import { Alert } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Switch } from '@/Components/ui/switch';
import MainLayout from '@/Layouts/MainLayout';
import { normalizeArabic } from '@/Lib/arabic';
import { copyText } from '@/Lib/copy';
import { formatNumber } from '@/Lib/number';
import { ProjectIcon } from '@/Lib/projectIcons';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { figureText, unitOf } from '@/Domain/atlas/indicators';
import {
  DEFAULT_TELECOM_MEASURE,
  MEASURES,
  NATIONAL,
  UNITS,
  VALUES,
  VIEWS,
  compareUnits,
  isLatency,
  isTelecomMeasure,
  isView,
  networkOf,
  type Network,
  type TelecomMeasure,
  type View,
} from '@/Domain/atlas/telecom/measures';
import { CHECKED_ON } from '@/Domain/atlas/telecom/sources';
import { AtlasMap, type OverlayScale } from './_components/AtlasMap';
import { Segmented } from './_components/Segmented';
import { UnitList, type UnitGroup } from './_components/UnitList';
import { Cables, NAME_PLACES } from './_components/telecom/Cables';
import { Cite } from './_components/telecom/Cite';
import { Dots } from './_components/telecom/Dots';
import { CableList, NationalFigures, OperatorList, TelecomSources, Timeline } from './_components/telecom/Sections';
import { TelecomLegend } from './_components/telecom/TelecomLegend';
import { TelecomTable } from './_components/telecom/TelecomTable';
import { TelecomUnitCard } from './_components/telecom/TelecomUnitCard';
import { useDots } from './_components/telecom/useDots';
import { focusFromParam, focusParam } from './_lib/focusParam';
import { useDistricts } from './_lib/geometry';
import { useUnitSelection } from './_lib/useUnitSelection';

type Metric = 'download' | 'latency';

const NETWORK_OPTIONS: readonly { id: Network; label: string }[] = [
  { id: 'mobile', label: 'الخلوي' },
  { id: 'fixed', label: 'الثابت' },
];
const METRIC_OPTIONS: readonly { id: Metric; label: string }[] = [
  { id: 'download', label: 'التنزيل' },
  { id: 'latency', label: 'الاستجابة' },
];

const BY_ID = new Map(UNITS.map((unit) => [unit.id, unit]));
const NAMES = new Map(UNITS.map((unit) => [unit.id, unit.name_ar]));

/**
 * `/atlas/telecom`: connection speeds where people measured them, and the
 * cables behind them, on the atlas's drawing. Everything is a committed file
 * (docs/modules/atlas-telecom.md), so the page needs no database and no API.
 */
export default function AtlasTelecomPage() {
  const [measure, setMeasure] = useState<TelecomMeasure>(DEFAULT_TELECOM_MEASURE);
  const [view, setView] = useState<View>('dots');
  const [cables, setCables] = useState(true);
  const [query, setQuery] = useState('');
  const { selectedId, setSelectedId, hoveredId, focused, setFocused, mapHeadingRef, detailHeadingRef, searchRef, preview, select, closeDetail, unfocus } =
    useUnitSelection(BY_ID);

  const network = networkOf(measure);
  const metric: Metric = isLatency(measure) ? 'latency' : 'download';
  const indicator = MEASURES[measure];
  const level = view === 'district' ? 'district' : 'governorate';
  const selected = selectedId === null ? null : (BY_ID.get(selectedId) ?? null);
  const districts = useDistricts(level === 'district' || focused !== null || selected?.level === 'district');
  const { dots, failed: dotsFailed, retry: retryDots } = useDots(view === 'dots');

  // ?m=fixed_download&v=district&u=dist:…&f=aleppo&cables=0, read once after
  // mount, then kept in step without a history entry (as /atlas does).
  const [urlRead, setUrlRead] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('m');
    if (isTelecomMeasure(m)) setMeasure(m);
    const v = params.get('v');
    if (isView(v)) setView(v);
    if (params.get('cables') === '0') setCables(false);
    const unit = BY_ID.get(params.get('u') ?? '');
    if (unit) {
      setSelectedId(unit.id);
      if (!isView(v) && unit.level === 'district') setView('district');
    }
    setFocused(focusFromParam(params.get('f'), unit));
    setUrlRead(true);
    // Read once, on mount.
  }, []);

  useEffect(() => {
    if (!urlRead) return;
    const url = new URL(window.location.href);
    const set = (key: string, value: string | null) => (value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value));
    set('m', measure === DEFAULT_TELECOM_MEASURE ? null : measure);
    // A link to a district opens the districts, so dots around one are said.
    set('v', view === 'dots' && selected?.level !== 'district' ? null : view);
    set('u', selectedId);
    set('f', focusParam(focused, selectedId));
    set('cables', cables ? null : '0');
    const next = url.toString();
    if (next !== window.location.href) window.history.replaceState(window.history.state, '', next);
  }, [urlRead, measure, view, selectedId, selected?.level, focused, cables]);

  const groups = useMemo<UnitGroup[]>(() => {
    const needle = level === 'district' ? normalizeArabic(query.trim()) : '';
    const rows = UNITS.filter(
      (unit) =>
        unit.level === level
        && (needle ? normalizeArabic(unit.name_ar).includes(needle) : level === 'governorate' || focused === null || unit.governorate_id === focused),
    )
      .sort((a, b) => compareUnits(measure, a.id, b.id))
      .map((unit) => ({
        unit,
        value: VALUES[measure][unit.id],
        parentName: level === 'district' ? NAMES.get(`gov:${unit.governorate_id}`) : undefined,
      }));
    return [{ id: 'all', rows }];
  }, [level, query, focused, measure]);
  const max = useMemo(() => Math.max(...UNITS.filter((unit) => unit.level === level).map((unit) => VALUES[measure][unit.id] ?? 0)), [level, measure]);

  const overlay = useCallback(
    ({ labelSize, zoom }: OverlayScale) => (
      <>
        {view === 'dots' && dots && <Dots dots={dots} measure={measure} zoom={zoom} focused={focused} />}
        {cables && <Cables labelSize={labelSize} zoom={zoom} highlight={focused} />}
      </>
    ),
    [view, dots, measure, cables, focused],
  );

  const copyLink = useCallback(() => void copyText(window.location.href, { successMessage: 'تم نسخ الرابط' }), []);
  const focusedName = focused === null ? null : NAMES.get(`gov:${focused}`);
  const national = NATIONAL[network];

  return (
    <MainLayout>
      <PageShell className="pb-2 pt-5 sm:pt-8">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="flex items-start gap-2.5">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ProjectIcon name="telecom_map" className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold leading-tight text-foreground sm:text-3xl">خريطة الاتصالات في سوريا</h1>
              <p className="text-sm leading-snug text-muted-foreground">سرعة الإنترنت كما قاسها الناس، والكابلات التي تحمله، ومن يشغّل الشبكات</p>
              <p className="mt-1 text-xs leading-snug text-muted-foreground">آخر مراجعة للمصادر: {formatGregorianSyrianShort(CHECKED_ON)}</p>
            </div>
          </div>
          <nav aria-label="أقسام الصفحة" className="flex flex-wrap gap-x-1">
            <Button asChild variant="ghost" size="sm"><Link href="/atlas">أطلس سوريا</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/atlas/my-town">بلدتي اليوم</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href={focused ? `/atlas/vegetation?f=${focused}` : '/atlas/vegetation'}>الغطاء النباتي</Link></Button>
            <Button asChild variant="ghost" size="sm"><a href="#cables">الكابلات</a></Button>
            <Button asChild variant="ghost" size="sm"><a href="#operators">المشغّلون</a></Button>
            <Button asChild variant="ghost" size="sm"><a href="#sources">المصادر</a></Button>
          </nav>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-3 border-y sm:gap-x-5 border-border py-3">
          <Segmented label="الشبكة" options={NETWORK_OPTIONS} value={network} onChange={(next) => setMeasure(`${next}_${metric}`)} />
          <Segmented label="القياس" options={METRIC_OPTIONS} value={metric} onChange={(next) => setMeasure(`${network}_${next}`)} />
          <Segmented label="العرض" options={VIEWS} value={view} onChange={setView} />
          <div className="mb-1 flex h-11 items-center gap-2 sm:h-9">
            <Switch id="telecom-cables" checked={cables} onCheckedChange={setCables} />
            <Label htmlFor="telecom-cables">الكابلات</Label>
          </div>
        </div>

        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(19rem,1fr)_minmax(0,2.4fr)] lg:gap-5">
          <section aria-labelledby="telecom-map-heading" className="min-w-0 self-start overflow-hidden rounded-xl border border-border bg-card lg:col-start-2 lg:row-start-1">
            <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 sm:px-4">
              <h2 id="telecom-map-heading" tabIndex={-1} ref={mapHeadingRef} className="scroll-mt-24 font-display text-lg font-bold">
                {focusedName ? `محافظة ${focusedName}` : 'كل سوريا'}
              </h2>
              {focusedName ? (
                <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={() => {
                  unfocus();
                  mapHeadingRef.current?.focus({ preventScroll: true });
                }}>
                  <ArrowRight aria-hidden="true" />
                  كل سوريا
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  الوسيط <span dir="ltr" className="font-semibold tabular-nums text-foreground">{figureText(national[metric], indicator)}</span> {unitOf(indicator)}، من{' '}
                  <span dir="ltr" className="tabular-nums">{formatNumber(national.tests, 0)}</span> اختبار في نهاية 2025
                  <Cite datasets={['ookla']} />
                </p>
              )}
            </div>

            <div className="relative mx-auto aspect-[1000/665] w-full overflow-hidden border-y border-border bg-muted">
              <div className="h-full">
                <AtlasMap
                  level={level}
                  indicator={indicator}
                  values={view === 'dots' ? null : VALUES[measure]}
                  districts={districts.data}
                  focused={focused}
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  names={NAMES}
                  onSelect={select}
                  onHover={preview}
                  onUnfocus={unfocus}
                  overlay={overlay}
                  seaLabel={!cables}
                  labelPlaces={cables ? NAME_PLACES : undefined}
                />
              </div>
              {districts.status === 'loading' && level === 'district' && (
                <p role="status" className="absolute start-2 top-2 rounded-md bg-card px-2.5 py-1 text-xs text-muted-foreground">جارٍ تحميل حدود المناطق…</p>
              )}
            </div>

            {(districts.status === 'error' || (view === 'dots' && dotsFailed)) && (
              <Alert variant="destructive" className="m-3 w-auto flex-wrap items-center text-xs">
                <span className="flex-1">تعذّر تحميل جزء من الخريطة. تحقّق من الاتصال وأعد المحاولة.</span>
                <Button variant="outline" size="sm" onClick={() => {
                  if (districts.status === 'error') districts.retry();
                  if (dotsFailed) retryDots();
                }}>إعادة المحاولة</Button>
              </Alert>
            )}
            <TelecomLegend measure={measure} view={view} cables={cables} />
          </section>

          <section aria-label="المحافظات والمناطق" className="min-w-0 scroll-mt-24 rounded-xl border border-border bg-card lg:col-start-1 lg:row-start-1 lg:min-h-0 lg:overflow-hidden lg:[contain:size]">
            <div hidden={selected !== null} className="lg:h-full">
              <div className="flex h-full flex-col">
                <div className="space-y-2 border-b border-border p-3 sm:p-4">
                  <h2 className="font-display text-xl font-bold">{level === 'district' ? 'المناطق' : 'المحافظات'}</h2>
                  <p className="text-xs text-muted-foreground">
                    {indicator.label_ar} ({unitOf(indicator)})، {metric === 'latency' ? 'الأقصر أولاً' : 'الأسرع أولاً'}
                  </p>
                  {level === 'district' && (
                    <Input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث باسم المنطقة…" aria-label="ابحث باسم المنطقة" className="h-11" />
                  )}
                </div>
                <UnitList groups={groups} indicator={indicator} level={level} loading={false} selectedId={selectedId} max={max} onSelect={select} onHover={preview} />
              </div>
            </div>
            {selected && (
              <TelecomUnitCard
                key={selected.id}
                unit={selected}
                governorateName={NAMES.get(`gov:${selected.governorate_id}`) ?? ''}
                measure={measure}
                headingRef={detailHeadingRef}
                onClose={closeDetail}
                onCopyLink={copyLink}
              />
            )}
          </section>
        </div>
      </PageShell>

      <PageShell as="section" className="pt-10">
        <h2 className="mb-4 font-display text-xl font-bold text-foreground">البلد في ستة أرقام</h2>
        <NationalFigures />
        <p className="mt-3 max-w-[75ch] text-xs leading-relaxed text-muted-foreground">
          السرعات هنا وسيط الاختبارات المنفردة في 2026، وأرقام الخريطة وسيط متوسطات المربعات في نهاية 2025، فلا تُقارن مباشرة.
        </p>
      </PageShell>

      <PageShell as="section" className="pt-12">
        <h2 id="cables" className="scroll-mt-24 font-display text-xl font-bold text-foreground">الكابلات</h2>
        <p className="mb-5 mt-1 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
          ما تذكره المصادر المنشورة عن وصلات سوريا بالخارج وبين محافظاتها. لا نتابع أعطالها ولا وضعها اليومي.
        </p>
        <CableList />
      </PageShell>

      <PageShell className="grid gap-x-10 gap-y-12 pt-12 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="operators">
          <h2 id="operators" className="mb-4 scroll-mt-24 font-display text-xl font-bold text-foreground">من يشغّل الشبكات</h2>
          <OperatorList />
        </section>
        <section aria-labelledby="timeline">
          <h2 id="timeline" className="mb-4 scroll-mt-24 font-display text-xl font-bold text-foreground">ما تغيّر في 2026</h2>
          <Timeline />
        </section>
      </PageShell>

      <PageShell as="section" className="pt-12">
        <h2 id="data" className="scroll-mt-24 font-display text-xl font-bold text-foreground">جدول البيانات</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">كل أرقام الخريطة، من الربع الأخير لعام 2025. «—» تعني أقل من 30 اختباراً.</p>
        <TelecomTable />
      </PageShell>

      <PageShell as="section" className="pb-14 pt-12">
        <h2 id="sources" className="mb-4 scroll-mt-24 font-display text-xl font-bold text-foreground">المصادر والمنهجية</h2>
        <TelecomSources />
      </PageShell>
    </MainLayout>
  );
}
