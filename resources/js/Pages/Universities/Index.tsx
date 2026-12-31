import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Bookmark,
    GitCompareArrows,
    List,
    Map as MapIcon,
    PencilLine,
    Search,
    X,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { UniversitiesIcon } from '@/Components/Icons/ProjectIcons';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/Components/ui/sheet';
import DirectorySuggestionDialog from '@/Domain/suggestions/DirectorySuggestionDialog';
import type { SuggestionTargetOption } from '@/Domain/suggestions/types';
import {
    FEE_TIER_LABELS,
    filterCampuses,
    MAX_COMPARE_CAMPUSES,
    readSavedCampusSlugs,
    SECTOR_TAB_LABELS,
    writeSavedCampusSlugs,
    type UniversitySort,
} from '@/Domain/universities/helpers';
import type {
    UniversitiesHubProps,
    UniversityCampusItem,
    UniversityFeeTier,
    UniversitySector,
} from '@/Domain/universities/types';
import { useIsMobile } from '@/Lib/useIsMobile';
import { useTabList } from '@/Lib/useTabList';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { AttributionFooter } from './_components/AttributionFooter';
import { CampusCard } from './_components/CampusCard';
import { CampusQuickDetail } from './_components/CampusQuickDetail';
import { CompareDialog } from './_components/CompareDialog';
import type { UniversityMapPin } from './_components/UniversitiesMap';

const UniversitiesMap = lazy(() =>
    import('./_components/UniversitiesMap').then((m) => ({ default: m.UniversitiesMap })),
);

type SectorTab = 'all' | UniversitySector;
const SECTOR_TABS: readonly SectorTab[] = ['all', 'public', 'private', 'higher_institute', 'virtual'];

