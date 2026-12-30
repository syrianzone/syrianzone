import { lazy, Suspense, useMemo, useRef, useState } from 'react';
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
  AlertGovernorateOption,
  AlertSyncStatus,
  EmergencyAlertSummary,
} from '@/Domain/alerts/types';
import {
  CATEGORY_OPTIONS,
  isCurrentLifecycle,
  LIFECYCLE_META,
  SEVERITY_OPTIONS,
} from '@/Domain/alerts/vocabulary';
import { normalizeArabic } from '@/Lib/arabic';
import type { SmartFilterFacet, SmartFilterValue } from '@/Lib/smartFilterSearch';
import { syrianTodayIso } from '@/Lib/syrian-date';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { useTabList } from '@/Lib/useTabList';
import { AlertCard } from './_components/AlertCard';
import { SyncStatusNotice } from './_components/SyncStatusNotice';

const AlertsMap = lazy(() =>
  import('./_components/AlertsMap').then((mod) => ({ default: mod.AlertsMap })),
);

interface AlertsIndexProps {
  alerts: EmergencyAlertSummary[];
  counts: AlertCounts;
  sync: AlertSyncStatus;
  governorates: AlertGovernorateOption[];
  initialFilters?: {
    scope?: string | null;
    severity?: string | null;
    category?: string | null;
    governorate?: string | null;
    status?: string | null;
    from?: string | null;
    to?: string | null;
    q?: string | null;
  };
}

type ScopeTab = 'active' | 'archive' | 'all';

const PAGE_SIZE = 18;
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
  initialFilters?: AlertsIndexProps['initialFilters'],
): SmartFilterValue {
  const filters: Record<string, string[]> = {};
  if (initialFilters?.governorate) filters.governorate = [initialFilters.governorate];
  if (initialFilters?.category) filters.category = [initialFilters.category];
  if (initialFilters?.severity) filters.severity = [initialFilters.severity];
  if (initialFilters?.status) filters.status = [initialFilters.status];

  return {
    search: initialFilters?.q ?? '',
    filters,
    sort: 'default',
  };
}

