import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
  AlertTriangle,
  Calendar,
  PhoneCall,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import ErrorBoundary from '@/Components/ErrorBoundary';
import { PageBody, PageHeader } from '@/Components/layout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { DirectorySmartSearch } from '@/Components/directory/DirectorySearch';
import DirectoryLoadMore from '@/Components/directory/DirectoryLoadMore';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/Components/ui/popover';
import type {
  AlertCounts,
  AlertFilterParams,
  AlertGovernorateOption,
  AlertSyncStatus,
  EmergencyAlertSummary,
} from '@/Domain/alerts/types';
import {
  CATEGORY_OPTIONS,
  LIFECYCLE_META,
  SEVERITY_OPTIONS,
} from '@/Domain/alerts/vocabulary';
import { useAlertDirectory } from '@/Domain/alerts/useAlertDirectory';
import { ALERT_REFRESH_MS } from '@/Domain/alerts/useAlertRefresh';
import type { SmartFilterFacet, SmartFilterValue } from '@/Lib/smartFilterSearch';
import { syrianTodayIso } from '@/Lib/syrian-date';
import { useTabList } from '@/Lib/useTabList';
import { AlertCard } from './_components/AlertCard';
import { SyncStatusNotice } from './_components/SyncStatusNotice';

const AlertsMap = lazy(() =>
  import('./_components/AlertsMap').then((mod) => ({ default: mod.AlertsMap })),
);

interface AlertsIndexProps {
  alerts: EmergencyAlertSummary[];
  total: number;
  perPage: number;
  counts: AlertCounts;
  sync: AlertSyncStatus;
  governorates: AlertGovernorateOption[];
  initialFilters: {
    scope: ScopeTab;
    severity?: string | null;
    category?: string | null;
    governorate?: string | null;
    status?: string | null;
    from?: string | null;
    to?: string | null;
    q?: string | null;
    severities?: string[];
    categories?: string[];
    governorates?: string[];
    statuses?: string[];
    include_superseded?: boolean;
  };
}

type ScopeTab = 'active' | 'archive' | 'all';

const SCOPES: readonly ScopeTab[] = ['active', 'archive', 'all'];
const SCOPE_LABELS = { active: 'النشطة والقادمة', archive: 'الأرشيف', all: 'الكل' };
const CURRENT_STATUSES = ['active', 'upcoming'];
const ARCHIVE_STATUSES = ['expired', 'cancelled', 'superseded'];

function statusesForScope(scope: ScopeTab): readonly string[] {
  if (scope === 'active') return CURRENT_STATUSES;
  if (scope === 'archive') return ARCHIVE_STATUSES;
  return [...CURRENT_STATUSES, ...ARCHIVE_STATUSES];
}

const PERIOD_OPTIONS = [
  { value: 'today', label: 'اليوم' },
  { value: '7d', label: 'آخر 7 أيام' },
  { value: '30d', label: 'آخر 30 يوماً' },
] as const;

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function buildInitialSmartValue(
  initialFilters: AlertsIndexProps['initialFilters'],
): SmartFilterValue {
  const filters: Record<string, string[]> = {};
  if (initialFilters?.governorates) filters.governorate = initialFilters.governorates;
  else if (initialFilters?.governorate) filters.governorate = [initialFilters.governorate];
  if (initialFilters?.categories) filters.category = initialFilters.categories;
  else if (initialFilters?.category) filters.category = [initialFilters.category];
  if (initialFilters?.severities) filters.severity = initialFilters.severities;
  else if (initialFilters?.severity) filters.severity = [initialFilters.severity];
  if (initialFilters?.statuses) filters.status = initialFilters.statuses;
  else if (initialFilters?.status) filters.status = [initialFilters.status];

  return {
    search: initialFilters?.q ?? '',
    filters,
    sort: 'default',
  };
}

