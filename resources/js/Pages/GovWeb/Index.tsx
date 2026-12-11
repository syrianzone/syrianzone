import React, { useEffect, useMemo, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import {
    ArrowUpDown,
    CheckCircle2,
    ChevronLeft,
    ClipboardCheck,
    ExternalLink,
    FileText,
    Globe,
    Printer,
    RotateCcw,
    Search,
    ShieldCheck,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { EmptyState, KpiGrid, PageBody, PageHeader, PageToolbar } from '@/Components/layout';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/Components/ui/card';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import {
    formatResponseMs,
    GOVWEB_AXIS_META,
    GOVWEB_CATEGORY_LABELS,
    GOVWEB_CATEGORY_ORDER,
    GOVWEB_HEALTH_META,
    GOVWEB_HEALTH_ORDER,
    GOVWEB_SELF_CHECK_STORAGE_KEY,
    scoreBadgeVariant,
    scoreBarClass,
    scoreToneClass,
} from '@/Domain/govweb/constants';
import type {
    GovWebAxisKey,
    GovWebCategory,
    GovWebHealthStatus,
    GovWebIndexPayload,
    GovWebSiteSummary,
} from '@/Domain/govweb/types';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';

type TabId = 'leaderboard' | 'checklist';
type SortKey = 'score_desc' | 'score_asc' | 'name_asc' | 'ttfb_asc';
type SelfCheckStatus = 'pass' | 'fail' | 'na';

function loadSelfCheck(): Record<string, SelfCheckStatus> {
    if (typeof window === 'undefined') return {};
    try {
        const raw = window.localStorage.getItem(GOVWEB_SELF_CHECK_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, SelfCheckStatus>) : {};
    } catch {
        return {};
    }
}

export default function GovWebIndex({
    guide,
    axes,
    summary,
    axis_averages,
    sites,
    rules,
}: GovWebIndexPayload) {
    const [activeTab, setActiveTab] = useState<TabId>('leaderboard');
    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<GovWebCategory | ''>('');
    const [healthFilter, setHealthFilter] = useState<GovWebHealthStatus | ''>('');
    const [sortBy, setSortBy] = useState<SortKey>('score_desc');
    const [selfCheck, setSelfCheck] = useState<Record<string, SelfCheckStatus>>({});
    const [selfCheckLoaded, setSelfCheckLoaded] = useState(false);

    useEffect(() => {
        setSelfCheck(loadSelfCheck());
        setSelfCheckLoaded(true);
    }, []);

    useEffect(() => {
        if (!selfCheckLoaded || typeof window === 'undefined') return;
        try {
            window.localStorage.setItem(GOVWEB_SELF_CHECK_STORAGE_KEY, JSON.stringify(selfCheck));
        } catch {
            // Ignore storage quota errors in restricted browsing modes.
        }
    }, [selfCheck, selfCheckLoaded]);

    const tabs = useTabList<TabId>({
        ids: ['leaderboard', 'checklist'],
        active: activeTab,
        onChange: setActiveTab,
        dir: 'rtl',
    });

    const govSyUpPercent = useMemo(() => {
        const auditedGovSy = sites.filter(
            (s) => s.is_gov_sy && s.latest_health_status !== 'unchecked',
        );
        if (auditedGovSy.length === 0) return null;
        const up = auditedGovSy.filter((s) => s.latest_health_status === 'up').length;
        return Math.round((up / auditedGovSy.length) * 100);
    }, [sites]);

    const availableCategories = useMemo(
        () => GOVWEB_CATEGORY_ORDER.filter((cat) => sites.some((s) => s.category === cat)),
        [sites],
    );

    const filteredSites = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        const list = sites.filter((site) => {
            if (categoryFilter && site.category !== categoryFilter) return false;
            if (healthFilter && site.latest_health_status !== healthFilter) return false;
            if (!needle) return true;
            const hay = `${site.name_ar} ${site.name_en ?? ''} ${site.canonical_host} ${site.slug}`.toLowerCase();
            return hay.includes(needle);
        });

        return [...list].sort((a, b) => {
            if (sortBy === 'name_asc') {
                return a.name_ar.localeCompare(b.name_ar, 'ar');
            }
            if (sortBy === 'ttfb_asc') {
                const ta = a.latest_response_time_ms ?? Number.MAX_SAFE_INTEGER;
                const tb = b.latest_response_time_ms ?? Number.MAX_SAFE_INTEGER;
                return ta - tb;
            }
            if (sortBy === 'score_asc') {
                const sa = a.latest_score ?? 101;
                const sb = b.latest_score ?? 101;
                return sa - sb || a.name_ar.localeCompare(b.name_ar, 'ar');
            }
            const sa = a.latest_score ?? -1;
            const sb = b.latest_score ?? -1;
            return sb - sa || a.name_ar.localeCompare(b.name_ar, 'ar');
        });
    }, [sites, categoryFilter, healthFilter, searchQuery, sortBy]);

    const selfCheckStats = useMemo(() => {
        const perAxis: Record<GovWebAxisKey, { score: number | null; answered: number; total: number }> = {
            identity_domain: { score: null, answered: 0, total: 0 },
            security_tls: { score: null, answered: 0, total: 0 },
            design_accessibility: { score: null, answered: 0, total: 0 },
            content_services: { score: null, answered: 0, total: 0 },
        };

        let weightedSum = 0;
        let axisWeightSum = 0;
        let totalAnswered = 0;
        let passCount = 0;
        let failCount = 0;

        for (const axis of axes) {
            const axisRules = rules.filter((r) => r.axis === axis.key);
            perAxis[axis.key].total = axisRules.length;
            let earned = 0;
            let possible = 0;
            for (const rule of axisRules) {
                const choice = selfCheck[rule.id];
                if (!choice) continue;
                perAxis[axis.key].answered += 1;
                totalAnswered += 1;
                if (choice === 'pass') {
                    earned += rule.weight;
                    possible += rule.weight;
                    passCount += 1;
                } else if (choice === 'fail') {
                    possible += rule.weight;
                    failCount += 1;
                }
            }
            if (possible > 0) {
                const pct = Math.round((earned / possible) * 100);
                perAxis[axis.key].score = pct;
                weightedSum += pct * axis.weight;
                axisWeightSum += axis.weight;
            }
        }

        return {
            overallScore: axisWeightSum > 0 ? Math.round(weightedSum / axisWeightSum) : null,
            totalAnswered,
            totalRules: rules.length,
            passCount,
            failCount,
            perAxis,
        };
    }, [axes, rules, selfCheck]);

    const toggleSelfCheckRule = (ruleId: string, status: SelfCheckStatus) => {
        setSelfCheck((prev) => {
            if (prev[ruleId] === status) {
                const next = { ...prev };
                delete next[ruleId];
                return next;
            }
            return { ...prev, [ruleId]: status };
        });
    };

    const resetSelfCheck = () => {
        setSelfCheck({});
        if (typeof window !== 'undefined') {
            try {
                window.localStorage.removeItem(GOVWEB_SELF_CHECK_STORAGE_KEY);
            } catch {
                // Ignore storage errors.
            }
        }
    };

    const healthCounts: Record<GovWebHealthStatus, number> = {
        up: summary.up_count,
        degraded: summary.degraded_count,
        geo_blocked: summary.geo_blocked_count,
        soft_404: summary.soft_404_count,
        down: summary.down_count,
        unchecked: summary.unchecked_count,
    };

    return (
        <MainLayout>
            <Head title="مرصد المواقع الحكومية" />
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'الرئيسية', href: '/' },
                        { label: 'مرصد المواقع الحكومية' },
                    ]}
                    title="مرصد المواقع الحكومية"
                    description={
                        <>
                            رصد شهري مستقل لجودة وأمان وإمكانية وصول المواقع الحكومية السورية استناداً إلى{' '}
                            <a
                                href={guide.pdf_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                            >
                                «{guide.title_ar}»
                            </a>{' '}
                            ({guide.total_clauses_in_official_guide} بنداً استرشادياً —{' '}
                            <a
                                href={guide.official_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline decoration-muted-foreground/50 underline-offset-4 hover:text-foreground"
                            >
                                {guide.issuer_ar}
                            </a>
                            ).
                        </>
                    }
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <Button asChild size="sm" variant="outline" className="gap-1.5">
                                <a href={guide.pdf_url} target="_blank" rel="noopener noreferrer">
                                    <FileText className="size-4" aria-hidden="true" />
                                    <span>الدليل الرسمي (PDF)</span>
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                </a>
                            </Button>
                            <Button asChild size="sm" variant="ghost" className="gap-1.5">
                                <a href={guide.official_url} target="_blank" rel="noopener noreferrer">
                                    <Globe className="size-4" aria-hidden="true" />
                                    <span>موقع الهيئة (NAITS)</span>
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                </a>
                            </Button>
                        </div>
                    }
                    meta={
                        <>
                            <Badge variant="outline">الإصدار {guide.version}</Badge>
                            {summary.last_checked_at && (
                                <Badge variant="secondary">
                                    آخر فحص شهري:{' '}
                                    <time dateTime={summary.last_checked_at}>
                                        {formatGregorianSyrianShort(summary.last_checked_at)}
                                    </time>
                                </Badge>
                            )}
                        </>
                    }
                    divider
                />

                <PageBody className="grid gap-8 pt-6">
                    {/* KPI Summary Strip */}
                    <section aria-labelledby="govweb-kpis-heading">
                        <h2 id="govweb-kpis-heading" className="sr-only">
                            ملخص مؤشرات المرصد
                        </h2>
                        <KpiGrid
                            className="lg:grid-cols-6"
                            items={[
                                {
                                    label: 'المواقع المرصودة',
                                    value: String(summary.total_sites),
                                },
                                {
                                    label: 'نسبة عمل .gov.sy',
                                    value: govSyUpPercent !== null ? `${govSyUpPercent}%` : '—',
                                    tone:
                                        govSyUpPercent === null
                                            ? undefined
                                            : govSyUpPercent >= 75
                                              ? 'success'
                                              : govSyUpPercent >= 50
                                                ? 'warning'
                                                : 'destructive',
                                },
                                {
                                    label: 'المتوسط العام للامتثال',
                                    value: summary.average_score !== null ? `${summary.average_score}/100` : '—',
                                    tone:
                                        summary.average_score === null
                                            ? undefined
                                            : summary.average_score >= 80
                                              ? 'success'
                                              : summary.average_score >= 55
                                                ? 'warning'
                                                : 'destructive',
                                },
                                {
                                    label: 'متوسط الوزارات',
                                    value:
                                        summary.ministries_average_score !== null
                                            ? `${summary.ministries_average_score}/100`
                                            : '—',
                                    tone:
                                        summary.ministries_average_score === null
                                            ? undefined
                                            : summary.ministries_average_score >= 80
                                              ? 'success'
                                              : summary.ministries_average_score >= 55
                                                ? 'warning'
                                                : 'destructive',
                                },
                                {
                                    label: 'وسيط زمن الاستجابة',
                                    value: formatResponseMs(summary.median_response_time_ms),
                                    tone: 'info',
                                },
                                {
                                    label: 'آخر فحص شهري',
                                    value: summary.last_checked_at
                                        ? formatGregorianSyrianShort(summary.last_checked_at)
                                        : 'لم يُنفّذ بعد',
                                },
                            ]}
                        />
                    </section>

                    {/* 4-Axis Compliance Bars + Health Distribution */}
                    <section
                        aria-labelledby="govweb-overview-heading"
                        className="grid gap-4 lg:grid-cols-2"
                    >
                        <h2 id="govweb-overview-heading" className="sr-only">
                            متوسط المحاور وتوزيع الحالة التشغيلية
                        </h2>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base">متوسط الامتثال حسب محاور دليل الهيئة</CardTitle>
                                <CardDescription>
                                    أربعة محاور متساوية الوزن (25% لكل محور) لقياس الهوية والأمان وإمكانية الوصول والمحتوى.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid gap-3.5">
                                {axes.map((axis) => {
                                    const avg = axis_averages[axis.key];
                                    const pct = avg ?? 0;
                                    return (
                                        <div key={axis.key} className="grid gap-1.5">
                                            <div className="flex items-center justify-between gap-2 text-sm">
                                                <span className="font-medium text-foreground">{axis.label_ar}</span>
                                                <span className={cn('font-display font-bold', scoreToneClass(avg))}>
                                                    {avg !== null ? `${avg}%` : '—'}
                                                </span>
                                            </div>
                                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className={cn('h-full rounded-full transition-all', scoreBarClass(avg))}
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base">توزيع الحالة التشغيلية للمواقع</CardTitle>
                                <CardDescription>
                                    تصنيف الحالة من آخر فحص آلي ثنائي الطبقة ({summary.audited_sites} موقعاً مفحوصاً من أصل{' '}
                                    {summary.total_sites}).
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="grid gap-3">
                                {GOVWEB_HEALTH_ORDER.filter((h) => h !== 'unchecked' || healthCounts[h] > 0).map((status) => {
                                    const meta = GOVWEB_HEALTH_META[status];
                                    const count = healthCounts[status];
                                    const pct =
                                        summary.total_sites > 0 ? Math.round((count / summary.total_sites) * 100) : 0;
                                    return (
                                        <div key={status} className="grid gap-1">
                                            <div className="flex items-center justify-between gap-2 text-sm">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant={meta.badgeVariant}>{meta.labelAr}</Badge>
                                                </div>
                                                <span className="text-muted-foreground">
                                                    <strong className="text-foreground">{count}</strong> ({pct}%)
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className={cn('h-full rounded-full', meta.barClass)}
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </CardContent>
                        </Card>
                    </section>

                    {/* Accessible Tabs via useTabList */}
                    <section aria-label="أقسام مرصد المواقع الحكومية" className="grid gap-5">
                        <div
                            {...tabs.tabListProps}
                            aria-label="التبديل بين المرصد وقائمة التحقق"
                            className="inline-flex w-full flex-wrap gap-2 border-b border-border pb-3 print:hidden"
                        >
                            <button
                                type="button"
                                {...tabs.tabProps('leaderboard')}
                                className={cn(
                                    'inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    activeTab === 'leaderboard'
                                        ? 'bg-primary text-primary-foreground'
                                        : 'border border-border bg-card text-foreground hover:bg-muted/50',
                                )}
                            >
                                <ShieldCheck className="size-4" aria-hidden="true" />
                                <span>المرصد والترتيب ({sites.length})</span>
                            </button>
                            <button
                                type="button"
                                {...tabs.tabProps('checklist')}
                                className={cn(
                                    'inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    activeTab === 'checklist'
                                        ? 'bg-primary text-primary-foreground'
                                        : 'border border-border bg-card text-foreground hover:bg-muted/50',
                                )}
                            >
                                <ClipboardCheck className="size-4" aria-hidden="true" />
                                <span>قائمة تحقق دليل الهيئة ({rules.length} بنداً)</span>
                            </button>
                        </div>

                        {/* Tab 1: Leaderboard */}
                        {activeTab === 'leaderboard' && (
                            <div {...tabs.panelProps('leaderboard')} className="grid gap-4">
                                <div className="grid gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <div className="relative min-w-[14rem] flex-1">
                                            <Search
                                                className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                            <Input
                                                type="search"
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                placeholder="ابحث باسم الجهة أو النطاق (مثل mohe.gov.sy)..."
                                                aria-label="البحث في المواقع الحكومية"
                                                className="ps-9"
                                            />
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <ArrowUpDown className="size-4 text-muted-foreground" aria-hidden="true" />
                                            <label htmlFor="govweb-sort" className="sr-only">
                                                ترتيب النتائج
                                            </label>
                                            <select
                                                id="govweb-sort"
                                                value={sortBy}
                                                onChange={(e) => setSortBy(e.target.value as SortKey)}
                                                className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                <option value="score_desc">الأعلى تقييماً</option>
                                                <option value="score_asc">الأقل تقييماً</option>
                                                <option value="ttfb_asc">الأسرع استجابة</option>
                                                <option value="name_asc">أبجدياً</option>
                                            </select>
                                        </div>
                                    </div>

                                    {availableCategories.length > 0 && (
                                        <div role="group" aria-label="تصفية حسب التصنيف" className="flex flex-wrap items-center gap-1.5">
                                            <FilterChip
                                                active={categoryFilter === ''}
                                                onClick={() => setCategoryFilter('')}
                                            >
                                                كل التصنيفات
                                            </FilterChip>
                                            {availableCategories.map((cat) => (
                                                <FilterChip
                                                    key={cat}
                                                    active={categoryFilter === cat}
                                                    onClick={() => setCategoryFilter(categoryFilter === cat ? '' : cat)}
                                                >
                                                    {GOVWEB_CATEGORY_LABELS[cat]}
                                                </FilterChip>
                                            ))}
                                        </div>
                                    )}

                                    <div role="group" aria-label="تصفية حسب الحالة التشغيلية" className="flex flex-wrap items-center gap-1.5">
                                        <FilterChip
                                            active={healthFilter === ''}
                                            onClick={() => setHealthFilter('')}
                                            variant="secondary"
                                        >
                                            كل الحالات
                                        </FilterChip>
                                        {GOVWEB_HEALTH_ORDER.map((status) => (
                                            <FilterChip
                                                key={status}
                                                active={healthFilter === status}
                                                onClick={() => setHealthFilter(healthFilter === status ? '' : status)}
                                                variant="outline"
                                            >
                                                {GOVWEB_HEALTH_META[status].labelAr} ({healthCounts[status]})
                                            </FilterChip>
                                        ))}
                                    </div>
                                </div>

                                <PageToolbar
                                    count={`المعروض: ${filteredSites.length} من أصل ${sites.length} موقعاً حكومياً`}
                                />

                                {filteredSites.length === 0 ? (
                                    <EmptyState
                                        icon={<Globe className="size-10" aria-hidden="true" />}
                                        title="لا توجد مواقع مطابقة للبحث"
                                        description="جرّب تغيير التصنيف أو الحالة التشغيلية أو مسح نص البحث."
                                        action={
                                            (searchQuery || categoryFilter || healthFilter) && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setSearchQuery('');
                                                        setCategoryFilter('');
                                                        setHealthFilter('');
                                                    }}
                                                >
                                                    إعادة ضبط الفلاتر
                                                </Button>
                                            )
                                        }
                                    />
                                ) : (
                                    <ResponsiveTable<GovWebSiteSummary>
                                        items={filteredSites}
                                        getKey={(site) => site.id}
                                        mobileLabel="قائمة المواقع الحكومية المرصودة"
                                        desktopHeader={
                                            <TableRow>
                                                <TableHead>الجهة والموقع</TableHead>
                                                <TableHead>التصنيف</TableHead>
                                                <TableHead>الحالة</TableHead>
                                                <TableHead>درجة الامتثال</TableHead>
                                                <TableHead>الاستجابة</TableHead>
                                                <TableHead className="text-end">التقرير</TableHead>
                                            </TableRow>
                                        }
                                        renderDesktopRow={(site) => {
                                            const healthMeta = GOVWEB_HEALTH_META[site.latest_health_status];
                                            const isInactiveHealth =
                                                site.latest_health_status === 'down' ||
                                                site.latest_health_status === 'soft_404' ||
                                                site.latest_health_status === 'unchecked';
                                            return (
                                                <TableRow
                                                    key={site.id}
                                                    className={cn(isInactiveHealth && 'bg-muted/35')}
                                                >
                                                    <TableCell>
                                                        <div className="grid gap-0.5">
                                                            <Link
                                                                href={`/gov-web/${site.slug}`}
                                                                className="font-semibold text-foreground hover:text-primary hover:underline"
                                                            >
                                                                {site.name_ar}
                                                            </Link>
                                                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                                                <span dir="ltr" className="font-mono">
                                                                    {site.canonical_host}
                                                                </span>
                                                                {site.is_gov_sy && (
                                                                    <Badge variant="saffron" className="text-[11px]">
                                                                        .gov.sy
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Badge variant="outline">
                                                            {GOVWEB_CATEGORY_LABELS[site.category]}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Badge variant={healthMeta.badgeVariant}>
                                                                {healthMeta.labelAr}
                                                            </Badge>
                                                            {site.latest_http_status !== null && (
                                                                <span
                                                                    dir="ltr"
                                                                    className="font-mono text-xs text-muted-foreground"
                                                                >
                                                                    HTTP {site.latest_http_status}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        {site.latest_score !== null ? (
                                                            <div className="flex items-center gap-2">
                                                                <Badge variant={scoreBadgeVariant(site.latest_score)}>
                                                                    {site.latest_score}/100
                                                                </Badge>
                                                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                                                    <div
                                                                        className={cn(
                                                                            'h-full rounded-full',
                                                                            scoreBarClass(site.latest_score),
                                                                        )}
                                                                        style={{ width: `${site.latest_score}%` }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">غير مقيّم</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-sm text-muted-foreground">
                                                        {formatResponseMs(site.latest_response_time_ms)}
                                                    </TableCell>
                                                    <TableCell className="text-end">
                                                        <Link
                                                            href={`/gov-web/${site.slug}`}
                                                            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                                                        >
                                                            <span>التفاصيل</span>
                                                            <ChevronLeft className="size-4" aria-hidden="true" />
                                                        </Link>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        }}
                                        renderMobileItem={(site) => {
                                            const healthMeta = GOVWEB_HEALTH_META[site.latest_health_status];
                                            return (
                                                <div className="grid gap-2">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <Link
                                                                href={`/gov-web/${site.slug}`}
                                                                className="block font-semibold text-foreground hover:text-primary"
                                                            >
                                                                {site.name_ar}
                                                            </Link>
                                                            <span
                                                                dir="ltr"
                                                                className="block truncate font-mono text-xs text-muted-foreground"
                                                            >
                                                                {site.canonical_host}
                                                            </span>
                                                        </div>
                                                        <Badge variant={scoreBadgeVariant(site.latest_score)}>
                                                            {site.latest_score !== null ? `${site.latest_score}/100` : '—'}
                                                        </Badge>
                                                    </div>
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Badge variant={healthMeta.badgeVariant}>
                                                                {healthMeta.labelAr}
                                                            </Badge>
                                                            <Badge variant="outline">
                                                                {GOVWEB_CATEGORY_LABELS[site.category]}
                                                            </Badge>
                                                        </div>
                                                        <Link
                                                            href={`/gov-web/${site.slug}`}
                                                            className="inline-flex items-center gap-1 text-xs font-medium text-primary"
                                                        >
                                                            <span>تقرير المطابقة</span>
                                                            <ChevronLeft className="size-3.5" aria-hidden="true" />
                                                        </Link>
                                                    </div>
                                                </div>
                                            );
                                        }}
                                    />
                                )}
                            </div>
                        )}

                        {/* Tab 2: Interactive NANS Guidelines Self-Check */}
                        {activeTab === 'checklist' && (
                            <div {...tabs.panelProps('checklist')} className="grid gap-6">
                                <Card>
                                    <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                        <div>
                                            <CardTitle className="text-lg">
                                                التحقق الذاتي التفاعلي — {guide.title_ar}
                                            </CardTitle>
                                            <CardDescription className="mt-1">
                                                للمطورين ومديري البوابات الحكومية: قيّم موقعك بنداً بنداً (تُحفظ اختياراتك
                                                محلياً في متصفحك) واطبع ملخص الجاهزية مباشرة.
                                            </CardDescription>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 print:hidden">
                                            <Button asChild variant="outline" size="sm" className="gap-1.5">
                                                <a href={guide.pdf_url} target="_blank" rel="noopener noreferrer">
                                                    <FileText className="size-4" aria-hidden="true" />
                                                    <span>النص الرسمي (PDF)</span>
                                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                                </a>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => window.print()}
                                                className="gap-1.5"
                                            >
                                                <Printer className="size-4" aria-hidden="true" />
                                                <span>طباعة التقرير</span>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={resetSelfCheck}
                                                disabled={selfCheckStats.totalAnswered === 0}
                                                className="gap-1.5"
                                            >
                                                <RotateCcw className="size-4" aria-hidden="true" />
                                                <span>مسح التقييم</span>
                                            </Button>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="grid gap-4 border-t border-border pt-4 sm:grid-cols-4">
                                        <div className="rounded-lg border border-border bg-muted/35 p-3">
                                            <div className="text-xs text-muted-foreground">النتيجة التقديرية</div>
                                            <div
                                                className={cn(
                                                    'mt-1 font-display text-2xl font-extrabold',
                                                    scoreToneClass(selfCheckStats.overallScore),
                                                )}
                                            >
                                                {selfCheckStats.overallScore !== null
                                                    ? `${selfCheckStats.overallScore}/100`
                                                    : '—'}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border border-border bg-muted/35 p-3">
                                            <div className="text-xs text-muted-foreground">البنود المُجابة</div>
                                            <div className="mt-1 font-display text-2xl font-extrabold text-foreground">
                                                {selfCheckStats.totalAnswered}/{selfCheckStats.totalRules}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border border-border bg-muted/35 p-3">
                                            <div className="text-xs text-muted-foreground">مطابق</div>
                                            <div className="mt-1 font-display text-2xl font-extrabold text-success">
                                                {selfCheckStats.passCount}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border border-border bg-muted/35 p-3">
                                            <div className="text-xs text-muted-foreground">غير مطابق</div>
                                            <div className="mt-1 font-display text-2xl font-extrabold text-destructive">
                                                {selfCheckStats.failCount}
                                            </div>
                                        </div>
                                    </CardContent>
                                </Card>

                                {axes.map((axis) => {
                                    const axisRules = rules.filter((r) => r.axis === axis.key);
                                    const stat = selfCheckStats.perAxis[axis.key];
                                    return (
                                        <Card key={axis.key}>
                                            <CardHeader className="pb-3">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <CardTitle className="text-base">{axis.label_ar}</CardTitle>
                                                        <CardDescription>
                                                            {GOVWEB_AXIS_META[axis.key].descriptionAr}
                                                        </CardDescription>
                                                    </div>
                                                    <Badge variant={scoreBadgeVariant(stat.score)}>
                                                        {stat.score !== null ? `${stat.score}%` : `${stat.answered}/${stat.total}`}
                                                    </Badge>
                                                </div>
                                            </CardHeader>
                                            <CardContent className="divide-y divide-border p-0">
                                                {axisRules.map((rule) => {
                                                    const current = selfCheck[rule.id];
                                                    return (
                                                        <div
                                                            key={rule.id}
                                                            className="grid gap-3 px-6 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
                                                        >
                                                            <div className="grid gap-1">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <Badge variant="outline" className="font-mono text-[11px]">
                                                                        بند {rule.clause}
                                                                    </Badge>
                                                                    <Badge variant="secondary" className="text-[11px]">
                                                                        {rule.check_mode === 'automated' ? 'فحص آلي' : 'تحقق يدوي'}
                                                                    </Badge>
                                                                    <span className="font-semibold text-foreground">
                                                                        {rule.title_ar}
                                                                    </span>
                                                                </div>
                                                                <p className="text-sm text-muted-foreground">
                                                                    {rule.description_ar}
                                                                </p>
                                                                {current === 'fail' && (
                                                                    <p className="mt-1 rounded-md border border-border bg-muted/35 p-2.5 text-xs text-foreground">
                                                                        <strong>توصية الإصلاح: </strong>
                                                                        {rule.fix_hint_ar}
                                                                    </p>
                                                                )}
                                                            </div>

                                                            <div className="hidden print:inline-flex shrink-0 items-center">
                                                                <Badge
                                                                    variant={
                                                                        current === 'pass'
                                                                            ? 'success'
                                                                            : current === 'fail'
                                                                              ? 'destructive'
                                                                              : 'outline'
                                                                    }
                                                                >
                                                                    {current === 'pass'
                                                                        ? 'مطابق'
                                                                        : current === 'fail'
                                                                          ? 'غير مطابق'
                                                                          : current === 'na'
                                                                            ? 'لا ينطبق'
                                                                            : 'لم يُجب'}
                                                                </Badge>
                                                            </div>

                                                            <div
                                                                role="group"
                                                                aria-label={`تقييم البند ${rule.clause}: ${rule.title_ar}`}
                                                                className="flex shrink-0 flex-wrap items-center gap-1.5 print:hidden"
                                                            >
                                                                <FilterChip
                                                                    active={current === 'pass'}
                                                                    activeVariant="success"
                                                                    onClick={() => toggleSelfCheckRule(rule.id, 'pass')}
                                                                >
                                                                    مطابق
                                                                </FilterChip>
                                                                <FilterChip
                                                                    active={current === 'fail'}
                                                                    activeVariant="destructive"
                                                                    onClick={() => toggleSelfCheckRule(rule.id, 'fail')}
                                                                >
                                                                    غير مطابق
                                                                </FilterChip>
                                                                <FilterChip
                                                                    active={current === 'na'}
                                                                    activeVariant="secondary"
                                                                    onClick={() => toggleSelfCheckRule(rule.id, 'na')}
                                                                >
                                                                    لا ينطبق
                                                                </FilterChip>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* Methodology & Transparency Footer */}
                    <footer className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-5 text-sm leading-relaxed text-muted-foreground">
                        <div className="flex items-start gap-3">
                            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                            <div className="grid gap-1.5">
                                <p className="font-semibold text-foreground">منهجية الفحص الشهري ثنائي الطبقة</p>
                                <p>
                                    يفحص المرصد كل موقع حكومي شهرياً عبر طبقتين: الطبقة الأولى تتحقق من DNS وشهادة TLS
                                    وترويسات الأمان وصحة المحتوى (لكشف صفحات الخطأ الوهمية والصفحات الافتراضية والحجب
                                    الجغرافي)، بينما تفحص الطبقة الثانية الموقع داخل متصفح حقيقي عبر Playwright وaxe-core
                                    لقياس التجاوب على الهاتف ومعايير إمكانية الوصول WCAG 2.1.
                                </p>
                                <p className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                                    <Link
                                        href="/ministries"
                                        className="inline-flex items-center gap-1 text-primary hover:underline"
                                    >
                                        <span>دليل الوزارات السورية</span>
                                        <ExternalLink className="size-3" aria-hidden="true" />
                                    </Link>
                                    <Link
                                        href="/syofficial"
                                        className="inline-flex items-center gap-1 text-primary hover:underline"
                                    >
                                        <span>دليل الحسابات الرسمية</span>
                                        <ExternalLink className="size-3" aria-hidden="true" />
                                    </Link>
                                </p>
                            </div>
                        </div>
                    </footer>
                </PageBody>
            </div>
        </MainLayout>
    );
}