export default function UniversitiesIndex({
    campuses,
    governorates,
    stats,
    meta,
}: UniversitiesHubProps) {
    const isNarrow = useIsMobile('lg');
    const [mounted, setMounted] = useState(false);

    // Filter state (reads `?gov=` and `?compare=` query params after hydration to keep SSR output deterministic)
    const [sector, setSector] = useState<SectorTab>('all');
    const [governorate, setGovernorate] = useState<string>('all');
    const [feeTier, setFeeTier] = useState<'all' | UniversityFeeTier>('all');
    const [search, setSearch] = useState('');
    const [sort, setSort] = useState<UniversitySort>('default');
    const [savedOnly, setSavedOnly] = useState(false);
    const [savedSlugs, setSavedSlugs] = useState<string[]>([]);

    // Interactive map & selection state
    const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
    const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
    const [focus, setFocus] = useState<{ lng: number; lat: number; zoom?: number; key: number } | null>(null);
    const [resetKey, setResetKey] = useState(0);
    const focusSeqRef = useRef(0);

    // Compare & suggestion dialogs
    const [compareSlugs, setCompareSlugs] = useState<string[]>([]);
    const [compareOpen, setCompareOpen] = useState(false);
    const [suggestOpen, setSuggestOpen] = useState(false);
    const [suggestTarget, setSuggestTarget] = useState<SuggestionTargetOption | null>(null);

    useEffect(() => {
        setMounted(true);
        setSavedSlugs(readSavedCampusSlugs());

        const params = new URLSearchParams(window.location.search);
        const govParam = params.get('gov');
        if (govParam) {
            const govMeta = governorates.find((item) => item.id === govParam);
            if (govMeta) {
                setGovernorate(govMeta.id);
                setFocus({ lng: govMeta.lng, lat: govMeta.lat, zoom: 10, key: ++focusSeqRef.current });
            }
        }
        const compareParam = params.get('compare');
        if (compareParam) {
            const validSlugs = new Set(campuses.map((c) => c.slug));
            const initial = compareParam
                .split(',')
                .map((s) => s.trim())
                .filter((s) => validSlugs.has(s))
                .slice(0, MAX_COMPARE_CAMPUSES);
            if (initial.length > 0) {
                setCompareSlugs(initial);
                setCompareOpen(true);
            }
        }
    }, [campuses, governorates]);

    const savedSet = useMemo(() => new Set(savedSlugs), [savedSlugs]);
    const compareSet = useMemo(() => new Set(compareSlugs), [compareSlugs]);

    const sectorTabs = useTabList<SectorTab>({
        ids: SECTOR_TABS,
        active: sector,
        onChange: setSector,
    });

    const filtered = useMemo(
        () =>
            filterCampuses(
                campuses,
                { sector, governorate, feeTier, search, sort, savedOnly },
                savedSet,
            ),
        [campuses, sector, governorate, feeTier, search, sort, savedOnly, savedSet],
    );

    const campusBySlug = useMemo(
        () => new Map(campuses.map((c) => [c.slug, c])),
        [campuses],
    );

    const selectedCampus = selectedSlug ? campusBySlug.get(selectedSlug) ?? null : null;

    const selectedSiblings = useMemo(() => {
        if (!selectedCampus || !selectedCampus.is_multi_campus) return [];
        return campuses.filter(
            (c) =>
                c.university_slug === selectedCampus.university_slug &&
                c.slug !== selectedCampus.slug,
        );
    }, [campuses, selectedCampus]);

    const compareItems = useMemo(
        () =>
            compareSlugs
                .map((slug) => campusBySlug.get(slug))
                .filter((item): item is UniversityCampusItem => item !== undefined),
        [compareSlugs, campusBySlug],
    );

    const suggestionTargets = useMemo<SuggestionTargetOption[]>(() => {
        const seen = new Set<string>();
        const list: SuggestionTargetOption[] = [];
        for (const c of campuses) {
            if (seen.has(c.university_slug)) continue;
            seen.add(c.university_slug);
            list.push({
                id: c.university_slug,
                label: c.university_name_ar,
                subtitle: c.governorate_ar,
            });
        }
        return list;
    }, [campuses]);

    const mapPins = useMemo<UniversityMapPin[]>(
        () =>
            filtered.map((c) => ({
                id: c.id,
                slug: c.slug,
                name_ar: c.campus_label_ar ? `${c.university_name_ar} — ${c.campus_label_ar}` : c.university_name_ar,
                city_ar: c.city_ar,
                sector: c.sector,
                lat: c.lat,
                lng: c.lng,
            })),
        [filtered],
    );

    const handleSelectCampus = useCallback((campus: UniversityCampusItem) => {
        setSelectedSlug(campus.slug);
        setFocus({ lng: campus.lng, lat: campus.lat, zoom: 13.5, key: ++focusSeqRef.current });
    }, []);

    const handleSelectSlugFromMap = useCallback(
        (slug: string) => {
            const found = campusBySlug.get(slug);
            if (found) {
                handleSelectCampus(found);
            }
        },
        [campusBySlug, handleSelectCampus],
    );

    const handleSelectGovernorate = useCallback(
        (govId: string) => {
            setGovernorate(govId);
            if (govId === 'all') {
                setResetKey((k) => k + 1);
                return;
            }
            const gov = governorates.find((g) => g.id === govId);
            if (gov) {
                setFocus({ lng: gov.lng, lat: gov.lat, zoom: 10.5, key: ++focusSeqRef.current });
            }
        },
        [governorates],
    );

    const handleToggleSave = useCallback((slug: string) => {
        setSavedSlugs((prev) => {
            const exists = prev.includes(slug);
            const next = exists ? prev.filter((s) => s !== slug) : [...prev, slug];
            writeSavedCampusSlugs(next);
            notify.success(exists ? 'أُزيلت من المحفوظات' : 'حُفظت في قائمة المفضلة');
            return next;
        });
    }, []);

    const handleToggleCompare = useCallback((slug: string) => {
        setCompareSlugs((prev) => {
            if (prev.includes(slug)) {
                return prev.filter((s) => s !== slug);
            }
            if (prev.length >= MAX_COMPARE_CAMPUSES) {
                notify.info(`يمكنك مقارنة ${MAX_COMPARE_CAMPUSES} جامعات كحد أقصى في الوقت نفسه`);
                return prev;
            }
            return [...prev, slug];
        });
    }, []);

    const handleOpenSuggestForCampus = useCallback((campus: UniversityCampusItem) => {
        setSuggestTarget({
            id: campus.university_slug,
            label: campus.university_name_ar,
            subtitle: campus.governorate_ar,
        });
        setSuggestOpen(true);
    }, []);

    const clearFilters = () => {
        setSector('all');
        setGovernorate('all');
        setFeeTier('all');
        setSearch('');
        setSort('default');
        setSavedOnly(false);
        setResetKey((k) => k + 1);
    };

    const hasActiveFilters =
        sector !== 'all' ||
        governorate !== 'all' ||
        feeTier !== 'all' ||
        search.trim() !== '' ||
        savedOnly;

    const sectorCounts = useMemo<Record<SectorTab, number>>(() => {
        const counts: Record<SectorTab, number> = {
            all: campuses.length,
            public: 0,
            private: 0,
            higher_institute: 0,
            virtual: 0,
        };
        for (const campus of campuses) {
            counts[campus.sector] = (counts[campus.sector] ?? 0) + 1;
        }
        return counts;
    }, [campuses]);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    leading={
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card shadow-xs">
                            <UniversitiesIcon className="h-7 w-7" />
                        </div>
                    }
                    title="الجامعات السورية"
                    subtitle="خريطة تفاعلية ودليل الجامعات والمعاهد في سوريا"
                    description="استكشف الجامعات الحكومية والخاصة والمعاهد العليا والجامعة الافتراضية على خريطة سوريا، وابحث بالكلية أو الاختصاص أو المحافظة، وقارن حتى 4 جامعات جنباً إلى جنب مع الرسوم الإرشادية والروابط الرسمية."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                variant={compareItems.length > 0 ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => setCompareOpen(true)}
                                className="gap-1.5"
                            >
                                <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                                <span>
                                    المقارنة
                                    {compareItems.length > 0 ? ` (${compareItems.length})` : ''}
                                </span>
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setSuggestTarget(null);
                                    setSuggestOpen(true);
                                }}
                                className="gap-1.5"
                            >
                                <PencilLine className="h-4 w-4" aria-hidden="true" />
                                <span>اقترح تعديلاً</span>
                            </Button>
                        </div>
                    }
                    footer={
                        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                            <div>
                                <dt className="text-xs text-muted-foreground">جامعة ومعهداً</dt>
                                <dd className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                                    {stats.universities}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-xs text-muted-foreground">حرماً جامعياً على الخريطة</dt>
                                <dd className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                                    {stats.campuses}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-xs text-muted-foreground">محافظة مغطّاة</dt>
                                <dd className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                                    {stats.governorates}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-xs text-muted-foreground">حكومية ومعاهد</dt>
                                <dd className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                                    {stats.public + stats.higher_institute + stats.virtual}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-xs text-muted-foreground">جامعات خاصة</dt>
                                <dd className="font-mono text-lg font-extrabold tabular-nums text-foreground">
                                    {stats.private}
                                </dd>
                            </div>
                        </dl>
                    }
                    divider
                />

                <PageBody className="space-y-4 pt-4">
                    {/* Filter toolbar */}
                    <section aria-label="أدوات البحث والتصفية" className="space-y-2.5">
                        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                            {/* Sector Tabs */}
                            <div
                                {...sectorTabs.tabListProps}
                                aria-label="تصفية حسب القطاع"
                                className="flex flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1"
                            >
                                {SECTOR_TABS.map((id) => (
                                    <button
                                        key={id}
                                        type="button"
                                        {...sectorTabs.tabProps(id)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                                            sector === id
                                                ? 'bg-background text-foreground shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        <span>{SECTOR_TAB_LABELS[id]}</span>
                                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                                            {sectorCounts[id]}
                                        </span>
                                    </button>
                                ))}
                            </div>

                            {/* Search + Secondary filters */}
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative min-w-[220px] flex-1 lg:w-64 lg:flex-none">
                                    <Search
                                        className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        type="search"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="ابحث بالجامعة أو الكلية أو التخصص..."
                                        aria-label="ابحث في الجامعات والكليات"
                                        className="h-9 ps-9 text-xs"
                                    />
                                </div>

                                <Select
                                    value={feeTier}
                                    onValueChange={(v) => setFeeTier(v as 'all' | UniversityFeeTier)}
                                >
                                    <SelectTrigger className="h-9 w-[155px] text-xs" aria-label="فئة الأقساط">
                                        <SelectValue placeholder="كل الأقساط" />
                                    </SelectTrigger>
                                    <SelectContent dir="rtl">
                                        <SelectItem value="all">كل فئات الأقساط</SelectItem>
                                        {(['free', 'low', 'medium', 'high'] as const).map((tier) => (
                                            <SelectItem key={tier} value={tier}>
                                                {FEE_TIER_LABELS[tier]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>

                                <Select value={sort} onValueChange={(v) => setSort(v as UniversitySort)}>
                                    <SelectTrigger className="h-9 w-[140px] text-xs" aria-label="الترتيب">
                                        <SelectValue placeholder="الترتيب" />
                                    </SelectTrigger>
                                    <SelectContent dir="rtl">
                                        <SelectItem value="default">الترتيب الافتراضي</SelectItem>
                                        <SelectItem value="name">أبجدياً</SelectItem>
                                        <SelectItem value="founded">الأقدم تأسيساً</SelectItem>
                                        <SelectItem value="fees">الأقل رسوماً</SelectItem>
                                    </SelectContent>
                                </Select>

                                <FilterChip
                                    active={savedOnly}
                                    onClick={() => setSavedOnly((v) => !v)}
                                    className="gap-1.5 text-xs"
                                >
                                    <Bookmark className={cn('h-3.5 w-3.5', savedOnly && 'fill-current')} aria-hidden="true" />
                                    <span>المحفوظة ({savedSlugs.length})</span>
                                </FilterChip>

                                {hasActiveFilters && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={clearFilters}
                                        className="h-9 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                                    >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>إعادة ضبط</span>
                                    </Button>
                                )}
                            </div>
                        </div>

                        {/* Quick-jump governorate chips + count */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1">
                                <FilterChip
                                    active={governorate === 'all'}
                                    onClick={() => handleSelectGovernorate('all')}
                                    className="shrink-0 text-xs"
                                >
                                    كل المحافظات
                                </FilterChip>
                                {governorates.map((g) => (
                                    <FilterChip
                                        key={g.id}
                                        active={governorate === g.id}
                                        onClick={() => handleSelectGovernorate(g.id)}
                                        className="shrink-0 gap-1 text-xs"
                                    >
                                        <span>{g.name_ar}</span>
                                        <span className="font-mono text-[10px] tabular-nums opacity-75">
                                            {g.count}
                                        </span>
                                    </FilterChip>
                                ))}
                            </div>

                            <span className="shrink-0 text-xs text-muted-foreground">
                                عرض{' '}
                                <strong className="font-mono tabular-nums text-foreground">
                                    {filtered.length}
                                </strong>{' '}
                                من{' '}
                                <span className="font-mono tabular-nums">{stats.campuses}</span> حرم
                            </span>
                        </div>
                    </section>

                    {/* Mobile view toggle (Map vs List) */}
                    <div className="flex items-center gap-2 lg:hidden">
                        <Button
                            type="button"
                            size="sm"
                            variant={mobileView === 'map' ? 'default' : 'outline'}
                            onClick={() => setMobileView('map')}
                            className="flex-1 gap-1.5"
                        >
                            <MapIcon className="h-4 w-4" aria-hidden="true" />
                            <span>الخريطة ({filtered.length})</span>
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant={mobileView === 'list' ? 'default' : 'outline'}
                            onClick={() => setMobileView('list')}
                            className="flex-1 gap-1.5"
                        >
                            <List className="h-4 w-4" aria-hidden="true" />
                            <span>القائمة ({filtered.length})</span>
                        </Button>
                    </div>

                    {/* Split Explorer: List/Quick-Detail (start) + MapLibre Canvas (end) */}
                    <div className="grid grid-cols-1 gap-4 lg:h-[min(640px,calc(100dvh-13rem))] lg:min-h-[520px] lg:grid-cols-12">
                        {/* Directory List / Desktop Quick Detail Panel */}
                        <div
                            className={cn(
                                'flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card lg:col-span-5',
                                mobileView === 'map' ? 'hidden lg:flex' : 'flex',
                            )}
                        >
                            {selectedCampus && !(mounted && isNarrow) ? (
                                <CampusQuickDetail
                                    campus={selectedCampus}
                                    siblings={selectedSiblings}
                                    saved={savedSet.has(selectedCampus.slug)}
                                    compared={compareSet.has(selectedCampus.slug)}
                                    feesAcademicYear={meta.fees_academic_year}
                                    onBack={() => setSelectedSlug(null)}
                                    onSelectCampus={handleSelectCampus}
                                    onToggleSave={handleToggleSave}
                                    onToggleCompare={handleToggleCompare}
                                    onSuggestEdit={handleOpenSuggestForCampus}
                                />
                            ) : (
                                <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
                                    {filtered.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center py-12 text-center">
                                            <Search className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
                                            <p className="mt-3 text-sm font-semibold text-foreground">
                                                لا توجد جامعات مطابقة لمعايير البحث
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                جرّب تغيير المحافظة أو مسح كلمات البحث.
                                            </p>
                                            {hasActiveFilters && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={clearFilters}
                                                    className="mt-4"
                                                >
                                                    إعادة ضبط التصفية
                                                </Button>
                                            )}
                                        </div>
                                    ) : (
                                        filtered.map((campus) => (
                                            <CampusCard
                                                key={campus.slug}
                                                campus={campus}
                                                selected={selectedSlug === campus.slug}
                                                saved={savedSet.has(campus.slug)}
                                                compared={compareSet.has(campus.slug)}
                                                onSelect={handleSelectCampus}
                                                onToggleSave={handleToggleSave}
                                                onToggleCompare={handleToggleCompare}
                                            />
                                        ))
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Interactive MapLibre Map */}
                        <div
                            className={cn(
                                'h-[440px] min-h-[380px] sm:h-[500px] lg:col-span-7 lg:h-full',
                                mobileView === 'list' ? 'hidden lg:block' : 'block',
                            )}
                        >
                            {mounted ? (
                                <Suspense
                                    fallback={
                                        <div className="flex h-full w-full items-center justify-center rounded-2xl border border-border bg-muted/30 text-xs text-muted-foreground">
                                            جارٍ تحميل الخريطة التفاعلية…
                                        </div>
                                    }
                                >
                                    <UniversitiesMap
                                        pins={mapPins}
                                        selectedSlug={selectedSlug}
                                        focus={focus}
                                        resetKey={resetKey}
                                        onResetView={() => {
                                            setSelectedSlug(null);
                                            setResetKey((k) => k + 1);
                                        }}
                                        onSelectSlug={handleSelectSlugFromMap}
                                        className="h-full w-full"
                                    />
                                </Suspense>
                            ) : (
                                <div className="flex h-full w-full items-center justify-center rounded-2xl border border-border bg-muted/30 text-xs text-muted-foreground">
                                    خريطة الجامعات السورية
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Sticky compare tray when items are selected */}
                    {compareItems.length > 0 && (
                        <div className="sticky bottom-4 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-card/95 p-3 shadow-lg backdrop-blur">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                    <GitCompareArrows className="h-4 w-4 text-primary" aria-hidden="true" />
                                    <span>المقارنة ({compareItems.length}/{MAX_COMPARE_CAMPUSES}):</span>
                                </span>
                                {compareItems.map((item) => (
                                    <span
                                        key={item.slug}
                                        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 ps-2.5 pe-1 py-0.5 text-xs text-foreground"
                                    >
                                        <span>{item.university_name_ar}</span>
                                        <button
                                            type="button"
                                            onClick={() => handleToggleCompare(item.slug)}
                                            aria-label={`إزالة ${item.name_ar} من المقارنة`}
                                            className="rounded-full p-0.5 text-muted-foreground hover:text-destructive"
                                        >
                                            <X className="h-3 w-3" aria-hidden="true" />
                                        </button>
                                    </span>
                                ))}
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setCompareSlugs([])}
                                    className="h-8 text-xs text-muted-foreground"
                                >
                                    مسح
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setCompareOpen(true)}
                                    className="h-8 text-xs"
                                >
                                    عرض المقارنة
                                </Button>
                            </div>
                        </div>
                    )}

                    <AttributionFooter meta={meta} />
                </PageBody>

                {/* Mobile Quick-Detail Sheet */}
                <Sheet
                    open={Boolean(mounted && isNarrow && selectedCampus)}
                    onOpenChange={(open) => {
                        if (!open) setSelectedSlug(null);
                    }}
                >
                    <SheetContent side="bottom" dir="rtl" className="flex h-[82dvh] flex-col p-0">
                        <SheetHeader className="sr-only">
                            <SheetTitle>{selectedCampus?.name_ar ?? 'تفاصيل الجامعة'}</SheetTitle>
                            <SheetDescription>معاينة سريعة للكلية والرسوم والموقع</SheetDescription>
                        </SheetHeader>
                        {selectedCampus && (
                            <CampusQuickDetail
                                campus={selectedCampus}
                                siblings={selectedSiblings}
                                saved={savedSet.has(selectedCampus.slug)}
                                compared={compareSet.has(selectedCampus.slug)}
                                feesAcademicYear={meta.fees_academic_year}
                                onBack={() => setSelectedSlug(null)}
                                onSelectCampus={handleSelectCampus}
                                onToggleSave={handleToggleSave}
                                onToggleCompare={handleToggleCompare}
                                onSuggestEdit={handleOpenSuggestForCampus}
                            />
                        )}
                    </SheetContent>
                </Sheet>

                {/* Guided Comparison Modal */}
                <CompareDialog
                    open={compareOpen}
                    onOpenChange={setCompareOpen}
                    items={compareItems}
                    allCampuses={campuses}
                    onAdd={handleToggleCompare}
                    onRemove={handleToggleCompare}
                    onClear={() => setCompareSlugs([])}
                />

                {/* Community Suggestion Dialog */}
                <DirectorySuggestionDialog
                    module="universities"
                    open={suggestOpen}
                    onOpenChange={setSuggestOpen}
                    defaultKind={suggestTarget ? 'edit' : 'add'}
                    fixedTarget={suggestTarget}
                    targets={suggestionTargets}
                />
            </div>
        </MainLayout>
    );
}
