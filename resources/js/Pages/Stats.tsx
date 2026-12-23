import { Suspense, lazy, useCallback, useEffect, useState, type ComponentType } from 'react';
import { Link } from '@inertiajs/react';
import {
    Activity,
    ArrowUpLeft,
    BarChart3,
    ExternalLink,
    Gamepad2,
    Globe2,
    Layers,
    ShieldCheck,
    Sparkles,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { Node } from '@/Components/brand/Node';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { CardGrid, KpiGrid, PageBody, PageHeader, SplitLayout } from '@/Components/layout';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    AbroadIcon,
    AmanIcon,
    ArbaaIcon,
    BarsisIcon,
    ChessIcon,
    CompassIcon,
    CrossingsIcon,
    FakeNewsTestIcon,
    GamesIcon,
    GharsIcon,
    GovAppsIcon,
    GovtCvsIcon,
    GovWebIcon,
    GuessWhoIcon,
    HouseIcon,
    JobsIcon,
    LudoIcon,
    MishwarIcon,
    OfficialsQuizIcon,
    PhonebookIcon,
    PromisesIcon,
    RecipesIcon,
    SitesIcon,
    SyOfficialIcon,
    TarneebIcon,
    TierlistIcon,
    TransitIcon,
    TrixIcon,
    WildIcon,
} from '@/Components/Icons/ProjectIcons';
import { formatArabicCount } from '@/Lib/arabicCount';
import { formatNumber } from '@/Lib/number';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import {
    OFFICIALS_ROUND_LABELS,
    OFFICIAL_TIER_LABELS,
    PLACE_CATEGORY_LABELS,
    PROMISE_STATE_META,
    PUBLIC_TELEMETRY_EVENTS,
    STATS_TABS,
    type PlatformStatsPayload,
    type StatsTabId,
} from '@/Domain/stats/types';
import {
    MetricStrip,
    ModuleDeepLink,
    RankedBarList,
    StackedDistributionBar,
    StatNumber,
    StatsSection,
} from '@/Domain/stats/StatsVisuals';

// Lazy-load Recharts and World Map so SSR stays light and charts hydrate cleanly on the client.
const DonutBreakdownChart = lazy(() =>
    import('@/Domain/stats/StatsCharts').then((m) => ({ default: m.DonutBreakdownChart })),
);
const VotingTrendAreaChart = lazy(() =>
    import('@/Domain/stats/StatsCharts').then((m) => ({ default: m.VotingTrendAreaChart })),
);
const CategoryColumnChart = lazy(() =>
    import('@/Domain/stats/StatsCharts').then((m) => ({ default: m.CategoryColumnChart })),
);
const HorizontalRankChart = lazy(() =>
    import('@/Domain/stats/StatsCharts').then((m) => ({ default: m.HorizontalRankChart })),
);
const ScoreRingGauge = lazy(() =>
    import('@/Domain/stats/StatsCharts').then((m) => ({ default: m.ScoreRingGauge })),
);
const VisitorsWorldMap = lazy(() =>
    import('@/Domain/stats/VisitorsWorldMap').then((m) => ({ default: m.VisitorsWorldMap })),
);

const ANALYTICS_REPORT_URL =
    'https://datastudio.google.com/embed/reporting/65f1f763-c5ab-4841-bfba-bd7403d76645/page/KGHXF';

const DIRECTORY_ICONS: Record<string, ComponentType<{ className?: string }>> = {
    syofficial: SyOfficialIcon,
    govtcvs: GovtCvsIcon,
    house: HouseIcon,
    phonebook: PhonebookIcon,
    govapps: GovAppsIcon,
    sites: SitesIcon,
    jobs: JobsIcon,
    abroad: AbroadIcon,
    crossings: CrossingsIcon,
    wild: WildIcon,
    ghars: GharsIcon,
    hotels: Globe2,
};

const PROMISE_STATE_COLORS: Record<string, string> = {
    fulfilled: 'hsl(var(--success))',
    partially_fulfilled: 'hsl(var(--primary))',
    in_progress: 'hsl(var(--info))',
    pending: 'hsl(var(--muted-foreground) / 0.55)',
    overdue: 'hsl(var(--warning))',
    broken: 'hsl(var(--destructive))',
    postponed: 'hsl(var(--secondary-foreground) / 0.45)',
    retracted: 'hsl(var(--border))',
};

const PERSONA_COLORS = [
    'hsl(var(--primary))',
    'hsl(var(--info))',
    'hsl(var(--success))',
    'hsl(var(--warning))',
    'hsl(var(--destructive))',
    'hsl(var(--muted-foreground) / 0.5)',
];

const COUNT_FORMS = {
    vote: { one: 'صوت واحد', two: 'صوتان', few: 'أصوات', many: 'صوتاً', hundred: 'صوت' },
    official: { one: 'مسؤول واحد', two: 'مسؤولان', few: 'مسؤولين', many: 'مسؤولاً', hundred: 'مسؤول' },
    round: { one: 'جولة واحدة', two: 'جولتان', few: 'جولات', many: 'جولة' },
    answer: { one: 'إجابة واحدة', two: 'إجابتان', few: 'إجابات', many: 'إجابة' },
    evaluation: { one: 'تقييم واحد', two: 'تقييمان', few: 'تقييمات', many: 'تقييماً', hundred: 'تقييم' },
    match: { one: 'مباراة واحدة', two: 'مباراتان', few: 'مباريات', many: 'مباراة' },
    directory: { one: 'دليل واحد', two: 'دليلان', few: 'أدلة', many: 'دليلاً', hundred: 'دليل' },
    record: { one: 'سجل واحد', two: 'سجلان', few: 'سجلات', many: 'سجلاً', hundred: 'سجل' },
    site: { one: 'موقع واحد', two: 'موقعان', few: 'مواقع', many: 'موقعاً', hundred: 'موقع' },
    country: { one: 'دولة واحدة', two: 'دولتان', few: 'دول', many: 'دولة' },
} as const;

const VALID_TAB_IDS = new Set<string>(STATS_TABS.map((t) => t.id));

interface Props {
    stats: PlatformStatsPayload;
}

function formatSnapshotDate(iso: string): string {
    try {
        return new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Damascus',
        }).format(new Date(iso));
    } catch {
        return iso;
    }
}

function ChartFallback({ height = 210 }: { height?: number }) {
    return <div style={{ height }} className="w-full animate-pulse rounded-lg bg-muted/40" aria-hidden="true" />;
}

