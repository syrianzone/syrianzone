import { useEffect, useMemo, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Award,
    Calendar,
    CalendarDays,
    Clock,
    ExternalLink,
    FolderGit2,
    Globe,
    Medal,
    Search,
    Trophy,
    Users,
    X,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import SmartFilterSearch from '@/Components/SmartFilterSearch';
import { PageBody, PageHeader } from '@/Components/layout';
import { Avatar, AvatarFallback, AvatarImage } from '@/Components/ui/avatar';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { Input } from '@/Components/ui/input';
import { normalizeArabic } from '@/Lib/arabic';
import type { SmartFilterFacet, SmartFilterValue } from '@/Lib/smartFilterSearch';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import {
    formatCodexDate,
    formatCodexNumber,
    sumProjectContributions,
    type DeveloperMetricKey,
} from '@/Domain/codex/data';
import type {
    CodexDeveloperProjectRef,
    CodexExploreProps,
} from '@/Domain/codex/types';
import { CodexSubNav } from './_components/CodexSubNav';

type ExploreScope = 'codex' | 'github';
type PeriodKey = 'total' | 'yearly' | 'monthly' | 'recent';

interface DisplayContributor {
    username: string;
    display_name: string | null;
    avatar_url: string;
    github_url: string;
    score: number | null;
    projects: CodexDeveloperProjectRef[];
}

const EMPTY_FILTER: SmartFilterValue = { search: '', filters: {}, sort: '' };

function readInitialFilterValue(params: URLSearchParams): SmartFilterValue {
    const search = params.get('q') ?? '';
    const rawProjects = params.get('project');
    const projects = rawProjects
        ? rawProjects
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
        : [];
    const filters: Record<string, string[]> = {};
    if (projects.length > 0) {
        filters.project = projects;
    }
    return { search, filters, sort: '' };
}

function RankIcon({ rank }: { rank: number }) {
    if (rank === 1) return <Trophy className="h-5 w-5 text-warning" aria-hidden="true" />;
    if (rank === 2) return <Medal className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
    if (rank === 3) return <Award className="h-5 w-5 text-primary" aria-hidden="true" />;
    return null;
}

function PodiumCard({
    contributor,
    rank,
    periodLabel,
}: {
    contributor: DisplayContributor;
    rank: number;
    periodLabel: string;
}) {
    const isFirst = rank === 1;
    return (
        <Card
            className={cn(
                'flex h-full flex-col bg-card',
                isFirst ? 'border-primary/50 shadow-sm' : 'border-border/70',
            )}
        >
            <CardContent className="flex flex-1 flex-col justify-between gap-4 p-5 text-center">
                <div className="space-y-3">
                    <div className="flex items-center justify-center gap-1.5">
                        <RankIcon rank={rank} />
                        <Badge variant={isFirst ? 'default' : 'secondary'} className="text-xs tabular-nums">
                            المركز {rank}
                        </Badge>
                    </div>

                    <Avatar
                        className={cn(
                            'mx-auto border-2',
                            isFirst ? 'h-20 w-20 border-primary' : 'h-16 w-16 border-border',
                        )}
                    >
                        <AvatarImage src={contributor.avatar_url} alt="" />
                        <AvatarFallback aria-hidden="true" className="text-lg font-bold">
                            {contributor.username.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0">
                        <h3
                            className="truncate text-base font-extrabold text-foreground"
                            dir={contributor.display_name ? 'auto' : 'ltr'}
                        >
                            {contributor.display_name ?? contributor.username}
                        </h3>
                        {contributor.display_name && (
                            <p dir="ltr" className="truncate text-xs text-muted-foreground">
                                @{contributor.username}
                            </p>
                        )}
                    </div>

                    <div>
                        <div className="text-2xl font-extrabold tabular-nums text-primary">
                            {contributor.score === null ? '—' : formatCodexNumber(contributor.score)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                            مساهمة ({periodLabel})
                        </div>
                    </div>

                    {contributor.projects.length > 0 && (
                        <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                            {contributor.projects.slice(0, 2).map((p) => (
                                <Link
                                    key={p.slug}
                                    href={`/codex/projects/${p.slug}`}
                                    className="inline-flex min-h-6 items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2.5 py-1 text-xs text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                >
                                    <FolderGit2 className="h-3 w-3 text-primary" aria-hidden="true" />
                                    <span>{p.name_ar}</span>
                                    {p.commits > 0 && (
                                        <span className="tabular-nums text-muted-foreground">
                                            ({formatCodexNumber(p.commits)})
                                        </span>
                                    )}
                                </Link>
                            ))}
                        </div>
                    )}
                </div>

                <Button asChild size="sm" variant="outline" className="w-full">
                    <a
                        href={contributor.github_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`ملف ${contributor.username} على GitHub`}
                    >
                        GitHub
                        <ExternalLink className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                </Button>
            </CardContent>
        </Card>
    );
}

export default function CodexExplore({
    developers,
    github_contributors = [],
    stats,
    synced_at,
    github_synced_at,
}: CodexExploreProps) {
    const { url: pageUrl } = usePage();
    const [initialParams] = useState(() => new URL(pageUrl, 'https://syrian.zone').searchParams);
    const [scope, setScope] = useState<ExploreScope>(
        initialParams.get('scope') === 'github' && !initialParams.get('project') ? 'github' : 'codex',
    );
    const [period, setPeriod] = useState<PeriodKey>('total');
    const [filterValue, setFilterValue] = useState(() => readInitialFilterValue(initialParams));

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams();
        if (scope === 'github') {
            params.set('scope', 'github');
        } else {
            const selectedProjects = filterValue.filters.project ?? [];
            if (selectedProjects.length > 0) {
                params.set('project', selectedProjects.join(','));
            }
        }
        if (filterValue.search.trim()) {
            params.set('q', filterValue.search.trim());
        }
        const qs = params.toString();
        const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (nextUrl !== currentUrl) {
            router.replace({ url: nextUrl, preserveState: true, preserveScroll: true });
        }
    }, [scope, filterValue]);

    const syncedLabel = formatCodexDate(synced_at);
    const githubSyncedLabel = formatCodexDate(github_synced_at ?? null);
    const activeSyncedLabel = scope === 'codex' ? syncedLabel : githubSyncedLabel;
    const hasGithubScope = github_contributors.length > 0;

    const periods: readonly { key: PeriodKey; label: string; icon: typeof Users }[] = useMemo(
        () => [
            { key: 'total', label: 'الإجمالي', icon: Users },
            { key: 'yearly', label: scope === 'codex' ? 'آخر سنة' : 'هذا العام', icon: Calendar },
            { key: 'monthly', label: scope === 'codex' ? 'آخر شهر' : 'هذا الشهر', icon: CalendarDays },
            {
                key: 'recent',
                label: scope === 'codex' ? 'آخر أسبوع' : 'اليوم',
                icon: Clock,
            },
        ],
        [scope],
    );

    const activePeriodLabel =
        periods.find((p) => p.key === period)?.label ?? 'الإجمالي';

    const { tabListProps, tabProps, panelProps } = useTabList<PeriodKey>({
        ids: ['total', 'yearly', 'monthly', 'recent'],
        active: period,
        onChange: setPeriod,
    });

    const projectFacetOptions = useMemo(() => {
        const bySlug = new Map<string, { label: string; count: number }>();
        for (const dev of developers) {
            const seenInDev = new Set<string>();
            for (const p of dev.projects) {
                if (seenInDev.has(p.slug)) continue;
                seenInDev.add(p.slug);
                const prev = bySlug.get(p.slug);
                if (prev) {
                    prev.count += 1;
                } else {
                    bySlug.set(p.slug, { label: p.name_ar, count: 1 });
                }
            }
        }
        return [...bySlug.entries()]
            .sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label, 'ar'))
            .map(([value, info]) => ({
                value,
                label: info.label,
                count: info.count,
            }));
    }, [developers]);

    const facets = useMemo<SmartFilterFacet[]>(() => {
        if (scope !== 'codex' || projectFacetOptions.length === 0) {
            return [];
        }
        return [
            {
                key: 'project',
                label: 'المشروع',
                aliases: ['مشاريع', 'مستودع'],
                selectionMode: 'multiple',
                options: projectFacetOptions,
            },
        ];
    }, [scope, projectFacetOptions]);

    const handleScopeChange = (nextScope: ExploreScope) => {
        setScope(nextScope);
        setFilterValue(EMPTY_FILTER);
    };

    const selectedProjectSlugs = filterValue.filters.project ?? [];
    const hasSearchOrFilter =
        filterValue.search.trim().length > 0 || selectedProjectSlugs.length > 0;

    const filtered: DisplayContributor[] = useMemo(() => {
        const normalizedQuery = normalizeArabic(filterValue.search);
        let items: DisplayContributor[];

        if (scope === 'codex') {
            const metricKey: DeveloperMetricKey =
                period === 'yearly'
                    ? 'yearly_contributions'
                    : period === 'monthly'
                      ? 'monthly_contributions'
                      : period === 'recent'
                        ? 'weekly_contributions'
                        : 'total_contributions';

            const selectedSet = new Set(selectedProjectSlugs);

            items = developers
                .filter((dev) => {
                    if (selectedSet.size > 0 && !dev.projects.some((p) => selectedSet.has(p.slug))) {
                        return false;
                    }
                    if (!normalizedQuery) return true;
                    const haystack = normalizeArabic(
                        [
                            dev.username,
                            dev.display_name ?? '',
                            ...dev.projects.map((p) => p.name_ar),
                        ].join(' '),
                    );
                    return haystack.includes(normalizedQuery);
                })
                .map((dev) => {
                    const matchedProjects =
                        selectedSet.size > 0
                            ? dev.projects.filter((p) => selectedSet.has(p.slug))
                            : dev.projects;
                    const score =
                        selectedSet.size > 0
                            ? sumProjectContributions(matchedProjects, metricKey)
                            : dev[metricKey];

                    return {
                        username: dev.username,
                        display_name: dev.display_name,
                        avatar_url: dev.avatar_url,
                        github_url: dev.github_url,
                        score,
                        projects: matchedProjects,
                    };
                })
                .sort(
                    (a, b) =>
                        (b.score ?? -1) - (a.score ?? -1) || a.username.localeCompare(b.username),
                );
        } else {
            const ghMetric =
                period === 'yearly'
                    ? 'yearly_contributions'
                    : period === 'monthly'
                      ? 'monthly_contributions'
                      : period === 'recent'
                        ? 'daily_contributions'
                        : 'total_contributions';

            items = github_contributors
                .filter((item) =>
                    !normalizedQuery
                        ? true
                        : normalizeArabic(item.username).includes(normalizedQuery),
                )
                .sort((a, b) => {
                    const diff = b[ghMetric] - a[ghMetric];
                    if (diff !== 0) return diff;
                    return (
                        b.total_contributions - a.total_contributions ||
                        a.username.localeCompare(b.username)
                    );
                })
                .map((item) => ({
                    username: item.username,
                    display_name: null,
                    avatar_url: item.avatar_url,
                    github_url: item.github_url,
                    score: item[ghMetric],
                    projects: [],
                }));
        }

        // When browsing (no search query), cap trailing zero-activity rows to 5
        // so short periods ("this week" / "today") never render long walls of 0s.
        if (!normalizedQuery) {
            const active = items.filter((item) => (item.score ?? 0) > 0);
            const zeros = items.filter((item) => item.score === 0).slice(0, 5);
            const unknown = items.filter((item) => item.score === null);
            return [...active, ...zeros, ...unknown];
        }

        return items;
    }, [scope, period, filterValue.search, selectedProjectSlugs, developers, github_contributors]);

    const showPodium =
        !hasSearchOrFilter &&
        filtered.filter((item) => (item.score ?? 0) > 0).length >= 3;
    const podium = showPodium ? filtered.slice(0, 3) : [];
    const roster = showPodium ? filtered.slice(3) : filtered;
    const rankOffset = showPodium ? 4 : 1;

    const { visibleItems, hasMore, remaining, showMore } = useProgressiveList(roster, {
        initial: 15,
        step: 20,
        resetKey: `${scope}|${period}|${filterValue.search}|${selectedProjectSlugs.join(',')}`,
    });

    return (
        <MainLayout>
            <PageHeader
                breadcrumbs={[
                    { label: 'مجتمع كوديكس', href: '/codex' },
                    { label: 'المساهمون' },
                ]}
                title="المساهمون في المشاريع السورية مفتوحة المصدر"
                description="تعرّف على المشاركين في تطوير المشاريع السورية مفتوحة المصدر، أو تصفّح قائمة المبرمجين السوريين على GitHub."
                footer={<CodexSubNav active="explore" />}
                divider
            />

            <PageBody className="space-y-6 pt-6">
                {/* Scope Switcher: Codex Directory Projects (default) vs General Syrian GitHub */}
                {hasGithubScope && (
                    <div
                        role="group"
                        aria-label="نطاق قائمة المساهمين"
                        className="grid grid-cols-1 gap-2 rounded-2xl border border-border/70 bg-muted/30 p-1.5 sm:grid-cols-2"
                    >
                        <button
                            type="button"
                            aria-pressed={scope === 'codex'}
                            onClick={() => handleScopeChange('codex')}
                            className={cn(
                                'flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                scope === 'codex'
                                    ? 'bg-background text-foreground shadow-sm ring-1 ring-border/70'
                                    : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                            )}
                        >
                            <div className="flex items-start gap-2.5 min-w-0">
                                <FolderGit2
                                    className={cn(
                                        'mt-0.5 h-4 w-4 shrink-0',
                                        scope === 'codex' ? 'text-primary' : 'text-muted-foreground',
                                    )}
                                    aria-hidden="true"
                                />
                                <div className="min-w-0">
                                    <div className="text-sm font-bold">
                                        مساهمو مشاريع الدليل
                                    </div>
                                    <div className="mt-0.5 text-xs text-muted-foreground">
                                        المشاركون في تطوير المشاريع السورية ضمن الدليل
                                    </div>
                                </div>
                            </div>
                            <Badge variant={scope === 'codex' ? 'default' : 'secondary'} className="shrink-0 tabular-nums">
                                {formatCodexNumber(stats.developers_count)}
                            </Badge>
                        </button>

                        <button
                            type="button"
                            aria-pressed={scope === 'github'}
                            onClick={() => handleScopeChange('github')}
                            className={cn(
                                'flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                scope === 'github'
                                    ? 'bg-background text-foreground shadow-sm ring-1 ring-border/70'
                                    : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                            )}
                        >
                            <div className="flex items-start gap-2.5 min-w-0">
                                <Globe
                                    className={cn(
                                        'mt-0.5 h-4 w-4 shrink-0',
                                        scope === 'github' ? 'text-primary' : 'text-muted-foreground',
                                    )}
                                    aria-hidden="true"
                                />
                                <div className="min-w-0">
                                    <div className="text-sm font-bold">
                                        المساهمون السوريون على GitHub
                                    </div>
                                    <div className="mt-0.5 text-xs text-muted-foreground">
                                        أكثر المبرمجين السوريين نشاطاً على GitHub
                                    </div>
                                </div>
                            </div>
                            <Badge variant={scope === 'github' ? 'default' : 'secondary'} className="shrink-0 tabular-nums">
                                {formatCodexNumber(stats.github_contributors_count ?? github_contributors.length)}
                            </Badge>
                        </button>
                    </div>
                )}

                {/* Search & Period Controls: merged on mobile, equal-height sibling cards on desktop */}
                <div className="flex flex-col max-lg:divide-y max-lg:divide-border/60 max-lg:overflow-hidden max-lg:rounded-xl max-lg:border max-lg:border-input max-lg:bg-card max-lg:shadow-sm lg:flex-row lg:items-stretch lg:gap-3">
                    <div className="flex min-w-0 flex-1 items-center lg:rounded-xl lg:border lg:border-input lg:bg-card lg:shadow-sm lg:transition-colors lg:focus-within:border-foreground/25">
                        {scope === 'codex' ? (
                            <SmartFilterSearch
                                embedded
                                className="w-full"
                                value={filterValue}
                                onChange={setFilterValue}
                                facets={facets}
                                placeholder="ابحث باسم المساهم أو صفِّ حسب المشروع..."
                            />
                        ) : (
                            <div className="flex w-full items-center gap-2 px-3 py-2 sm:py-2.5">
                                <Search
                                    className="h-4 w-4 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                />
                                <Input
                                    type="search"
                                    value={filterValue.search}
                                    onChange={(e) =>
                                        setFilterValue((prev) => ({
                                            ...prev,
                                            search: e.target.value,
                                        }))
                                    }
                                    placeholder="ابحث باسم حساب GitHub..."
                                    aria-label="البحث باسم حساب GitHub"
                                    className="h-8 flex-1 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
                                />
                                {filterValue.search && (
                                    <button
                                        type="button"
                                        onClick={() => setFilterValue(EMPTY_FILTER)}
                                        aria-label="مسح البحث"
                                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                    >
                                        <X className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    <div
                        {...tabListProps}
                        aria-label="فترة احتساب المساهمات"
                        className="flex shrink-0 flex-wrap items-center gap-1 p-1.5 lg:rounded-xl lg:border lg:border-input lg:bg-card lg:shadow-sm"
                    >
                        {periods.map((item) => {
                            const Icon = item.icon;
                            const active = period === item.key;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    {...tabProps(item.key)}
                                    className={cn(
                                        'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial',
                                        active
                                            ? 'bg-primary/12 font-semibold text-primary'
                                            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                    )}
                                >
                                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                    {item.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Active period panel */}
                <div {...panelProps(period)} className="space-y-6">
                    {/* Top 3 Podium */}
                    {showPodium && (
                        <section aria-labelledby="codex-podium-heading" className="space-y-3">
                            <h2 id="codex-podium-heading" className="sr-only">
                                المراكز الثلاثة الأولى
                            </h2>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                {podium.map((contributor, index) => (
                                    <PodiumCard
                                        key={contributor.username}
                                        contributor={contributor}
                                        rank={index + 1}
                                        periodLabel={activePeriodLabel}
                                    />
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Contributors Roster */}
                    <section aria-labelledby="codex-developers-roster-heading" className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 id="codex-developers-roster-heading" className="text-base font-bold text-foreground">
                                {scope === 'codex'
                                    ? 'قائمة المساهمين في مشاريع الدليل'
                                    : 'القائمة العامة للمساهمين السوريين على GitHub'}
                            </h2>
                            {activeSyncedLabel && (
                                <span className="text-xs text-muted-foreground tabular-nums">
                                    آخر تحديث: {activeSyncedLabel}
                                </span>
                            )}
                        </div>

                        {filtered.length === 0 ? (
                            <Card className="border-dashed border-border/80 bg-muted/20">
                                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                                    لم يتم العثور على مساهمين مطابقين لخيارات البحث الحالية.
                                </CardContent>
                            </Card>
                        ) : (
                            <Card className="border-border/70 bg-card">
                                <CardContent className="divide-y divide-border/50 p-0">
                                    {visibleItems.map((contributor, idx) => {
                                        const rank = idx + rankOffset;
                                        return (
                                            <div
                                                key={contributor.username}
                                                className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:justify-between"
                                            >
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <span className="w-8 shrink-0 text-center font-mono text-xs font-bold tabular-nums text-muted-foreground">
                                                        #{rank}
                                                    </span>
                                                    <Avatar className="h-10 w-10 shrink-0 border border-border/70">
                                                        <AvatarImage src={contributor.avatar_url} alt="" />
                                                        <AvatarFallback aria-hidden="true" className="text-xs font-bold">
                                                            {contributor.username.slice(0, 2).toUpperCase()}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span
                                                                className="truncate font-bold text-foreground"
                                                                dir={contributor.display_name ? 'auto' : 'ltr'}
                                                            >
                                                                {contributor.display_name ?? contributor.username}
                                                            </span>
                                                            {contributor.display_name && (
                                                                <span dir="ltr" className="text-xs text-muted-foreground">
                                                                    @{contributor.username}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {contributor.projects.length > 0 && (
                                                            <div className="mt-1 flex flex-wrap gap-1.5">
                                                                {contributor.projects.map((p) => (
                                                                    <Link
                                                                        key={p.slug}
                                                                        href={`/codex/projects/${p.slug}`}
                                                                        className="inline-flex min-h-6 items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-1 text-xs text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                                                    >
                                                                        <FolderGit2 className="h-3 w-3 text-primary" aria-hidden="true" />
                                                                        <span>{p.name_ar}</span>
                                                                        {p.commits > 0 && (
                                                                            <span className="tabular-nums text-muted-foreground">
                                                                                ({formatCodexNumber(p.commits)})
                                                                            </span>
                                                                        )}
                                                                    </Link>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                                                    <div className="text-end">
                                                        <div className="text-sm font-extrabold tabular-nums text-foreground">
                                                            {contributor.score === null ? '—' : formatCodexNumber(contributor.score)}
                                                        </div>
                                                        <div className="text-[11px] text-muted-foreground">
                                                            {activePeriodLabel}
                                                        </div>
                                                    </div>
                                                    <Button asChild size="sm" variant="outline">
                                                        <a
                                                            href={contributor.github_url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            aria-label={`ملف ${contributor.username} على GitHub`}
                                                        >
                                                            GitHub
                                                            <ExternalLink className="ms-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                                        </a>
                                                    </Button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </CardContent>
                            </Card>
                        )}

                        {hasMore && (
                            <div className="flex justify-center pt-2">
                                <Button type="button" variant="outline" onClick={showMore}>
                                    عرض المزيد ({formatCodexNumber(remaining)} مساهماً متبقياً)
                                </Button>
                            </div>
                        )}

                        {scope === 'github' && (
                            <p className="pt-2 text-center text-xs text-muted-foreground">
                                صُنع بـ ❤️ بواسطة{' '}
                                <a
                                    href="https://github.com/z44d"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    dir="ltr"
                                    className="font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline"
                                >
                                    @z44d
                                </a>
                            </p>
                        )}
                    </section>
                </div>
            </PageBody>
        </MainLayout>
    );
}
