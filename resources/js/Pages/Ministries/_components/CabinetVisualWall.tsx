import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Building2, Grid3X3, Landmark, LayoutGrid, Search, Shield, X } from 'lucide-react';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import OfficialAvatar from '@/Domain/govtcvs/OfficialAvatar';
import type { MinistrySummary } from '@/Domain/ministries/types';
import { cn } from '@/Lib/utils';
import {
    MINISTRY_SECTOR_LABELS,
    formatTenureDurationAr,
    ministryAppointmentPhase,
    ministryOriginBadge,
    ministryTurnoverBucket,
    normalizeArabicSearch,
    sectorOfMinistry,
} from '../_lib/timelineModel';
import { CabinetCard } from './CabinetCard';

interface CabinetVisualWallProps {
    ministries: MinistrySummary[];
}

type HighlightDim = 'sector' | 'origin' | 'phase' | 'turnover';
type DisplayMode = 'cards' | 'portraits';

const EXECUTIVE_SLUGS = new Set([
    'presidency',
    'general-secretariat-of-the-presidency',
]);

const HIGHLIGHT_DIMS: Array<{ id: HighlightDim; label: string }> = [
    { id: 'sector', label: 'القطاع' },
    { id: 'origin', label: 'الهيكلة' },
    { id: 'phase', label: 'التعيين' },
    { id: 'turnover', label: 'التعاقب' },
];

const SECTOR_ORDER = [
    'sovereign_security',
    'economy_finance',
    'infrastructure_services',
    'education_health_society',
] as const;

const GROUP_COLOR_VAR: Record<string, string> = {
    sovereign_security: 'var(--min-track-sovereign)',
    economy_finance: 'var(--min-track-merge)',
    infrastructure_services: 'var(--min-track-split)',
    education_health_society: 'var(--min-track-new)',
    sovereign_bodies: 'var(--min-track-sovereign)',
    steady: 'var(--min-track-steady)',
    merged_into: 'var(--min-track-merge)',
    split_into: 'var(--min-track-split)',
    established: 'var(--min-track-new)',
    al_bashir: 'var(--min-track-merge)',
    transitional_2025: 'var(--min-track-steady)',
    current_2026: 'var(--min-track-split)',
    unknown: 'var(--min-track-steady)',
    one: 'var(--min-track-steady)',
    two: 'var(--min-track-reshuffle)',
    three_plus: 'var(--min-track-merge)',
};

function groupFor(ministry: MinistrySummary, dim: HighlightDim): { key: string; label: string } {
    if (dim === 'sector') {
        const sector = sectorOfMinistry(ministry);
        return { key: sector, label: MINISTRY_SECTOR_LABELS[sector] };
    }
    if (dim === 'origin') return ministryOriginBadge(ministry);
    if (dim === 'phase') return ministryAppointmentPhase(ministry);
    return ministryTurnoverBucket(ministry);
}

function matchesSearchQuery(ministry: MinistrySummary, normalizedQuery: string): boolean {
    if (!normalizedQuery) return true;
    const haystack = normalizeArabicSearch(
        [
            ministry.name_ar,
            ministry.name_en,
            ministry.current_holder?.name ?? '',
            ministry.current_holder?.title ?? '',
            ministry.current_holder?.decree ?? '',
            ...ministry.holders.map((h) => h.name),
        ].join(' '),
    );
    return haystack.includes(normalizedQuery);
}

function PortraitTile({
    ministry,
    ringColorVar,
    priority,
}: {
    ministry: MinistrySummary;
    ringColorVar: string;
    priority?: boolean;
}) {
    const holder = ministry.current_holder;
    const duration = formatTenureDurationAr(holder?.start_date);

    return (
        <div className="group relative flex h-full flex-col items-center rounded-xl border border-border/65 bg-background/80 p-3.5 text-center transition-colors hover:border-primary/40 hover:bg-background">
            <div
                className="rounded-full p-0.5 transition-transform duration-200 group-hover:scale-[1.03]"
                style={{ boxShadow: `0 0 0 2.5px hsl(${ringColorVar} / 0.85)` }}
            >
                <OfficialAvatar
                    name={holder?.name ?? ministry.name_ar}
                    resolvedPortraitUrl={holder?.portrait_url}
                    size={72}
                    priority={priority}
                />
            </div>

            <h3 className="mt-3 text-sm font-extrabold leading-snug text-foreground">
                <Link
                    href={`/ministries/${ministry.slug}`}
                    className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                >
                    {ministry.name_ar}
                </Link>
            </h3>

            {holder && (
                <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-muted-foreground">
                    {holder.name}
                </p>
            )}

            {duration && (
                <p className="mt-1 text-[11px] tabular-nums text-muted-foreground/85">{duration}</p>
            )}
        </div>
    );
}