export default function Stats({ stats }: Props) {
    const [activeTab, setActiveTabState] = useState<StatsTabId>('overview');
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
        const param = new URLSearchParams(window.location.search).get('tab');
        if (param && VALID_TAB_IDS.has(param)) {
            setActiveTabState(param as StatsTabId);
        }
    }, []);

    const setActiveTab = useCallback((id: StatsTabId) => {
        setActiveTabState(id);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (id === 'overview') {
                url.searchParams.delete('tab');
            } else {
                url.searchParams.set('tab', id);
            }
            window.history.replaceState(window.history.state, '', url.toString());
        }
    }, []);

    const tabs = useTabList<StatsTabId>({
        ids: STATS_TABS.map((t) => t.id),
        active: activeTab,
        onChange: setActiveTab,
        dir: 'rtl',
    });

    const { overview, civic, games, community, analytics } = stats;

    // Promises segments (reused in Overview stacked bar & Civic donut)
    const promiseSegments = PROMISE_STATE_META.map((meta) => ({
        ...meta,
        count: civic.promises.by_state[meta.key] ?? 0,
    }));

    const promiseDonutData = PROMISE_STATE_META.map((meta) => ({
        key: meta.key,
        label: meta.label,
        value: civic.promises.by_state[meta.key] ?? 0,
        color: PROMISE_STATE_COLORS[meta.key] ?? 'hsl(var(--primary))',
    }));

    // Gov Web: scanned-only segments so unscanned sites don't turn the visual 84% grey
    const govWebScannedCount = civic.gov_web.up + civic.gov_web.degraded + civic.gov_web.down;
    const govWebScannedSegments = [
        { key: 'up', label: 'يعمل بشكل سليم', count: civic.gov_web.up, barClass: 'bg-success', dotClass: 'bg-success' },
        {
            key: 'degraded',
            label: 'متراجع الأداء',
            count: civic.gov_web.degraded,
            barClass: 'bg-warning',
            dotClass: 'bg-warning',
        },
        {
            key: 'down',
            label: 'متوقف أو محجوب',
            count: civic.gov_web.down,
            barClass: 'bg-destructive',
            dotClass: 'bg-destructive',
        },
    ];

    // Compass: include an "أخرى" remainder slice so slices always sum to 100% of total
    const compassTopSum = civic.compass.top_personas.reduce((sum, p) => sum + p.count, 0);
    const compassRemainder = Math.max(0, civic.compass.total - compassTopSum);
    const compassDonutData = [
        ...civic.compass.top_personas.map((p, idx) => ({
            key: p.id,
            label: p.name,
            value: p.count,
            color: PERSONA_COLORS[idx % (PERSONA_COLORS.length - 1)],
        })),
        ...(compassRemainder > 0
            ? [{ key: 'other', label: 'أنماط أخرى', value: compassRemainder, color: PERSONA_COLORS[5] }]
            : []),
    ];

    // Shared maxDomain for Tierlist Top vs Bottom so bar lengths are visually comparable
    const tierlistSharedMax = Math.ceil(
        Math.max(
            10,
            ...civic.polls.top_officials.map((o) => o.avg),
            ...civic.polls.bottom_officials.map((o) => o.avg),
        ) / 10,
    ) * 10;

    const multiplayerRows = [
        {
            key: 'chess',
            label: 'شطرنج',
            href: '/games/chess/leaderboard',
            hasLeaderboard: true,
            Icon: ChessIcon,
            data: games.multiplayer.chess,
        },
        {
            key: 'arbaa',
            label: 'الأربعة تربح',
            href: '/games/arbaa/leaderboard',
            hasLeaderboard: true,
            Icon: ArbaaIcon,
            data: games.multiplayer.arbaa,
        },
        {
            key: 'tarneeb',
            label: 'طرنيب',
            href: '/games/tarneeb/leaderboard',
            hasLeaderboard: true,
            Icon: TarneebIcon,
            data: games.multiplayer.cards.tarneeb,
        },
        {
            key: 'trix',
            label: 'تركس',
            href: '/games/trix/leaderboard',
            hasLeaderboard: true,
            Icon: TrixIcon,
            data: games.multiplayer.cards.trix,
        },
        {
            key: 'ludo',
            label: 'لودو',
            href: '/games/ludo/leaderboard',
            hasLeaderboard: true,
            Icon: LudoIcon,
            data: games.multiplayer.cards.ludo,
        },
        {
            key: 'barsis',
            label: 'برسيس',
            href: '/games/barsis/leaderboard',
            hasLeaderboard: true,
            Icon: BarsisIcon,
            data: games.multiplayer.cards.barsis,
        },
        {
            key: 'guesswho',
            label: 'من هو؟',
            href: '/guesswho',
            hasLeaderboard: false,
            Icon: GuessWhoIcon,
            data: games.multiplayer.guesswho,
        },
    ];

    const amanScorePct =
        games.quizzes.aman.average_score !== null ? (games.quizzes.aman.average_score / 8) * 100 : null;
    const fakenewsScorePct =
        games.quizzes.fakenews.average_score !== null ? (games.quizzes.fakenews.average_score / 12) * 100 : null;

    const totalModuleViews = analytics ? Math.max(1, analytics.summary.pageviews) : 1;

    const deviceSegments = (analytics?.devices ?? []).map((d) => ({
        key: d.key,
        label: d.label,
        count: d.users,
        barClass: d.key === 'mobile' ? 'bg-primary' : d.key === 'desktop' ? 'bg-info' : 'bg-success',
        dotClass: d.key === 'mobile' ? 'bg-primary' : d.key === 'desktop' ? 'bg-info' : 'bg-success',
    }));

    return (
        <MainLayout>
            <PageHeader
                title="إحصائيات المنصة"
                description="أرقام ورسوم بيانية تفاعلية تجمع نبض المساحة السورية — حركة الزوار وتوزّعهم حول العالم، الوعود والتقييمات، الألعاب، والأدلة المفتوحة."
                footer={
                    <div className="border-b border-border">
                        <div
                            {...tabs.tabListProps}
                            aria-label="أقسام الإحصاءات"
                            className="no-scrollbar -mb-px flex flex-nowrap items-center gap-0.5 overflow-x-auto sm:gap-2"
                        >
                            {STATS_TABS.map((tab) => {
                                const selected = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        {...tabs.tabProps(tab.id)}
                                        className={cn(
                                            'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5',
                                            selected
                                                ? 'border-primary text-foreground'
                                                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
                                        )}
                                    >
                                        {selected ? <Node size="xs" /> : null}
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                }
            />

            <PageBody className="pt-2 space-y-6">
                <div dir="rtl" className="flex flex-col gap-6">
                    {/* ===================================================== */}
                    {/* TAB 1: OVERVIEW                                       */}
                    {/* ===================================================== */}
                    {activeTab === 'overview' && (
                        <div {...tabs.panelProps('overview')} className="flex flex-col gap-6">
                            <KpiGrid
                                className="mb-0"
                                items={[
                                    analytics
                                        ? {
                                              label: (
                                                  <span className="inline-flex items-center gap-1.5">
                                                      <Globe2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                      زوار آخر 30 يوماً
                                                  </span>
                                              ),
                                              value: <StatNumber value={analytics.summary.users} compact />,
                                          }
                                        : {
                                              label: (
                                                  <span className="inline-flex items-center gap-1.5">
                                                      <Activity className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                      إجمالي التفاعلات
                                                  </span>
                                              ),
                                              value: <StatNumber value={overview.total_interactions} compact />,
                                          },
                                    {
                                        label: (
                                            <span className="inline-flex items-center gap-1.5">
                                                <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                أصوات التقييم والتير ليست
                                            </span>
                                        ),
                                        value: <StatNumber value={overview.total_votes} compact />,
                                    },
                                    {
                                        label: (
                                            <span className="inline-flex items-center gap-1.5">
                                                <PromisesIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                                وعود رسمية قيد المتابعة
                                            </span>
                                        ),
                                        value: <StatNumber value={overview.total_promises} compact />,
                                    },
                                    {
                                        label: (
                                            <span className="inline-flex items-center gap-1.5">
                                                <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                سجلات وبيانات مفتوحة
                                            </span>
                                        ),
                                        value: <StatNumber value={overview.total_civic_records} compact />,
                                    },
                                ]}
                            />

                            {/* Asymmetric Hero Row: Equal-height Trend + Promises Pulse */}
                            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
                                {analytics ? (
                                    <StatsSection
                                        className="h-full"
                                        icon={<Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />}
                                        title="حركة الزيارات (آخر 30 يوماً)"
                                        description={
                                            <>
                                                <StatNumber value={analytics.summary.pageviews} compact /> مشاهدة عبر{' '}
                                                {analytics.countries
                                                    ? formatArabicCount(
                                                          analytics.countries.total_countries,
                                                          COUNT_FORMS.country,
                                                      )
                                                    : 'أقسام المنصة'}
                                            </>
                                        }
                                        action={
                                            <button
                                                type="button"
                                                onClick={() => setActiveTab('analytics')}
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                            >
                                                <span>خريطة الزوار والتفاصيل</span>
                                                <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                        }
                                    >
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={220} />}>
                                                <VotingTrendAreaChart
                                                    data={analytics.daily_trend.map((d) => ({
                                                        day: d.day,
                                                        votes: d.pageviews,
                                                    }))}
                                                    caption="مشاهدات الصفحات اليومية خلال آخر 30 يوماً"
                                                    seriesLabel="مشاهدات الصفحات"
                                                    unitLabel="مشاهدة"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={220} />
                                        )}
                                    </StatsSection>
                                ) : (
                                    <StatsSection
                                        className="h-full"
                                        icon={<TierlistIcon className="h-5 w-5" aria-hidden="true" />}
                                        title="وتيرة التصويت في التير ليست"
                                        description={
                                            <>
                                                {formatArabicCount(civic.polls.total_votes, COUNT_FORMS.vote)} عبر{' '}
                                                {formatArabicCount(civic.polls.core_candidates, COUNT_FORMS.official)}
                                            </>
                                        }
                                        action={<ModuleDeepLink href="/tierlist/leaderboard" label="الترتيب" />}
                                    >
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={220} />}>
                                                <VotingTrendAreaChart
                                                    data={civic.polls.daily_trend}
                                                    caption="وتيرة التصويت اليومي في التير ليست"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={220} />
                                        )}
                                    </StatsSection>
                                )}

                                <StatsSection
                                    className="h-full"
                                    icon={<PromisesIcon className="h-5 w-5" aria-hidden="true" />}
                                    title="حالات الوعود"
                                    description={
                                        civic.promises.fulfillment_rate !== null ? (
                                            <>
                                                نسبة التحقق من المحسوم:{' '}
                                                <strong className="text-success">
                                                    <StatNumber value={civic.promises.fulfillment_rate} suffix="%" />
                                                </strong>
                                            </>
                                        ) : (
                                            'توزّع الوعود الرسمية المنشورة'
                                        )
                                    }
                                    action={<ModuleDeepLink href="/promises" label="الوعود" />}
                                >
                                    <StackedDistributionBar
                                        compact
                                        segments={promiseSegments}
                                        ariaLabel={`توزّع حالات الوعود المنشورة وعددها ${civic.promises.total}`}
                                    />
                                </StatsSection>
                            </div>

                            {/* Row 2: One signature Donut (Compass) + Scanned-only Gov Web Health */}
                            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                                <StatsSection
                                    icon={<CompassIcon className="h-5 w-5" aria-hidden="true" />}
                                    title="توزّع أنماط بوصلة سوريا"
                                    description="نتائج المشاركات المجهولة الهوية عبر الأنماط"
                                    action={<ModuleDeepLink href="/compass/stats" label="التفاصيل" />}
                                >
                                    {mounted ? (
                                        <Suspense fallback={<ChartFallback />}>
                                            <DonutBreakdownChart
                                                data={compassDonutData}
                                                centerValue={formatNumber(civic.compass.total, 0)}
                                                centerLabel="مشاركة"
                                                caption="توزّع أنماط بوصلة سوريا"
                                                emptyLabel="لا توجد مشاركات بوصلة بعد."
                                            />
                                        </Suspense>
                                    ) : (
                                        <ChartFallback />
                                    )}
                                </StatsSection>

                                <StatsSection
                                    icon={<GovWebIcon className="h-5 w-5" aria-hidden="true" />}
                                    title="مرصد المواقع الحكومية"
                                    description={
                                        <>
                                            تم فحص {formatArabicCount(govWebScannedCount, COUNT_FORMS.site)} من أصل{' '}
                                            {formatNumber(civic.gov_web.total, 0)}
                                            {civic.gov_web.unchecked > 0
                                                ? ` (${formatNumber(civic.gov_web.unchecked, 0)} بانتظار الفحص)`
                                                : ''}
                                        </>
                                    }
                                    action={<ModuleDeepLink href="/gov-web" label="المرصد" />}
                                >
                                    <MetricStrip
                                        items={[
                                            {
                                                label: 'متوسط جودة المواقع المفحوصة',
                                                value: <StatNumber value={civic.gov_web.average_score} suffix="/100" />,
                                                tone: 'primary',
                                            },
                                            {
                                                label: 'المواقع المرصودة إجمالاً',
                                                value: (
                                                    <StatNumber value={civic.gov_web.total} maximumFractionDigits={0} />
                                                ),
                                            },
                                        ]}
                                    />
                                    <StackedDistributionBar
                                        segments={govWebScannedSegments}
                                        emptyLabel="لم يُفحص أي موقع بعد."
                                        ariaLabel={`نتيجة فحص ${govWebScannedCount} موقعاً حكومياً`}
                                    />
                                </StatsSection>
                            </div>

                            {/* Row 3: Quizzes Pulse — gauges only for active quizzes, compact invites for zero-run ones */}
                            <StatsSection
                                icon={<GamesIcon className="h-5 w-5" aria-hidden="true" />}
                                title="نبض الاختبارات التفاعلية"
                                description="متوسط أداء الزوار في أمان، اختبار الأخبار الكاذبة، ووجوه الدولة"
                                action={
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('games')}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                    >
                                        <span>كل إحصاءات الألعاب</span>
                                        <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                }
                            >
                                <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
                                    {games.quizzes.aman.total_runs > 0 || games.quizzes.aman.total_answers > 0 ? (
                                        mounted ? (
                                            <Suspense fallback={<ChartFallback height={92} />}>
                                                <ScoreRingGauge
                                                    percentage={games.quizzes.aman.safe_rate ?? amanScorePct}
                                                    centerText={
                                                        games.quizzes.aman.safe_rate !== null
                                                            ? `${formatNumber(games.quizzes.aman.safe_rate, 0)}%`
                                                            : `${formatNumber(games.quizzes.aman.average_score, 1)}/8`
                                                    }
                                                    label="أمان — السلامة الرقمية"
                                                    sublabel={`${formatArabicCount(games.quizzes.aman.total_runs, COUNT_FORMS.round)} · ${formatArabicCount(games.quizzes.aman.total_answers, COUNT_FORMS.answer)}`}
                                                    color="hsl(var(--success))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={92} />
                                        )
                                    ) : (
                                        <div className="flex flex-col justify-between gap-2 border-s-2 border-border ps-3.5 py-1">
                                            <div>
                                                <p className="text-sm font-bold text-foreground">أمان — السلامة الرقمية</p>
                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    لا مشاركات مسجّلة بعد في هذه البيئة
                                                </p>
                                            </div>
                                            <ModuleDeepLink href="/aman" label="جرّب محاكي أمان" />
                                        </div>
                                    )}

                                    {games.quizzes.fakenews.total_runs > 0 || games.quizzes.fakenews.total_answers > 0 ? (
                                        mounted ? (
                                            <Suspense fallback={<ChartFallback height={92} />}>
                                                <ScoreRingGauge
                                                    percentage={games.quizzes.fakenews.accuracy_rate ?? fakenewsScorePct}
                                                    centerText={
                                                        games.quizzes.fakenews.accuracy_rate !== null
                                                            ? `${formatNumber(games.quizzes.fakenews.accuracy_rate, 0)}%`
                                                            : `${formatNumber(games.quizzes.fakenews.average_score, 1)}/12`
                                                    }
                                                    label="اختبار الأخبار الكاذبة"
                                                    sublabel={`${formatArabicCount(games.quizzes.fakenews.total_runs, COUNT_FORMS.round)} · ${formatArabicCount(games.quizzes.fakenews.total_answers, COUNT_FORMS.evaluation)}`}
                                                    color="hsl(var(--info))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={92} />
                                        )
                                    ) : (
                                        <div className="flex flex-col justify-between gap-2 border-s-2 border-border ps-3.5 py-1">
                                            <div>
                                                <p className="text-sm font-bold text-foreground">اختبار الأخبار الكاذبة</p>
                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    لا مشاركات مسجّلة بعد في هذه البيئة
                                                </p>
                                            </div>
                                            <ModuleDeepLink href="/aman/fakenews" label="خُض الاختبار" />
                                        </div>
                                    )}

                                    {games.quizzes.officials.total_runs > 0 || games.quizzes.officials.total_answers > 0 ? (
                                        mounted ? (
                                            <Suspense fallback={<ChartFallback height={92} />}>
                                                <ScoreRingGauge
                                                    percentage={games.quizzes.officials.average_percentage}
                                                    centerText={
                                                        games.quizzes.officials.average_percentage !== null
                                                            ? `${formatNumber(games.quizzes.officials.average_percentage, 0)}%`
                                                            : '—'
                                                    }
                                                    label="وجوه الدولة"
                                                    sublabel={`${formatArabicCount(games.quizzes.officials.total_runs, COUNT_FORMS.round)} · ${formatArabicCount(games.quizzes.officials.total_answers, COUNT_FORMS.answer)}`}
                                                    color="hsl(var(--primary))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={92} />
                                        )
                                    ) : (
                                        <div className="flex flex-col justify-between gap-2 border-s-2 border-border ps-3.5 py-1">
                                            <div>
                                                <p className="text-sm font-bold text-foreground">وجوه الدولة</p>
                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    لا مشاركات مسجّلة بعد في هذه البيئة
                                                </p>
                                            </div>
                                            <ModuleDeepLink href="/games/officials" label="ابدأ التحدي" />
                                        </div>
                                    )}
                                </div>
                            </StatsSection>
                        </div>
                    )}

                    {/* ===================================================== */}
                    {/* TAB 2: CIVIC ACCOUNTABILITY                           */}
                    {/* ===================================================== */}
                    {activeTab === 'civic' && (
                        <div {...tabs.panelProps('civic')} className="flex flex-col gap-6">
                            <KpiGrid
                                className="mb-0"
                                items={[
                                    {
                                        label: 'الوعود المنشورة',
                                        value: <StatNumber value={civic.promises.total} maximumFractionDigits={0} />,
                                    },
                                    {
                                        label: 'نسبة التحقق من المحسوم',
                                        value: <StatNumber value={civic.promises.fulfillment_rate} suffix="%" />,
                                        tone: 'success',
                                    },
                                    {
                                        label: 'أصوات تير ليست الحكومة',
                                        value: <StatNumber value={civic.polls.total_votes} compact />,
                                    },
                                    {
                                        label: 'المواقع الحكومية المرصودة',
                                        value: <StatNumber value={civic.gov_web.total} maximumFractionDigits={0} />,
                                    },
                                ]}
                            />

                            {/* Card 1: Promises Status & Sectors */}
                            <StatsSection
                                icon={<PromisesIcon className="h-5 w-5" aria-hidden="true" />}
                                title="عداد الوعود — الحالات والقطاعات"
                                description={`${formatNumber(civic.promises.updates, 0)} تحديثاً موثّقاً عبر ${formatNumber(civic.promises.speakers, 0)} متحدثاً`}
                                action={<ModuleDeepLink href="/promises" label="افتح عداد الوعود" />}
                            >
                                <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                                    <div className="space-y-3">
                                        <h3 className="text-sm font-bold text-foreground">توزّع حالات الوعود</h3>
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback />}>
                                                <DonutBreakdownChart
                                                    data={promiseDonutData}
                                                    centerValue={formatNumber(civic.promises.total, 0)}
                                                    centerLabel="وعد منشور"
                                                    caption="توزّع حالات الوعود"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback />
                                        )}
                                    </div>

                                    <div className="space-y-3">
                                        <h3 className="text-sm font-bold text-foreground">أكثر القطاعات وعوداً</h3>
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={230} />}>
                                                <HorizontalRankChart
                                                    data={civic.promises.top_sectors.map((s) => ({
                                                        key: s.id,
                                                        label: s.label,
                                                        value: s.count,
                                                    }))}
                                                    caption="أكثر القطاعات وعوداً"
                                                    valueLabel="الوعود"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={230} />
                                        )}
                                    </div>
                                </div>
                            </StatsSection>

                            {/* Card 2: Speakers & Public Trust (gracefully adapts when promise votes = 0) */}
                            <StatsSection
                                icon={<PromisesIcon className="h-5 w-5" aria-hidden="true" />}
                                title="المتحدثون وثقة الجمهور بتحقق الوعود"
                                description="أكثر المسؤولين وعوداً وتصويت الزوار على «هل سيتحقق الوعد؟»"
                                action={<ModuleDeepLink href="/promises" label="صوّت على الوعود" />}
                            >
                                <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                                    <div className="space-y-2">
                                        <h3 className="text-sm font-bold text-foreground">أكثر المسؤولين وعوداً</h3>
                                        <p className="text-xs text-muted-foreground">
                                            عدد الوعود المنشورة مع تفاصيل المتحقق والمتأخر عند التمرير
                                        </p>
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={190} />}>
                                                <HorizontalRankChart
                                                    data={civic.promises.top_speakers.map((s) => ({
                                                        key: s.id,
                                                        label: s.name,
                                                        value: s.total,
                                                        meta: `${s.fulfilled} تحقق · ${s.overdue} متأخر`,
                                                    }))}
                                                    caption="أكثر المسؤولين وعوداً"
                                                    valueLabel="عدد الوعود"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={190} />
                                        )}
                                    </div>

                                    <div className="space-y-2">
                                        <h3 className="text-sm font-bold text-foreground">
                                            المسؤولون الأكثر ثقةً بتحقق وعودهم
                                        </h3>
                                        <p className="text-xs text-muted-foreground">
                                            حسب نسبة تصويت الزوار بـ«سيتحقق» على وعود كل مسؤول
                                        </p>
                                        {civic.promises.most_trusted_speakers.length > 0 ? (
                                            mounted ? (
                                                <Suspense fallback={<ChartFallback height={190} />}>
                                                    <HorizontalRankChart
                                                        data={civic.promises.most_trusted_speakers.map((s) => ({
                                                            key: s.id,
                                                            label: s.name,
                                                            value: s.belief_rate,
                                                            meta: `${formatNumber(s.votes, 0)} صوت`,
                                                        }))}
                                                        caption="المسؤولون الأكثر ثقة بتحقق وعودهم"
                                                        valueLabel="نسبة التفاؤل"
                                                        valueSuffix="%"
                                                        maxDomain={100}
                                                        color="hsl(var(--success))"
                                                    />
                                                </Suspense>
                                            ) : (
                                                <ChartFallback height={190} />
                                            )
                                        ) : (
                                            <div className="flex flex-col items-start justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 p-5">
                                                <p className="text-xs leading-relaxed text-muted-foreground">
                                                    لم تُسجّل أصوات كافية على «هل سيتحقق الوعد؟» بعد. يظهر ترتيب الثقة هنا تلقائياً فور مشاركة الزوار.
                                                </p>
                                                <Button asChild variant="outline" size="sm">
                                                    <Link href="/promises">شارك بتوقّعك على الوعود</Link>
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {civic.promises.most_voted_promises.length > 0 ? (
                                    <div className="space-y-3 border-t border-border/60 pt-5">
                                        <h3 className="text-sm font-bold text-foreground">
                                            أكثر الوعود تفاعلاً وتصويتاً
                                        </h3>
                                        <ul className="divide-y divide-border/60">
                                            {civic.promises.most_voted_promises.map((p, i) => (
                                                <li
                                                    key={`${p.number ?? i}`}
                                                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                                                >
                                                    <div className="min-w-0">
                                                        {p.number !== null ? (
                                                            <Link
                                                                href={`/promises/${p.number}`}
                                                                className="font-semibold text-foreground hover:text-primary hover:underline"
                                                            >
                                                                {p.title}
                                                            </Link>
                                                        ) : (
                                                            <span className="font-semibold text-foreground">
                                                                {p.title}
                                                            </span>
                                                        )}
                                                        {p.speaker_name ? (
                                                            <p className="text-xs text-muted-foreground">
                                                                {p.speaker_name}
                                                            </p>
                                                        ) : null}
                                                    </div>
                                                    <div className="shrink-0 text-xs font-bold">
                                                        <span className="text-success">
                                                            <StatNumber value={p.belief_rate} suffix="%" /> تفاؤل
                                                        </span>
                                                        <span className="ms-2 font-normal text-muted-foreground">
                                                            ({formatArabicCount(p.votes, COUNT_FORMS.vote)})
                                                        </span>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ) : null}
                            </StatsSection>

                            {/* Card 3: Tierlist with SHARED maxDomain */}
                            <StatsSection
                                icon={<TierlistIcon className="h-5 w-5" aria-hidden="true" />}
                                title="تير ليست الحكومة والاستطلاعات"
                                description="وتيرة التصويت اليومي وأعلى وأدنى المسؤولين تقييماً على نفس المقياس"
                                action={<ModuleDeepLink href="/tierlist/leaderboard" label="الترتيب الكامل" />}
                            >
                                <div className="space-y-2">
                                    <h3 className="text-sm font-bold text-foreground">وتيرة التصويت اليومي</h3>
                                    {mounted ? (
                                        <Suspense fallback={<ChartFallback height={220} />}>
                                            <VotingTrendAreaChart
                                                data={civic.polls.daily_trend}
                                                caption="وتيرة التصويت اليومي"
                                            />
                                        </Suspense>
                                    ) : (
                                        <ChartFallback height={220} />
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-8 border-t border-border/60 pt-5 lg:grid-cols-2">
                                    <div className="space-y-2">
                                        <h3 className="text-sm font-bold text-foreground">الأعلى تقييماً</h3>
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={220} />}>
                                                <HorizontalRankChart
                                                    data={civic.polls.top_officials.map((o, idx) => ({
                                                        key: `top-${idx}`,
                                                        label: o.name,
                                                        value: o.avg,
                                                        meta: `${o.title ? `${o.title} · ` : ''}${formatNumber(o.votes, 0)} صوت`,
                                                    }))}
                                                    caption="المسؤولون الأعلى تقييماً في التير ليست"
                                                    valueLabel="متوسط التقييم"
                                                    maxDomain={tierlistSharedMax}
                                                    color="hsl(var(--primary))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={220} />
                                        )}
                                    </div>

                                    {civic.polls.bottom_officials.length > 0 ? (
                                        <div className="space-y-2">
                                            <h3 className="text-sm font-bold text-foreground">الأدنى تقييماً</h3>
                                            {mounted ? (
                                                <Suspense fallback={<ChartFallback height={180} />}>
                                                    <HorizontalRankChart
                                                        data={civic.polls.bottom_officials.map((o, idx) => ({
                                                            key: `bot-${idx}`,
                                                            label: o.name,
                                                            value: o.avg,
                                                            meta: `${o.title ? `${o.title} · ` : ''}${formatNumber(o.votes, 0)} صوت`,
                                                        }))}
                                                        caption="المسؤولون الأدنى تقييماً في التير ليست"
                                                        valueLabel="متوسط التقييم"
                                                        maxDomain={tierlistSharedMax}
                                                        color="hsl(var(--destructive))"
                                                    />
                                                </Suspense>
                                            ) : (
                                                <ChartFallback height={180} />
                                            )}
                                        </div>
                                    ) : null}
                                </div>
                            </StatsSection>

                            {/* Card 4: Institutions (Govt CVs & House 2026) */}
                            <StatsSection
                                icon={<HouseIcon className="h-5 w-5" aria-hidden="true" />}
                                title="المؤسسات والمناصب الرسمية"
                                description="توزيع المسؤولين الموثّقين حسب المستوى الوظيفي وتوزّع مقاعد مجلس الشعب 2026 على المحافظات"
                                action={
                                    <div className="flex items-center gap-4">
                                        <ModuleDeepLink href="/govtcvs" label="السير الذاتية" />
                                        <ModuleDeepLink href="/house" label="مجلس الشعب" />
                                    </div>
                                }
                            >
                                <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                                    <div className="space-y-2">
                                        <h3 className="text-sm font-bold text-foreground">
                                            المسؤولون حسب المستوى الوظيفي
                                        </h3>
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={230} />}>
                                                <HorizontalRankChart
                                                    data={civic.representation.officials.by_tier.map((t) => ({
                                                        key: t.key,
                                                        label: OFFICIAL_TIER_LABELS[t.key] ?? t.key,
                                                        value: t.count,
                                                    }))}
                                                    caption="توزيع المسؤولين حسب المستوى الوظيفي"
                                                    valueLabel="المسؤولون"
                                                    color="hsl(var(--info))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={230} />
                                        )}
                                    </div>

                                    <div className="space-y-2">
                                        <h3 className="text-sm font-bold text-foreground">
                                            أكثر المحافظات تمثيلاً في مجلس الشعب 2026
                                        </h3>
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={230} />}>
                                                <HorizontalRankChart
                                                    data={(civic.representation.house.top_governorates ?? []).map((g) => ({
                                                        key: g.name,
                                                        label: g.name,
                                                        value: g.count,
                                                    }))}
                                                    caption="توزيع مقاعد مجلس الشعب 2026 على المحافظات"
                                                    valueLabel="المقاعد"
                                                    color="hsl(var(--primary))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={230} />
                                        )}
                                    </div>
                                </div>
                            </StatsSection>
                        </div>
                    )}

                    {/* ===================================================== */}
                    {/* TAB 3: GAMES & QUIZZES                                */}
                    {/* ===================================================== */}
                    {activeTab === 'games' && (
                        <div {...tabs.panelProps('games')} className="flex flex-col gap-6">
                            <KpiGrid
                                className="mb-0"
                                items={[
                                    {
                                        label: 'جولات الاختبارات',
                                        value: <StatNumber value={games.quizzes.total_runs} maximumFractionDigits={0} />,
                                    },
                                    {
                                        label: 'مباريات جماعية',
                                        value: (
                                            <StatNumber
                                                value={games.multiplayer.total_games}
                                                maximumFractionDigits={0}
                                            />
                                        ),
                                    },
                                    {
                                        label: 'متوسط أمان (من 8)',
                                        value: <StatNumber value={games.quizzes.aman.average_score} />,
                                    },
                                    {
                                        label: 'متوسط الأخبار الكاذبة (من 12)',
                                        value: <StatNumber value={games.quizzes.fakenews.average_score} />,
                                    },
                                ]}
                            />

                            <StatsSection
                                icon={<AmanIcon className="h-5 w-5" aria-hidden="true" />}
                                title="أداء الجمهور في الاختبارات التفاعلية"
                                description="متوسط النتائج ونسب الدقة وأصعب التحديات عبر أمان والأخبار الكاذبة ووجوه الدولة"
                                action={
                                    <div className="flex items-center gap-4">
                                        <ModuleDeepLink href="/aman" label="أمان" />
                                        <ModuleDeepLink href="/aman/fakenews" label="الأخبار الكاذبة" />
                                        <ModuleDeepLink href="/games/officials" label="وجوه الدولة" />
                                    </div>
                                }
                            >
                                <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
                                    <div className="space-y-4">
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={96} />}>
                                                <ScoreRingGauge
                                                    percentage={games.quizzes.aman.safe_rate ?? amanScorePct}
                                                    centerText={
                                                        games.quizzes.aman.safe_rate !== null
                                                            ? `${formatNumber(games.quizzes.aman.safe_rate, 0)}%`
                                                            : games.quizzes.aman.average_score !== null
                                                              ? `${formatNumber(games.quizzes.aman.average_score, 1)}/8`
                                                              : '—'
                                                    }
                                                    label="أمان — السلامة الرقمية"
                                                    sublabel={
                                                        games.quizzes.aman.total_runs > 0
                                                            ? `${formatArabicCount(games.quizzes.aman.total_runs, COUNT_FORMS.round)} · متوسط ${formatNumber(games.quizzes.aman.average_score, 1)}/8`
                                                            : 'لا مشاركات مسجّلة بعد'
                                                    }
                                                    color="hsl(var(--success))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={96} />
                                        )}
                                        {games.quizzes.aman.hardest_trap ? (
                                            <div className="border-s-2 border-warning ps-3 text-xs">
                                                <p className="font-bold text-warning">أصعب فخ رقمي</p>
                                                <p className="mt-0.5 text-foreground">
                                                    «{games.quizzes.aman.hardest_trap.title}»
                                                </p>
                                                <p className="mt-0.5 text-muted-foreground">
                                                    وقع فيه{' '}
                                                    <StatNumber
                                                        value={games.quizzes.aman.hardest_trap.trap_rate}
                                                        suffix="%"
                                                    />
                                                </p>
                                            </div>
                                        ) : null}
                                    </div>

                                    <div className="space-y-4">
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={96} />}>
                                                <ScoreRingGauge
                                                    percentage={games.quizzes.fakenews.accuracy_rate ?? fakenewsScorePct}
                                                    centerText={
                                                        games.quizzes.fakenews.accuracy_rate !== null
                                                            ? `${formatNumber(games.quizzes.fakenews.accuracy_rate, 0)}%`
                                                            : games.quizzes.fakenews.average_score !== null
                                                              ? `${formatNumber(games.quizzes.fakenews.average_score, 1)}/12`
                                                              : '—'
                                                    }
                                                    label="اختبار الأخبار الكاذبة"
                                                    sublabel={
                                                        games.quizzes.fakenews.total_runs > 0 ||
                                                        games.quizzes.fakenews.total_answers > 0
                                                            ? `${formatArabicCount(games.quizzes.fakenews.total_runs, COUNT_FORMS.round)} · ${formatArabicCount(games.quizzes.fakenews.total_answers, COUNT_FORMS.evaluation)}`
                                                            : 'لا مشاركات مسجّلة بعد'
                                                    }
                                                    color="hsl(var(--info))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={96} />
                                        )}
                                        {games.quizzes.fakenews.trickiest_claim ? (
                                            <div className="border-s-2 border-destructive ps-3 text-xs">
                                                <p className="font-bold text-destructive">أكثر خبر خدع المشاركين</p>
                                                <p className="mt-0.5 leading-relaxed text-foreground">
                                                    «{games.quizzes.fakenews.trickiest_claim.text}»
                                                </p>
                                                <p className="mt-0.5 text-muted-foreground">
                                                    أخطأ فيه{' '}
                                                    <StatNumber
                                                        value={games.quizzes.fakenews.trickiest_claim.wrong_rate}
                                                        suffix="%"
                                                    />{' '}
                                                    (الحقيقة:{' '}
                                                    {games.quizzes.fakenews.trickiest_claim.is_true ? 'مؤكد' : 'مضلّل'})
                                                </p>
                                            </div>
                                        ) : null}
                                    </div>

                                    <div className="space-y-4">
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={96} />}>
                                                <ScoreRingGauge
                                                    percentage={games.quizzes.officials.average_percentage}
                                                    centerText={
                                                        games.quizzes.officials.average_percentage !== null
                                                            ? `${formatNumber(games.quizzes.officials.average_percentage, 0)}%`
                                                            : '—'
                                                    }
                                                    label="وجوه الدولة"
                                                    sublabel={
                                                        games.quizzes.officials.total_runs > 0
                                                            ? `${formatArabicCount(games.quizzes.officials.total_runs, COUNT_FORMS.round)} · ${formatArabicCount(games.quizzes.officials.total_answers, COUNT_FORMS.answer)}`
                                                            : 'لا مشاركات مسجّلة بعد'
                                                    }
                                                    color="hsl(var(--primary))"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={96} />
                                        )}
                                        {games.quizzes.officials.most_recognized ? (
                                            <div className="border-s-2 border-success ps-3 text-xs">
                                                <p className="font-bold text-success">الأسهل تعرّفاً</p>
                                                <p className="mt-0.5 text-foreground">
                                                    {games.quizzes.officials.most_recognized.name} (
                                                    <StatNumber
                                                        value={games.quizzes.officials.most_recognized.accuracy}
                                                        suffix="%"
                                                    />
                                                    )
                                                </p>
                                            </div>
                                        ) : null}
                                    </div>
                                </div>

                                {games.quizzes.officials.rounds.some((r) => r.answers > 0) && mounted ? (
                                    <div className="border-t border-border/60 pt-5">
                                        <h3 className="mb-2 text-sm font-bold text-foreground">
                                            دقة الإجابات في جولات «وجوه الدولة»
                                        </h3>
                                        <Suspense fallback={<ChartFallback height={200} />}>
                                            <CategoryColumnChart
                                                data={games.quizzes.officials.rounds
                                                    .filter((r) => r.answers > 0)
                                                    .map((r) => ({
                                                        key: r.key,
                                                        label: OFFICIALS_ROUND_LABELS[r.key] ?? r.key,
                                                        value: r.average_percentage ?? 0,
                                                    }))}
                                                caption="نسبة الدقة في كل جولة من وجوه الدولة"
                                                valueLabel="الدقة"
                                                valueSuffix="%"
                                                height={200}
                                            />
                                        </Suspense>
                                    </div>
                                ) : null}
                            </StatsSection>

                            <div className="space-y-4">
                                <SectionHeading
                                    description={`${formatArabicCount(games.multiplayer.total_games, COUNT_FORMS.match)} إجمالاً${games.multiplayer.active_now > 0 ? ` — ${formatNumber(games.multiplayer.active_now, 0)} نشطة حالياً` : ''}`}
                                    action={<ModuleDeepLink href="/games" label="مركز الألعاب" />}
                                >
                                    الألعاب الجماعية واللوحية
                                </SectionHeading>
                                <CardGrid columns={4}>
                                    {multiplayerRows.map(({ key, label, href, hasLeaderboard, Icon, data }) => (
                                        <Link
                                            key={key}
                                            href={href}
                                            className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2">
                                                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                                                    <span className="text-sm font-bold text-foreground">{label}</span>
                                                </span>
                                                {data.active > 0 ? (
                                                    <Badge variant="secondary" className="text-[11px]">
                                                        <StatNumber value={data.active} maximumFractionDigits={0} /> نشطة
                                                    </Badge>
                                                ) : hasLeaderboard ? (
                                                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary">
                                                        <span>المتصدرون</span>
                                                        <ArrowUpLeft className="h-3 w-3" aria-hidden="true" />
                                                    </span>
                                                ) : null}
                                            </div>
                                            <div className="mt-3 flex items-baseline justify-between text-xs text-muted-foreground">
                                                <span>
                                                    الإجمالي:{' '}
                                                    <strong className="text-foreground">
                                                        <StatNumber value={data.total} maximumFractionDigits={0} />
                                                    </strong>
                                                </span>
                                                <span>
                                                    مكتملة:{' '}
                                                    <strong className="text-foreground">
                                                        <StatNumber value={data.finished} maximumFractionDigits={0} />
                                                    </strong>
                                                </span>
                                            </div>
                                        </Link>
                                    ))}
                                </CardGrid>
                            </div>
                        </div>
                    )}

                    {/* ===================================================== */}
                    {/* TAB 4: DIRECTORIES & COMMUNITY                        */}
                    {/* ===================================================== */}
                    {activeTab === 'community' && (
                        <div {...tabs.panelProps('community')} className="flex flex-col gap-6">
                            <KpiGrid
                                className="mb-0"
                                items={[
                                    {
                                        label: 'سجلات الأدلة المفتوحة',
                                        value: <StatNumber value={community.directories_total} compact />,
                                    },
                                    {
                                        label: 'خطوط المواصلات',
                                        value: <StatNumber value={community.transit.routes} maximumFractionDigits={0} />,
                                    },
                                    {
                                        label: 'مواقف النقل العام',
                                        value: <StatNumber value={community.transit.stops} maximumFractionDigits={0} />,
                                    },
                                    {
                                        label: 'أماكن مشوار المعتمدة',
                                        value: <StatNumber value={community.mishwar.places} maximumFractionDigits={0} />,
                                    },
                                ]}
                            />

                            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                                <StatsSection
                                    icon={<TransitIcon className="h-5 w-5" aria-hidden="true" />}
                                    title="خريطة المواصلات"
                                    description="أكثر المدن تغطيةً بخطوط النقل العام"
                                    action={<ModuleDeepLink href="/transit" label="افتح الخريطة" />}
                                >
                                    {mounted ? (
                                        <Suspense fallback={<ChartFallback height={220} />}>
                                            <HorizontalRankChart
                                                data={community.transit.top_cities.map((c) => ({
                                                    key: c.id,
                                                    label: c.name,
                                                    value: c.routes,
                                                }))}
                                                caption="أكثر المدن تغطية بخطوط المواصلات"
                                                valueLabel="خطوط"
                                            />
                                        </Suspense>
                                    ) : (
                                        <ChartFallback height={220} />
                                    )}
                                </StatsSection>

                                <StatsSection
                                    icon={<MishwarIcon className="h-5 w-5" aria-hidden="true" />}
                                    title="مشوار — الأماكن الأكثر حفظاً"
                                    description={`${formatNumber(community.mishwar.photos, 0)} صورة و${formatNumber(community.mishwar.saves, 0)} مرة حفظ`}
                                    action={<ModuleDeepLink href="/mishwar" label="استكشف مشوار" />}
                                >
                                    <RankedBarList
                                        barClass="bg-info"
                                        items={community.mishwar.top_places.map((p) => ({
                                            key: String(p.id),
                                            label: p.name,
                                            sublabel: PLACE_CATEGORY_LABELS[p.category] ?? p.category,
                                            href: `/mishwar/${p.id}`,
                                            value: p.saves,
                                            displayValue: (
                                                <span>
                                                    <StatNumber value={p.saves} maximumFractionDigits={0} /> حفظ
                                                </span>
                                            ),
                                        }))}
                                        emptyLabel="لا توجد أماكن محفوظة بعد."
                                    />
                                </StatsSection>
                            </div>

                            {(community.recipes.approved > 0 || community.recipes.meal_plans > 0) && (
                                <StatsSection
                                    icon={<RecipesIcon className="h-5 w-5" aria-hidden="true" />}
                                    title="وصفاتنا"
                                    description="موسوعة المطبخ السوري بمساهمة المجتمع"
                                    action={<ModuleDeepLink href="/recipes" label="تصفّح الوصفات" />}
                                >
                                    <MetricStrip
                                        items={[
                                            {
                                                label: 'وصفات معتمدة',
                                                value: (
                                                    <StatNumber
                                                        value={community.recipes.approved}
                                                        maximumFractionDigits={0}
                                                    />
                                                ),
                                            },
                                            {
                                                label: 'خطط وجبات',
                                                value: (
                                                    <StatNumber
                                                        value={community.recipes.meal_plans}
                                                        maximumFractionDigits={0}
                                                    />
                                                ),
                                            },
                                        ]}
                                    />
                                </StatsSection>
                            )}

                            <div className="space-y-4">
                                <SectionHeading
                                    description={`إجمالي ${formatArabicCount(community.directories_total, COUNT_FORMS.record)} عبر ${formatArabicCount(community.directories.length, COUNT_FORMS.directory)}`}
                                >
                                    فهرس الأدلة والمراجع المفتوحة
                                </SectionHeading>
                                <CardGrid columns={3}>
                                    {community.directories.map((dir) => {
                                        const Icon = DIRECTORY_ICONS[dir.key] ?? Globe2;
                                        return (
                                            <Link
                                                key={dir.key}
                                                href={dir.href}
                                                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                <span className="flex min-w-0 items-center gap-2.5">
                                                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                                                    <span className="truncate text-sm font-semibold text-foreground">
                                                        {dir.label}
                                                    </span>
                                                </span>
                                                <span className="shrink-0 font-display text-lg font-extrabold text-primary">
                                                    <StatNumber value={dir.count} maximumFractionDigits={0} />
                                                </span>
                                            </Link>
                                        );
                                    })}
                                </CardGrid>
                            </div>
                        </div>
                    )}

                    {/* ===================================================== */}
                    {/* TAB 5: ANALYTICS & WORLD MAP                          */}
                    {/* ===================================================== */}
                    {activeTab === 'analytics' && (
                        <div {...tabs.panelProps('analytics')} className="flex flex-col gap-6">
                            {analytics ? (
                                <>
                                    <KpiGrid
                                        className="mb-0"
                                        items={[
                                            {
                                                label: 'مشاهدات الصفحات (30 يوماً)',
                                                value: <StatNumber value={analytics.summary.pageviews} compact />,
                                            },
                                            {
                                                label: 'الجلسات',
                                                value: <StatNumber value={analytics.summary.sessions} compact />,
                                            },
                                            {
                                                label: 'الزوار النشطون',
                                                value: <StatNumber value={analytics.summary.users} compact />,
                                            },
                                            {
                                                label: 'معدل التفاعل',
                                                value: (
                                                    <StatNumber
                                                        value={analytics.summary.engagement_rate}
                                                        suffix="%"
                                                    />
                                                ),
                                                tone: 'success',
                                            },
                                        ]}
                                    />

                                    {/* World Map Hero */}
                                    {analytics.countries && analytics.countries.items.length > 0 ? (
                                        <StatsSection
                                            icon={<Globe2 className="h-5 w-5 text-primary" aria-hidden="true" />}
                                            title="خريطة زوار المساحة السورية"
                                            description={`توزّع الزوار النشطين خلال آخر 30 يوماً عبر ${formatArabicCount(analytics.countries.total_countries, COUNT_FORMS.country)}`}
                                            action={
                                                <Button asChild variant="outline" size="sm" className="gap-1.5">
                                                    <a
                                                        href={ANALYTICS_REPORT_URL}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                                        <span>Looker Studio</span>
                                                    </a>
                                                </Button>
                                            }
                                        >
                                            {mounted ? (
                                                <Suspense fallback={<ChartFallback height={340} />}>
                                                    <VisitorsWorldMap countries={analytics.countries} />
                                                </Suspense>
                                            ) : (
                                                <ChartFallback height={340} />
                                            )}
                                        </StatsSection>
                                    ) : null}

                                    {/* 30-day Pageviews Trend */}
                                    <StatsSection
                                        icon={<Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />}
                                        title="مشاهدات الصفحات اليومية"
                                        description="حركة التصفّح اليومية خلال آخر 30 يوماً (Google Analytics 4)"
                                    >
                                        {mounted ? (
                                            <Suspense fallback={<ChartFallback height={220} />}>
                                                <VotingTrendAreaChart
                                                    data={analytics.daily_trend.map((d) => ({
                                                        day: d.day,
                                                        votes: d.pageviews,
                                                    }))}
                                                    caption="مشاهدات الصفحات اليومية خلال آخر 30 يوماً"
                                                    seriesLabel="مشاهدات الصفحات"
                                                    unitLabel="مشاهدة"
                                                />
                                            </Suspense>
                                        ) : (
                                            <ChartFallback height={220} />
                                        )}
                                    </StatsSection>

                                    {/* Balanced Asymmetric Split: Clickable Modules + Compact Devices & Events */}
                                    <SplitLayout
                                        aside={
                                            <>
                                                <StatsSection
                                                    icon={<Activity className="h-5 w-5 text-primary" aria-hidden="true" />}
                                                    title="توزيع الأجهزة"
                                                    description="الزوار النشطون حسب نوع الجهاز"
                                                >
                                                    <StackedDistributionBar
                                                        compact
                                                        segments={deviceSegments}
                                                        ariaLabel="توزيع الزوار النشطين حسب نوع الجهاز"
                                                    />
                                                </StatsSection>

                                                {analytics.events.length > 0 ? (
                                                    <StatsSection
                                                        icon={
                                                            <Sparkles
                                                                className="h-5 w-5 text-primary"
                                                                aria-hidden="true"
                                                            />
                                                        }
                                                        title="أبرز التفاعلات العامة"
                                                        description="أحداث مجمّعة (Zero-PII)"
                                                    >
                                                        <RankedBarList
                                                            barClass="bg-info"
                                                            logScale
                                                            items={analytics.events.slice(0, 8).map((ev) => ({
                                                                key: ev.key,
                                                                label: ev.label,
                                                                value: ev.count,
                                                            }))}
                                                        />
                                                    </StatsSection>
                                                ) : null}
                                            </>
                                        }
                                    >
                                        <StatsSection
                                            icon={<BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />}
                                            title="أكثر الأقسام زيارةً"
                                            description="توزيع مشاهدات الصفحات العامة على أقسام المنصة (بمقياس نسبي يبرز الفروق دون طمس الأقسام)"
                                        >
                                            <RankedBarList
                                                logScale
                                                items={analytics.top_modules.map((m) => ({
                                                    key: m.path,
                                                    label: m.label,
                                                    href: m.path,
                                                    value: m.views,
                                                    share: Math.round((m.views / totalModuleViews) * 1000) / 10,
                                                }))}
                                            />
                                        </StatsSection>
                                    </SplitLayout>
                                </>
                            ) : (
                                <StatsSection
                                    icon={<Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />}
                                    title="تقرير الزيارات التفاعلي (Google Analytics)"
                                    description="بيانات مباشرة ومحدّثة تعكس حركة الزوار والصفحات الأكثر استخداماً عبر أدوات المنصة"
                                    action={
                                        <Button asChild variant="outline" size="sm" className="gap-1.5">
                                            <a href={ANALYTICS_REPORT_URL} target="_blank" rel="noopener noreferrer">
                                                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                                <span>فتح في نافذة جديدة</span>
                                            </a>
                                        </Button>
                                    }
                                >
                                    <div className="relative w-full overflow-hidden rounded-xl border border-border bg-card">
                                        <iframe
                                            src={ANALYTICS_REPORT_URL}
                                            width="100%"
                                            height="750"
                                            style={{ border: 0 }}
                                            loading="lazy"
                                            referrerPolicy="no-referrer-when-downgrade"
                                            allowFullScreen
                                            sandbox="allow-storage-access-by-user-activation allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                                            className="min-h-[600px] w-full md:min-h-[750px]"
                                            title="تقرير إحصاءات الزيارات في المساحة السورية"
                                        />
                                    </div>
                                </StatsSection>
                            )}

                            {/* Privacy transparency folded cleanly in Accordion (AccordionItem owns its own single card border) */}
                            <Accordion type="single">
                                <AccordionItem value="telemetry">
                                    <AccordionTrigger className="px-5 py-4 text-sm font-bold hover:no-underline">
                                        <span className="inline-flex items-center gap-2">
                                            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                                            <span>الشفافية التحليلية: ما نقيسه وما لا نجمعه أبداً</span>
                                        </span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-4 px-5 pb-5">
                                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                                            {PUBLIC_TELEMETRY_EVENTS.map((item) => (
                                                <div
                                                    key={item.category}
                                                    className="space-y-1 border-s-2 border-primary/50 ps-4"
                                                >
                                                    <h3 className="text-sm font-bold text-foreground">
                                                        {item.category}
                                                    </h3>
                                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                                        {item.examples}
                                                    </p>
                                                    <p className="text-xs font-medium text-primary">{item.privacy}</p>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="pt-1">
                                            <ModuleDeepLink href="/privacy" label="اطّلع على سياسة الخصوصية الكاملة" />
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>
                            </Accordion>
                        </div>
                    )}

                    {/* Subtle footer metadata strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            <span>
                                أرقام مجمّعة ومجهولة الهوية · لقطة المنصة مخزّنة مؤقتاً (5 دقائق)
                                {analytics ? ' وبيانات الزيارات (6 ساعات)' : ''}
                            </span>
                        </span>
                        <span>
                            {activeTab === 'analytics' && analytics ? (
                                <>
                                    تحديث الزيارات:{' '}
                                    <span className="font-medium text-foreground tabular-nums">
                                        {formatSnapshotDate(analytics.synced_at)}
                                    </span>
                                </>
                            ) : (
                                <>
                                    تاريخ اللقطة:{' '}
                                    <span className="font-medium text-foreground tabular-nums">
                                        {formatSnapshotDate(stats.generated_at)}
                                    </span>
                                </>
                            )}
                        </span>
                    </div>
                </div>
            </PageBody>
        </MainLayout>
    );
}