export default function AlertsIndex({
  alerts,
  counts,
  sync,
  governorates,
  initialFilters,
}: AlertsIndexProps) {
  const defaultScope: ScopeTab =
    initialFilters?.scope === 'active' ||
    initialFilters?.scope === 'archive' ||
    initialFilters?.scope === 'all'
      ? initialFilters.scope
      : !Object.values(initialFilters ?? {}).some(Boolean) && counts.active + counts.upcoming > 0
        ? 'active'
        : 'all';

  const [scope, setScope] = useState<ScopeTab>(defaultScope);
  const [smartValue, setSmartValue] = useState<SmartFilterValue>(() =>
    buildInitialSmartValue(initialFilters),
  );
  const [fromDate, setFromDate] = useState(initialFilters?.from ?? '');
  const [toDate, setToDate] = useState(initialFilters?.to ?? '');
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  const mapSectionRef = useRef<HTMLDivElement>(null);

  const governorateNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const gov of governorates) map.set(gov.id, gov.name_ar);
    return map;
  }, [governorates]);

  const activeCurrentTotal = counts.active + counts.upcoming;
  const scopeCounts = { active: activeCurrentTotal, archive: counts.archive, all: counts.total };
  const feedIsCurrent = sync.status === 'healthy';
  const includesSuperseded = smartValue.filters.status?.includes('superseded') ?? false;

  const scopeBaseAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      if (!alert.is_latest_in_chain && !includesSuperseded) return false;
      if (scope === 'all') return true;
      const current = isCurrentLifecycle(alert.lifecycle_status);
      return scope === 'active' ? current : !current;
    });
  }, [alerts, scope, includesSuperseded]);

  const validStatusesForScope = useMemo(() => statusesForScope(scope), [scope]);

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
    const selectedCats = smartValue.filters.category ?? [];
    const selectedSevs = smartValue.filters.severity ?? [];
    const selectedStatuses = smartValue.filters.status ?? [];

    const categoryOptions = CATEGORY_OPTIONS.map((opt) => ({
      value: opt.value,
      label: opt.label,
      count: scopeBaseAlerts.filter(
        (a) => a.category === opt.value || a.categories.includes(opt.value),
      ).length,
    })).filter((opt) => opt.count > 0 || selectedCats.includes(opt.value));

    const severityOptions = SEVERITY_OPTIONS.map((sev) => ({
      value: sev.key,
      label: sev.label,
      count: scopeBaseAlerts.filter((a) => a.severity === sev.key).length,
    })).filter((opt) => opt.count > 0 || selectedSevs.includes(opt.value));

    const statusOptions = validStatusesForScope
      .map((key) => ({
        value: key,
        label: LIFECYCLE_META[key as keyof typeof LIFECYCLE_META].label,
        count: scopeBaseAlerts.filter((a) => a.lifecycle_status === key).length,
      }))
      .filter((opt) => opt.count > 0 || selectedStatuses.includes(opt.value));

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
            count: scopeBaseAlerts.filter((a) => a.is_nationwide).length,
          },
          ...governorates.map((gov) => ({
            value: gov.id,
            label: gov.name_ar,
            count: scopeBaseAlerts.filter(
              (a) => a.is_nationwide || a.governorates.includes(gov.id),
            ).length,
          })),
        ],
      },
    ];

    if (categoryOptions.length > 1 || selectedCats.length > 0) {
      list.push({
        key: 'category',
        label: 'نوع الخطر',
        aliases: ['خطر', 'تصنيف', 'النوع'],
        selectionMode: 'multiple',
        options: categoryOptions,
      });
    }

    if (severityOptions.length > 1 || selectedSevs.length > 0) {
      list.push({
        key: 'severity',
        label: 'الخطورة',
        aliases: ['مستوى', 'المستوى'],
        selectionMode: 'multiple',
        options: severityOptions,
      });
    }

    if (statusOptions.length > 1 || selectedStatuses.length > 0) {
      list.push({
        key: 'status',
        label: 'الحالة',
        aliases: ['الوضع'],
        selectionMode: 'multiple',
        options: statusOptions,
      });
    }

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
  }, [scopeBaseAlerts, governorates, validStatusesForScope, smartValue.filters]);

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

  const filteredAlerts = useMemo(() => {
    const needle = normalizeArabic(smartValue.search);
    const govs = smartValue.filters.governorate ?? [];
    const cats = smartValue.filters.category ?? [];
    const sevs = smartValue.filters.severity ?? [];
    const statuses = smartValue.filters.status ?? [];
    const period = smartValue.filters.period?.[0] ?? null;

    let periodMinDate: string | null = null;
    if (period) {
      const today = syrianTodayIso();
      if (period === 'today') periodMinDate = today;
      else if (period === '7d') periodMinDate = shiftIsoDate(today, -6);
      else if (period === '30d') periodMinDate = shiftIsoDate(today, -29);
    }

    return scopeBaseAlerts.filter((alert) => {
      if (statuses.length > 0 && !statuses.includes(alert.lifecycle_status)) {
        return false;
      }

      if (sevs.length > 0 && !sevs.includes(alert.severity)) {
        return false;
      }

      if (cats.length > 0) {
        const alertCats = alert.categories.length > 0 ? alert.categories : [alert.category];
        if (!cats.some((c) => alert.category === c || alertCats.includes(c))) {
          return false;
        }
      }

      if (govs.length > 0) {
        const matchesGov = govs.some((g) =>
          g === 'nationwide'
            ? alert.is_nationwide
            : alert.is_nationwide || alert.governorates.includes(g),
        );
        if (!matchesGov) return false;
      }

      if (periodMinDate || fromDate || toDate) {
        const sentDay = syrianTodayIso(new Date(alert.sent_at));
        if (periodMinDate && sentDay && sentDay < periodMinDate) return false;
        if (fromDate && sentDay && sentDay < fromDate) return false;
        if (toDate && sentDay && sentDay > toDate) return false;
      }

      if (needle !== '') {
        const haystack = normalizeArabic(
          [
            alert.headline,
            alert.event,
            alert.area_summary ?? '',
            alert.sender_name,
            alert.audience ?? '',
            alert.description ?? '',
            alert.instruction ?? '',
          ].join(' '),
        );
        if (!haystack.includes(needle)) return false;
      }

      return true;
    });
  }, [scopeBaseAlerts, smartValue, fromDate, toDate]);

  const resetKey = `${scope}|${smartValue.search}|${JSON.stringify(smartValue.filters)}|${fromDate}|${toDate}`;
  const { visibleItems, hasMore, remaining, showMore } = useProgressiveList(filteredAlerts, {
    initial: PAGE_SIZE,
    step: PAGE_SIZE,
    resetKey,
  });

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
                  alerts={filteredAlerts}
                  selectedSlug={selectedSlug}
                  onSelectAlert={setSelectedSlug}
                  fitTrigger={fitTrigger}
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
                {hasFilters
                  ? `${filteredAlerts.length} من أصل ${scopeBaseAlerts.length} تحذير`
                  : `${filteredAlerts.length} تحذير`}
              </DirectoryResultCount>

              <div className="flex flex-wrap items-center gap-1.5">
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
            {visibleItems.length > 0 ? (
              <>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {visibleItems.map((alert) => (
                    <AlertCard
                      key={alert.slug}
                      alert={alert}
                      governorateNames={governorateNames}
                      isSelected={selectedSlug === alert.slug}
                      onFocusOnMap={handleFocusOnMap}
                    />
                  ))}
                </div>
                {hasMore && (
                  <DirectoryLoadMore
                    onClick={showMore}
                    label={`عرض المزيد (${remaining} متبقٍ)`}
                  />
                )}
              </>
            ) : (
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
                      لا توجد تحذيرات مطابقة لمعايير التصفية
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      جرّب توسيع نطاق التاريخ أو إزالة أحد الفلاتر أو التبديل إلى تبويب «الكل».
                    </p>
                    {hasFilters && (
                      <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                        مسح التصفية
                      </Button>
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