export default function AlertsIndex({
  alerts: initialAlerts,
  counts: initialCounts,
  sync: initialSync,
  total: initialTotal,
  perPage,
  governorates,
  initialFilters,
}: AlertsIndexProps) {
  const [scope, setScope] = useState<ScopeTab>(initialFilters.scope);
  const [smartValue, setSmartValue] = useState<SmartFilterValue>(() =>
    buildInitialSmartValue(initialFilters),
  );
  const [fromDate, setFromDate] = useState(initialFilters?.from ?? '');
  const [toDate, setToDate] = useState(initialFilters?.to ?? '');
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [requestedSlug, setSelectedSlug] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  const mapSectionRef = useRef<HTMLDivElement>(null);

  const governorateNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const gov of governorates) map.set(gov.id, gov.name_ar);
    return map;
  }, [governorates]);

  const period = smartValue.filters.period?.[0];
  const [today, setToday] = useState(() => syrianTodayIso());
  useEffect(() => {
    if (!period) return;
    const refreshDate = () => setToday(syrianTodayIso());
    refreshDate();
    const timer = window.setInterval(refreshDate, ALERT_REFRESH_MS);
    document.addEventListener('visibilitychange', refreshDate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshDate);
    };
  }, [period]);
  const search = smartValue.search.trim();
  const query = useMemo<AlertFilterParams>(() => {
    const periodStart = period === 'today' ? today
      : period === '7d' ? shiftIsoDate(today, -6)
      : period === '30d' ? shiftIsoDate(today, -29)
      : '';
    return {
      scope,
      severities: smartValue.filters.severity,
      categories: smartValue.filters.category,
      governorates: smartValue.filters.governorate,
      statuses: smartValue.filters.status,
      include_superseded: initialFilters.include_superseded,
      from: [fromDate, periodStart].sort().at(-1) || undefined,
      to: toDate || undefined,
      q: search || undefined,
      per_page: perPage,
    };
  }, [scope, smartValue.filters, search, period, today, fromDate, toDate, initialFilters.include_superseded, perPage]);
  const { alerts, meta, loading, failed, remaining, showMore, retry } = useAlertDirectory(query, {
    alerts: initialAlerts,
    meta: { total: initialTotal, page: 1, per_page: perPage, counts: initialCounts, sync: initialSync },
  });
  const { counts, sync, total } = meta;
  const scopeCounts = { active: counts.active + counts.upcoming, archive: counts.archive, all: counts.total };
  const feedIsCurrent = sync.status === 'healthy';
  const selectedSlug = alerts.some((alert) => alert.slug === requestedSlug) ? requestedSlug : null;
  if (requestedSlug !== selectedSlug) setSelectedSlug(selectedSlug);

  const handleScopeChange = (nextScope: ScopeTab) => {
    setScope(nextScope);
    setSelectedSlug(null);

    const allowed = statusesForScope(nextScope);

    setSmartValue((prev) => {
      const currentStatuses = prev.filters.status;
      if (!currentStatuses || currentStatuses.length === 0) return prev;
      const pruned = currentStatuses.filter((s) => allowed.includes(s));
      if (pruned.length === currentStatuses.length) return prev;
      const nextFilters = { ...prev.filters };
      if (pruned.length > 0) nextFilters.status = pruned;
      else delete nextFilters.status;
      return { ...prev, filters: nextFilters };
    });
  };
  const tabs = useTabList({ ids: SCOPES, active: scope, onChange: handleScopeChange });

  const facets = useMemo<SmartFilterFacet[]>(() => {
    const categoryOptions = CATEGORY_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }));
    const severityOptions = SEVERITY_OPTIONS.map((sev) => ({ value: sev.key, label: sev.label }));
    const statusOptions = statusesForScope(scope).map((key) => ({
      value: key,
      label: LIFECYCLE_META[key as keyof typeof LIFECYCLE_META].label,
    }));

    const list: SmartFilterFacet[] = [
      {
        key: 'governorate',
        label: 'المحافظة',
        aliases: ['منطقة', 'مدينة', 'المكان'],
        selectionMode: 'multiple',
        options: [
          {
            value: 'nationwide',
            label: 'عموم المناطق السورية',
          },
          ...governorates.map((gov) => ({
            value: gov.id,
            label: gov.name_ar,
          })),
        ],
      },
    ];

    list.push({
      key: 'category',
      label: 'نوع الخطر',
      aliases: ['خطر', 'تصنيف', 'النوع'],
      selectionMode: 'multiple',
      options: categoryOptions,
    });

    list.push({
      key: 'severity',
      label: 'الخطورة',
      aliases: ['مستوى', 'المستوى'],
      selectionMode: 'multiple',
      options: severityOptions,
    });

    list.push({
      key: 'status',
      label: 'الحالة',
      aliases: ['الوضع'],
      selectionMode: 'multiple',
      options: statusOptions,
    });

    list.push({
      key: 'period',
      label: 'الفترة',
      aliases: ['التاريخ', 'الوقت'],
      selectionMode: 'single',
      options: PERIOD_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
      })),
    });

    return list;
  }, [scope, governorates]);

  const hasFilters =
    smartValue.search.trim() !== '' ||
    Object.values(smartValue.filters).some((vals) => vals.length > 0) ||
    fromDate !== '' ||
    toDate !== '';

  const resetFilters = () => {
    setSmartValue({ search: '', filters: {}, sort: 'default' });
    setFromDate('');
    setToDate('');
  };

  const handleFocusOnMap = (slug: string) => {
    setSelectedSlug(slug);
    setFitTrigger((n) => n + 1);
    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const hasCustomDateRange = fromDate !== '' || toDate !== '';

  return (
    <MainLayout>
      <PageHeader
        dir="rtl"
        title="مركز الإنذار المبكر"
        subtitle="التحذيرات الرسمية وتعليمات السلامة الصادرة عن وزارة الطوارئ وإدارة الكوارث"
        divider
        meta={
          <>
            <StatusBadge tone={counts.active > 0 ? 'late' : feedIsCurrent ? 'done' : 'warning'}>
              {counts.active > 0
                ? `${counts.active} سارٍ ${feedIsCurrent ? 'الآن' : 'وفق آخر تحديث'}`
                : feedIsCurrent ? 'لا تحذيرات سارية حالياً' : 'حالة التحذيرات غير مؤكدة'}
            </StatusBadge>
            {counts.upcoming > 0 && (
              <StatusBadge tone="warning">{counts.upcoming} قادم</StatusBadge>
            )}
            <Badge variant="outline" className="font-normal">
              الأرشيف: {counts.archive}
            </Badge>
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild className="gap-1.5">
            <Link href="/phonebook">
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              <span>أرقام الطوارئ (110 · 112 · 113)</span>
            </Link>
          </Button>
        }
      />

      <PageBody className="space-y-6 pt-5">
        <div dir="rtl" className="space-y-6">
          {/* Feed sync health & outage transparency */}
          <SyncStatusNotice sync={sync} />

          {/* Interactive Hazard Map */}
          <section ref={mapSectionRef} aria-labelledby="alerts-map-heading" className="space-y-3">
            <SectionHeading id="alerts-map-heading" className="mb-0">
              خريطة النطاقات الجغرافية للمخاطر
            </SectionHeading>

            <ErrorBoundary
              fallback={
                <div className="flex h-[240px] items-center justify-center rounded-xl border border-border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
                  تعذّر عرض الخريطة التفاعلية مؤقتاً، لكن جميع التحذيرات والمناطق متاحة في القائمة أدناه.
                </div>
              }
            >
              <Suspense
                fallback={
                  <div className="flex h-[340px] sm:h-[420px] items-center justify-center rounded-xl border border-border bg-muted/20 text-sm text-muted-foreground">
                    جارٍ تحميل خريطة المخاطر…
                  </div>
                }
              >
                <AlertsMap
                  alerts={alerts}
                  selectedSlug={selectedSlug}
                  onSelectAlert={setSelectedSlug}
                  fitTrigger={fitTrigger}
                  currentOnly={scope === 'active'}
                />
              </Suspense>
            </ErrorBoundary>
          </section>

          {/* Tabs + Built-in SmartFilterSearch */}
          <section aria-labelledby="alerts-list-heading" className="space-y-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SectionHeading id="alerts-list-heading" className="mb-0">
                التحذيرات والأرشيف
              </SectionHeading>

              <div
                {...tabs.tabListProps}
                aria-label="نطاق التحذيرات"
                className="flex w-full items-center gap-1 rounded-lg border border-border/60 bg-muted/50 p-1 sm:w-auto"
              >
                {SCOPES.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    {...tabs.tabProps(tab)}
                    className="group inline-flex min-h-9 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-xs aria-selected:ring-1 aria-selected:ring-border/60 focus-visible:outline-2 focus-visible:outline-ring sm:flex-none sm:px-3.5 sm:text-sm"
                  >
                    <span>{SCOPE_LABELS[tab]}</span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground group-aria-selected:text-primary">
                      {scopeCounts[tab]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {SCOPES.filter((tab) => tab !== scope).map((tab) => (
              <div key={tab} {...tabs.panelProps(tab)} hidden />
            ))}
            <div {...tabs.panelProps(scope)} className="space-y-3.5">
            {/* Unified Smart Search + Filter Chips */}
            <DirectorySmartSearch
              facets={facets}
              value={smartValue}
              onChange={setSmartValue}
              ariaLabel="البحث والتصفية في التحذيرات"
              placeholder="ابحث بالمحافظة أو نوع الخطر أو الخطورة أو الكلمة…"
            />

            {/* Compact status bar: count + optional custom date-range popover + reset */}
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
              <DirectoryResultCount>
                {loading && alerts.length === 0
                  ? 'جارٍ تحميل التحذيرات…'
                  : failed
                    ? 'تعذّر تحديث التحذيرات حالياً'
                    : `${total} تحذير`}
              </DirectoryResultCount>

              <div className="flex flex-wrap items-center gap-1.5">
                {failed && (
                  <Button type="button" variant="outline" size="sm" onClick={retry}>إعادة المحاولة</Button>
                )}
                <Popover open={datePopoverOpen} onOpenChange={setDatePopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 border-dashed bg-card px-2.5 text-xs font-medium shadow-none"
                    >
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                      <span>
                        {hasCustomDateRange
                          ? `${fromDate || '…'} ← ${toDate || '…'}`
                          : 'نطاق تاريخ محدد'}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-64 p-3" dir="rtl">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-foreground">تصفية بالتاريخ</span>
                        {hasCustomDateRange && (
                          <button
                            type="button"
                            onClick={() => {
                              setFromDate('');
                              setToDate('');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                            <span>مسح</span>
                          </button>
                        )}
                      </div>
                      <label className="grid gap-1 text-xs text-muted-foreground">
                        <span>من تاريخ</span>
                        <input
                          type="date"
                          value={fromDate}
                          onChange={(e) => setFromDate(e.target.value)}
                          dir="ltr"
                          className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      </label>
                      <label className="grid gap-1 text-xs text-muted-foreground">
                        <span>إلى تاريخ</span>
                        <input
                          type="date"
                          value={toDate}
                          onChange={(e) => setToDate(e.target.value)}
                          dir="ltr"
                          className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      </label>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Results list or thoughtful empty states */}
            {alerts.length > 0 ? (
              <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {alerts.map((alert) => (
                    <AlertCard
                      key={alert.slug}
                      alert={alert}
                      governorateNames={governorateNames}
                      isSelected={selectedSlug === alert.slug}
                      onFocusOnMap={handleFocusOnMap}
                    />
                  ))}
                </div>
                {remaining > 0 && !loading && (
                  <DirectoryLoadMore
                    onClick={showMore}
                    label={`عرض المزيد (${remaining} متبقٍ)`}
                  />
                )}
              </>
            ) : loading || failed ? null : (
              <div className="rounded-xl border border-border/70 bg-muted/20 px-6 py-10 text-center">
                {scope === 'active' && !hasFilters ? (
                  !feedIsCurrent ? (
                    <div className="mx-auto max-w-md space-y-2.5">
                      <AlertTriangle className="mx-auto h-8 w-8 text-warning" aria-hidden="true" />
                      <h3 className="font-display text-base font-bold text-foreground">
                        لا يمكن تأكيد خلوّ الأجواء من المخاطر حالياً
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        لا توجد تحذيرات نشطة في آخر نسخة محفوظة لدينا، لكن الاتصال بالمصدر الرسمي متوقف أو متأخر حالياً. يرجى مراجعة القنوات الرسمية لوزارة الطوارئ وإدارة الكوارث مباشرةً.
                      </p>
                    </div>
                  ) : (
                    <div className="mx-auto max-w-md space-y-2.5">
                      <ShieldCheck className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
                      <h3 className="font-display text-base font-bold text-foreground">
                        لا توجد تحذيرات رسمية نشطة حالياً
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        تتم المزامنة دورياً مع منظومة الإنذار المبكر الرسمية. يمكنك تصفح أرشيف التحذيرات السابقة للاطلاع على السجل التاريخي.
                      </p>
                      {counts.archive > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleScopeChange('archive')}
                          className="mt-2"
                        >
                          تصفّح الأرشيف ({counts.archive})
                        </Button>
                      )}
                    </div>
                  )
                ) : (
                  <div className="mx-auto max-w-md space-y-2.5">
                    <Search className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
                    <h3 className="font-display text-base font-bold text-foreground">
                      {hasFilters
                        ? 'لا توجد تحذيرات مطابقة لمعايير التصفية'
                        : scope === 'archive' ? 'لا توجد تحذيرات مؤرشفة' : 'لا توجد تحذيرات منشورة'}
                    </h3>
                    {hasFilters && (
                      <>
                        <p className="text-sm text-muted-foreground">
                          جرّب توسيع نطاق التاريخ أو إزالة أحد الفلاتر أو التبديل إلى تبويب «الكل».
                        </p>
                        <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                          مسح التصفية
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            </div>
          </section>
        </div>
      </PageBody>
    </MainLayout>
  );
}