/**
 * Unified 3-tier institutional roster for the active Syrian state:
 * 1. Executive Apex (Presidency & General Secretariat)
 * 2. Council of Ministers (24 current ministries)
 * 3. Central Bank & Sovereign Institutions (5 bodies)
 *
 * All items stay mounted in SSR HTML; client search/filters toggle visibility via CSS.
 */
export function CabinetVisualWall({ ministries }: CabinetVisualWallProps) {
    const [searchQuery, setSearchQuery] = useState('');
    const [dim, setDim] = useState<HighlightDim>('sector');
    const [activeGroup, setActiveGroup] = useState<string | null>(null);
    const [displayMode, setDisplayMode] = useState<DisplayMode>('cards');

    const activeEntities = useMemo(
        () => ministries.filter((m) => m.status === 'current'),
        [ministries],
    );

    const executiveEntities = useMemo(
        () =>
            activeEntities
                .filter((m) => EXECUTIVE_SLUGS.has(m.slug))
                .sort((a, b) => (a.slug === 'presidency' ? -1 : b.slug === 'presidency' ? 1 : 0)),
        [activeEntities],
    );

    const cabinetMinistries = useMemo(
        () => activeEntities.filter((m) => m.kind === 'ministry'),
        [activeEntities],
    );

    const sovereignInstitutions = useMemo(
        () => activeEntities.filter((m) => m.kind === 'sovereign' && !EXECUTIVE_SLUGS.has(m.slug)),
        [activeEntities],
    );

    const normalized = useMemo(() => normalizeArabicSearch(searchQuery), [searchQuery]);

    // Sector & restructuring origin lenses scope primarily to the 24 cabinet ministries;
    // appointment phase & turnover apply naturally across all 31 active institutions.
    const lensAppliesToAllTiers = dim === 'phase' || dim === 'turnover';

    const allSearchMatchedCount = useMemo(
        () => activeEntities.filter((m) => matchesSearchQuery(m, normalized)).length,
        [activeEntities, normalized],
    );

    const legendPool = useMemo(() => {
        const base = lensAppliesToAllTiers ? activeEntities : cabinetMinistries;
        return base.filter((m) => matchesSearchQuery(m, normalized));
    }, [lensAppliesToAllTiers, activeEntities, cabinetMinistries, normalized]);

    const legendGroups = useMemo(() => {
        const counts = new Map<string, { key: string; label: string; count: number }>();
        for (const m of legendPool) {
            const g = groupFor(m, dim);
            const cur = counts.get(g.key);
            if (cur) cur.count++;
            else counts.set(g.key, { ...g, count: 1 });
        }
        const entries = [...counts.values()];
        if (dim === 'sector') {
            return entries.sort(
                (a, b) =>
                    SECTOR_ORDER.indexOf(a.key as (typeof SECTOR_ORDER)[number]) -
                    SECTOR_ORDER.indexOf(b.key as (typeof SECTOR_ORDER)[number]),
            );
        }
        return entries.sort((a, b) => b.count - a.count);
    }, [legendPool, dim]);

    const itemMatches = (m: MinistrySummary, tier: 'executive' | 'cabinet' | 'sovereign'): boolean => {
        if (!matchesSearchQuery(m, normalized)) return false;
        if (!activeGroup) return true;
        if (tier !== 'cabinet' && !lensAppliesToAllTiers) return false;
        return groupFor(m, dim).key === activeGroup;
    };

    const visibleExecutiveCount = executiveEntities.filter((m) => itemMatches(m, 'executive')).length;
    const visibleCabinetCount = cabinetMinistries.filter((m) => itemMatches(m, 'cabinet')).length;
    const visibleSovereignCount = sovereignInstitutions.filter((m) => itemMatches(m, 'sovereign')).length;
    const totalVisibleCount = visibleExecutiveCount + visibleCabinetCount + visibleSovereignCount;

    const ringVarFor = (m: MinistrySummary, isSovereignTier: boolean): string => {
        if (isSovereignTier && !lensAppliesToAllTiers) {
            return 'var(--min-track-sovereign)';
        }
        const g = groupFor(m, dim);
        return GROUP_COLOR_VAR[g.key] ?? 'var(--min-track-steady)';
    };

    const lensBadgeFor = (m: MinistrySummary, isSovereignTier: boolean): string | null => {
        if (dim === 'sector' || dim === 'origin') return null;
        if (isSovereignTier && !lensAppliesToAllTiers) return null;
        return groupFor(m, dim).label;
    };

    const clearAllFilters = () => {
        setSearchQuery('');
        setActiveGroup(null);
    };

    return (
        <div className="space-y-7">
            {/* Unified Search + Analytical Lens + Display Mode Bar */}
            <div className="space-y-3 rounded-xl border border-border/70 bg-background/65 p-3 sm:p-4">
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                    {/* Search across Presidency, Ministries, Sovereign Bodies, Ministers & Decrees */}
                    <div className="w-full lg:max-w-sm">
                        <Label htmlFor="cabinet-stage-search" className="sr-only">
                            ابحث باسم الوزارة أو الوزير أو المرسوم
                        </Label>
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                aria-hidden="true"
                            />
                            <Input
                                id="cabinet-stage-search"
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="ابحث بالوزارة أو الوزير أو المرسوم..."
                                className="h-10 bg-background pe-9 ps-9 text-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-cancel-button]:appearance-none"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="مسح البحث"
                                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                        {/* Analytical Lens Switcher */}
                        <div
                            role="group"
                            aria-label="تصنيف التشكيل الحالي"
                            className="grid flex-1 grid-cols-4 rounded-xl border border-border/70 bg-muted/60 p-1 sm:inline-flex sm:flex-none"
                        >
                            {HIGHLIGHT_DIMS.map((d) => (
                                <button
                                    key={d.id}
                                    type="button"
                                    aria-pressed={dim === d.id}
                                    onClick={() => {
                                        setDim(d.id);
                                        setActiveGroup(null);
                                    }}
                                    className={cn(
                                        'h-8 rounded-lg px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3',
                                        dim === d.id
                                            ? 'bg-primary text-primary-foreground'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {d.label}
                                </button>
                            ))}
                        </div>

                        {/* Cards vs Compact Portrait Wall Toggle */}
                        <div
                            role="group"
                            aria-label="نمط عرض البطاقات"
                            className="inline-flex shrink-0 rounded-xl border border-border/70 bg-muted/60 p-1"
                        >
                            <button
                                type="button"
                                aria-pressed={displayMode === 'cards'}
                                aria-label="عرض تفصيلي بالبطاقات"
                                onClick={() => setDisplayMode('cards')}
                                className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    displayMode === 'cards'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">بطاقات</span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={displayMode === 'portraits'}
                                aria-label="عرض بصري مختصر"
                                onClick={() => setDisplayMode('portraits')}
                                className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    displayMode === 'portraits'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">مصوّر</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Interactive Legend / Filter Chips for Active Lens */}
                <div
                    role="group"
                    aria-label="تصفية حسب الفئة"
                    className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2.5"
                >
                    <button
                        type="button"
                        aria-pressed={activeGroup === null}
                        onClick={() => setActiveGroup(null)}
                        className={cn(
                            'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            activeGroup === null
                                ? 'border-primary/40 bg-primary/10 text-foreground'
                                : 'border-border/70 bg-background/70 text-muted-foreground hover:border-border hover:text-foreground',
                        )}
                    >
                        <span>الكل</span>
                        <span className="tabular-nums text-[11px] font-bold text-foreground">
                            {allSearchMatchedCount}
                        </span>
                    </button>

                    {legendGroups.map((g) => {
                        const isSelected = activeGroup === g.key;
                        const colorVar = GROUP_COLOR_VAR[g.key] ?? 'var(--min-track-steady)';
                        return (
                            <button
                                key={g.key}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => setActiveGroup(isSelected ? null : g.key)}
                                className={cn(
                                    'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    isSelected
                                        ? 'border-foreground/30 bg-foreground/10 text-foreground'
                                        : 'border-border/70 bg-background/70 text-muted-foreground hover:border-border hover:text-foreground',
                                )}
                            >
                                <span
                                    aria-hidden="true"
                                    className="h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: `hsl(${colorVar})` }}
                                />
                                <span>{g.label}</span>
                                <span className="tabular-nums text-[11px] font-bold text-foreground">
                                    {g.count}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Empty State when search/filter matches nothing */}
            {totalVisibleCount === 0 && (
                <div className="space-y-2 rounded-xl border border-dashed border-border bg-background/60 p-8 text-center">
                    <p className="text-sm font-semibold text-foreground">
                        لا توجد وزارة أو هيئة تطابق خيارات البحث والتصفية الحالية.
                    </p>
                    <button
                        type="button"
                        onClick={clearAllFilters}
                        className="inline-flex min-h-9 items-center rounded-lg border border-border bg-card px-3.5 text-xs font-bold text-primary transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        إعادة عرض التشكيل الكامل
                    </button>
                </div>
            )}

            {/* Tier 1: Executive Apex — Presidency & General Secretariat */}
            <section
                aria-labelledby="executive-apex-heading"
                className={cn('space-y-3', visibleExecutiveCount === 0 && 'hidden')}
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Landmark
                            className="h-4 w-4 text-primary"
                            aria-hidden="true"
                        />
                        <h2
                            id="executive-apex-heading"
                            className="font-display text-base font-extrabold text-foreground sm:text-lg"
                        >
                            القيادة الرئاسية
                        </h2>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground">
                            {visibleExecutiveCount}
                        </span>
                    </div>
                    <span className="hidden text-xs text-muted-foreground sm:inline">
                        النظام الرئاسي المباشر منذ الإعلان الدستوري (آذار 2025)
                    </span>
                </div>

                {displayMode === 'cards' ? (
                    <ul className="grid grid-cols-1 gap-3.5 lg:grid-cols-12" role="list">
                        {executiveEntities.map((entity) => {
                            const visible = itemMatches(entity, 'executive');
                            const isPresidency = entity.slug === 'presidency';
                            return (
                                <li
                                    key={entity.slug}
                                    className={cn(
                                        isPresidency ? 'lg:col-span-7' : 'lg:col-span-5',
                                        !visible && 'hidden',
                                    )}
                                >
                                    <CabinetCard
                                        ministry={entity}
                                        priority
                                        featured
                                        ringColorVar={ringVarFor(entity, true)}
                                        lensBadge={lensBadgeFor(entity, true)}
                                        className="bg-background/85 hover:bg-background"
                                    />
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5" role="list">
                        {executiveEntities.map((entity) => (
                            <li
                                key={entity.slug}
                                className={itemMatches(entity, 'executive') ? undefined : 'hidden'}
                            >
                                <PortraitTile
                                    ministry={entity}
                                    ringColorVar={ringVarFor(entity, true)}
                                    priority
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* Tier 2: Council of Ministers (24 current ministries) */}
            <section
                aria-labelledby="current-cabinet-heading"
                className={cn('space-y-3.5', visibleCabinetCount === 0 && 'hidden')}
            >
                <div
                    className={cn(
                        'flex flex-wrap items-center justify-between gap-2',
                        visibleExecutiveCount > 0 && 'border-t border-border/60 pt-5',
                    )}
                >
                    <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                        <h2
                            id="current-cabinet-heading"
                            className="font-display text-base font-extrabold text-foreground sm:text-lg"
                        >
                            مجلس الوزراء
                        </h2>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground">
                            {visibleCabinetCount}
                        </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        الحقائب الوزارية القائمة مع تاريخ التعيين والمراسيم وروابط السيرة الذاتية
                    </p>
                </div>

                {displayMode === 'cards' ? (
                    <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3" role="list">
                        {cabinetMinistries.map((ministry, idx) => (
                            <li
                                key={ministry.slug}
                                className={itemMatches(ministry, 'cabinet') ? undefined : 'hidden'}
                            >
                                <CabinetCard
                                    ministry={ministry}
                                    priority={idx < 6}
                                    ringColorVar={ringVarFor(ministry, false)}
                                    lensBadge={lensBadgeFor(ministry, false)}
                                    className="bg-background/80 hover:bg-background"
                                />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <ul
                        role="list"
                        className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
                    >
                        {cabinetMinistries.map((ministry, idx) => (
                            <li
                                key={ministry.slug}
                                className={itemMatches(ministry, 'cabinet') ? undefined : 'hidden'}
                            >
                                <PortraitTile
                                    ministry={ministry}
                                    ringColorVar={ringVarFor(ministry, false)}
                                    priority={idx < 10}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* Tier 3: Central Bank & Sovereign Institutions (5 bodies) */}
            <section
                aria-labelledby="sovereign-heading"
                className={cn('space-y-3.5', visibleSovereignCount === 0 && 'hidden')}
            >
                <div
                    className={cn(
                        'flex flex-wrap items-center justify-between gap-2',
                        visibleExecutiveCount + visibleCabinetCount > 0 &&
                            'border-t border-border/60 pt-5',
                    )}
                >
                    <div className="flex items-center gap-2">
                        <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
                        <h2
                            id="sovereign-heading"
                            className="font-display text-base font-extrabold text-foreground sm:text-lg"
                        >
                            المصرف المركزي والهيئات السيادية
                        </h2>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground">
                            {visibleSovereignCount}
                        </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        المؤسسات السيادية والرقابية والأمنية المرتبطة بالإدارة المركزية
                    </p>
                </div>

                {displayMode === 'cards' ? (
                    <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3" role="list">
                        {sovereignInstitutions.map((body) => (
                            <li
                                key={body.slug}
                                className={itemMatches(body, 'sovereign') ? undefined : 'hidden'}
                            >
                                <CabinetCard
                                    ministry={body}
                                    ringColorVar={ringVarFor(body, true)}
                                    lensBadge={lensBadgeFor(body, true)}
                                    className="bg-background/80 hover:bg-background"
                                />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <ul
                        role="list"
                        className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
                    >
                        {sovereignInstitutions.map((body) => (
                            <li
                                key={body.slug}
                                className={itemMatches(body, 'sovereign') ? undefined : 'hidden'}
                            >
                                <PortraitTile
                                    ministry={body}
                                    ringColorVar={ringVarFor(body, true)}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
