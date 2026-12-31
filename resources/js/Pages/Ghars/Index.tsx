import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { BookOpenCheck, Compass, ExternalLink, Layers, Plus, Sprout, TreePine } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import SmartFilterSearch from '@/Components/SmartFilterSearch';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { normalizeArabic } from '@/Lib/arabic';
import { cn } from '@/Lib/utils';
import {
    toggleFilterValue,
    type SmartFilterFacet,
    type SmartFilterValue,
} from '@/Lib/smartFilterSearch';
import {
    CARE_LEVELS,
    CARE_LEVEL_LABELS,
    CATEGORIES,
    CATEGORY_LABELS,
    ORIGINS,
    ORIGIN_LABELS,
    SPACES,
    SPACE_LABELS,
    SUNLIGHT_LEVELS,
    SUNLIGHT_LABELS,
    WATER_LABELS,
    WATER_NEEDS,
    searchKey,
    suggestionUrl,
    type GharsHubProps,
    type PlantCardData,
} from '@/Domain/ghars/ghars';
import { PlantCard } from './_components/PlantCard';

const EAGER_CARDS = 4;

const INITIAL_FILTER_VALUE: SmartFilterValue = {
    search: '',
    filters: {},
    sort: 'default',
};

function matchesPlantFilters(
    plant: PlantCardData,
    filters: Record<string, string[]>,
    keys: Map<string, string>,
    query: string,
): boolean {
    if (query && !(keys.get(plant.slug) ?? '').includes(query)) return false;
    if (filters.category?.length && !filters.category.includes(plant.category)) return false;
    if (filters.water?.length && !filters.water.includes(plant.care.waterNeed)) return false;
    if (filters.sunlight?.length && !filters.sunlight.some((s) => plant.care.sunlight.includes(s as never))) {
        return false;
    }
    if (filters.space?.length && !filters.space.some((s) => plant.care.spaces.includes(s as never))) {
        return false;
    }
    if (filters.careLevel?.length && !filters.careLevel.includes(plant.care.careLevel)) return false;
    if (filters.origin?.length && !filters.origin.includes(plant.originInSyria)) return false;
    if (filters.safety?.length) {
        const wantSafe = filters.safety[0] === 'safe';
        if (plant.care.petAndChildSafe !== wantSafe) return false;
    }
    if (filters.pot?.length) {
        const wantPot = filters.pot[0] === 'yes';
        if (plant.care.potFriendly !== wantPot) return false;
    }
    return true;
}

export default function GharsIndex({ plants, stats, campaignsCount = 0, sources, partners }: GharsHubProps) {
    const [value, setValue] = useState<SmartFilterValue>(INITIAL_FILTER_VALUE);

    const keys = useMemo(() => new Map(plants.map((p) => [p.slug, searchKey(p)])), [plants]);

    const facets = useMemo<SmartFilterFacet[]>(() => {
        const count = (pred: (p: PlantCardData) => boolean) => plants.filter(pred).length;

        return [
            {
                key: 'category',
                label: 'الفئة',
                aliases: ['التصنيف', 'النوع'],
                selectionMode: 'multiple',
                options: CATEGORIES.map((c) => ({
                    value: c,
                    label: CATEGORY_LABELS[c],
                    count: count((p) => p.category === c),
                })).filter((o) => o.count > 0),
            },
            {
                key: 'water',
                label: 'الماء',
                aliases: ['الري', 'مياه'],
                selectionMode: 'multiple',
                options: WATER_NEEDS.map((w) => ({
                    value: w,
                    label: WATER_LABELS[w],
                    count: count((p) => p.care.waterNeed === w),
                })),
            },
            {
                key: 'sunlight',
                label: 'الشمس',
                aliases: ['الإضاءة', 'الضوء'],
                selectionMode: 'multiple',
                options: SUNLIGHT_LEVELS.map((s) => ({
                    value: s,
                    label: SUNLIGHT_LABELS[s],
                    count: count((p) => p.care.sunlight.includes(s)),
                })),
            },
            {
                key: 'space',
                label: 'المكان',
                aliases: ['مكان الزراعة', 'الزراعة'],
                selectionMode: 'multiple',
                options: SPACES.map((s) => ({
                    value: s,
                    label: SPACE_LABELS[s],
                    count: count((p) => p.care.spaces.includes(s)),
                })),
            },
            {
                key: 'careLevel',
                label: 'العناية',
                aliases: ['المستوى', 'الصعوبة'],
                selectionMode: 'multiple',
                options: CARE_LEVELS.map((l) => ({
                    value: l,
                    label: CARE_LEVEL_LABELS[l],
                    count: count((p) => p.care.careLevel === l),
                })),
            },
            {
                key: 'origin',
                label: 'الأصل',
                aliases: ['سوريا', 'الموطن'],
                selectionMode: 'multiple',
                options: ORIGINS.map((o) => ({
                    value: o,
                    label: ORIGIN_LABELS[o],
                    count: count((p) => p.originInSyria === o),
                })),
            },
            {
                key: 'safety',
                label: 'الأمان',
                aliases: ['الأطفال', 'الحيوانات', 'السمية'],
                selectionMode: 'single',
                options: [
                    {
                        value: 'safe',
                        label: 'آمن للأطفال والحيوانات',
                        count: count((p) => p.care.petAndChildSafe),
                    },
                    {
                        value: 'caution',
                        label: 'يتطلب حذراً (سام/شوكي)',
                        count: count((p) => !p.care.petAndChildSafe),
                    },
                ],
            },
            {
                key: 'pot',
                label: 'الأصيص',
                aliases: ['الحاوية', 'أصيص'],
                selectionMode: 'single',
                options: [
                    { value: 'yes', label: 'ينجح في الأصيص', count: count((p) => p.care.potFriendly) },
                    { value: 'no', label: 'يفضّل الأرض المفتوحة', count: count((p) => !p.care.potFriendly) },
                ],
            },
        ];
    }, [plants]);

    const categoryFacet = facets[0];
    const selectedCategories = value.filters.category ?? [];

    const visible = useMemo(() => {
        const q = normalizeArabic(value.search);
        return plants.filter((p) => matchesPlantFilters(p, value.filters, keys, q));
    }, [plants, keys, value]);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    title="غرس — نباتات سوريا المنزلية"
                    subtitle="دليل نباتي موثّق المصادر ومحرك للزراعة المنزلية"
                    description="دليل توعوي لأبرز النباتات المتوفرة والقابلة للزراعة المنزلية في سوريا، من الأعشاب والورد الشامي إلى الأشجار المثمرة ونباتات الظل. تصفّح بيانات كل نبات أو جرّب محرك الزراعة المنزلية ليرتّب لك الأنسب حسب محافظتك ومكانك وأسلوب معيشتك."
                    divider
                />

                <PageBody className="space-y-6 pt-6">
                    <section
                        aria-labelledby="ghars-advisor-banner"
                        className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:flex-row sm:items-center"
                    >
                        <div className="space-y-1">
                            <h2
                                id="ghars-advisor-banner"
                                className="flex items-center gap-2 text-base font-bold text-foreground"
                            >
                                <Sprout className="h-5 w-5 text-primary" aria-hidden="true" />
                                محتار شو تزرع ببيتك؟
                            </h2>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                أجب عن بضعة أسئلة حول موقعك وظروف الزراعة وأهدافك، لتكتشف النباتات السورية الأكثر ملاءمة
                                لبيئتك، مع توصيات ونصائح عملية تساعدك على زراعتها والعناية بها.
                            </p>
                        </div>
                        <Button asChild className="shrink-0 gap-2">
                            <Link href="/ghars/advisor" prefetch>
                                <Compass className="h-4 w-4" aria-hidden="true" />
                                ابدأ محرك الاقتراحات
                            </Link>
                        </Button>
                    </section>

                    <div className="grid gap-4 lg:grid-cols-2">
                        <section
                            aria-labelledby="ghars-campaigns-banner"
                            className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border/70 bg-card p-5 sm:flex-row sm:items-center lg:flex-col lg:items-start"
                        >
                            <div className="space-y-1">
                                <h2
                                    id="ghars-campaigns-banner"
                                    className="flex items-center gap-2 text-base font-bold text-foreground"
                                >
                                    <TreePine className="h-5 w-5 text-primary" aria-hidden="true" />
                                    الحملات الوطنية للتشجير والغرس
                                </h2>
                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    تابع حملات التشجير والغرس النشطة في المحافظات السورية
                                    {campaignsCount > 0 ? ` (${campaignsCount} حملات ومبادرات مرصودة)` : ''}، مع أعداد الغراس
                                    المستهدفة والمزروعة وروابط المتابعة الموثّقة.
                                </p>
                            </div>
                            <Button variant="outline" asChild className="shrink-0 gap-2">
                                <Link href="/ghars/campaigns" prefetch>
                                    <TreePine className="h-4 w-4" aria-hidden="true" />
                                    تصفّح الحملات الوطنية
                                </Link>
                            </Button>
                        </section>

                        <section
                            aria-labelledby="ghars-vegetation-banner"
                            className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border/70 bg-card p-5 sm:flex-row sm:items-center lg:flex-col lg:items-start"
                        >
                            <div className="space-y-1">
                                <h2
                                    id="ghars-vegetation-banner"
                                    className="flex items-center gap-2 text-base font-bold text-foreground"
                                >
                                    <Layers className="h-5 w-5 text-primary" aria-hidden="true" />
                                    الغطاء النباتي في سوريا
                                </h2>
                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    خريطة تفاعلية للغطاء الأرضي بدقة 10 أمتار (FAO 2024)، ورصد الحالة الراهنة للجفاف
                                    والاخضرار، وسجل خسارة الغطاء الشجري 2001–2025 ضمن أطلس سوريا.
                                </p>
                            </div>
                            <Button variant="outline" asChild className="shrink-0 gap-2">
                                <Link href="/atlas/vegetation" prefetch>
                                    <Layers className="h-4 w-4" aria-hidden="true" />
                                    استكشف الغطاء النباتي في أطلس سوريا
                                </Link>
                            </Button>
                        </section>
                    </div>

                    <section aria-label="إحصائيات دليل غرس" className="rounded-2xl border border-border/70 bg-card p-5">
                        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                            <div>
                                <dt className="text-muted-foreground">النباتات في الدليل</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.total}</dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">أصيلة في سوريا</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.native}</dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">
                                    {stats.plantNow > 0 ? 'تُغرس هذا الشهر' : 'فصيلة نباتية'}
                                </dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    {stats.plantNow > 0 ? stats.plantNow : stats.families}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">مصدر علمي مفتوح</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.sources}</dd>
                            </div>
                        </dl>
                    </section>

                    <div className="rounded-xl border border-input bg-card shadow-sm transition-colors focus-within:border-foreground/25">
                        <div
                            className="flex flex-nowrap gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-border/70 p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible"
                            role="group"
                            aria-label="تصفية حسب الفئة"
                        >
                            {[{ value: 'all', label: 'الكل', count: plants.length }, ...categoryFacet.options].map(
                                (option) => {
                                    const active =
                                        option.value === 'all'
                                            ? selectedCategories.length === 0
                                            : selectedCategories.includes(option.value);
                                    return (
                                        <FilterChip
                                            key={option.value}
                                            active={active}
                                            activeVariant="outline"
                                            className={cn(
                                                'min-h-9 shrink-0 gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shadow-none transition-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-1 focus-visible:ring-border',
                                                active
                                                    ? 'border-foreground/15 bg-muted/60 text-foreground'
                                                    : 'border-border/70 bg-transparent text-muted-foreground',
                                            )}
                                            onClick={() => {
                                                if (option.value === 'all') {
                                                    const nextFilters = { ...value.filters };
                                                    delete nextFilters.category;
                                                    setValue({ ...value, filters: nextFilters });
                                                } else {
                                                    setValue(toggleFilterValue(value, categoryFacet, option.value));
                                                }
                                            }}
                                        >
                                            {option.label}
                                            <span className="text-xs tabular-nums">{option.count}</span>
                                        </FilterChip>
                                    );
                                },
                            )}
                        </div>
                        <SmartFilterSearch
                            embedded
                            mobileFiltersScroll
                            facets={facets}
                            value={value}
                            onChange={setValue}
                            placeholder="ابحث بالاسم العربي أو العلمي أو أضف تصفية (مثل الماء: قليل الماء)..."
                            ariaLabel="ابحث وصفّ النباتات"
                        />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                        <p
                            className="me-auto min-w-0 text-sm text-muted-foreground"
                            role="status"
                            aria-live="polite"
                            aria-atomic="true"
                        >
                            {visible.length === plants.length
                                ? `عدد النباتات: ${plants.length}`
                                : `النباتات المعروضة: ${visible.length} من أصل ${plants.length}`}
                        </p>
                    </div>

                    {visible.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
                            <p>لا يوجد نبات يطابق هذا البحث أو التصفيات الحالية.</p>
                            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setValue(INITIAL_FILTER_VALUE)}
                                >
                                    مسح التصفيات
                                </Button>
                                <Button variant="ghost" size="sm" asChild className="gap-1.5 text-primary">
                                    <a href={suggestionUrl()} target="_blank" rel="noopener noreferrer">
                                        <Plus className="h-4 w-4" aria-hidden="true" />
                                        اقترح إضافة هذا النبات
                                        <span className="sr-only">(يفتح في نافذة جديدة)</span>
                                    </a>
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {visible.map((plant, index) => (
                                <PlantCard key={plant.slug} plant={plant} priority={index < EAGER_CARDS} />
                            ))}
                            <li className="group relative flex min-h-[16rem] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-muted/20 p-6 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background">
                                <span
                                    aria-hidden="true"
                                    className="flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-primary/40 bg-background text-primary transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                                >
                                    <Plus className="h-5 w-5" />
                                </span>
                                <div className="space-y-1">
                                    <h3 className="text-base font-bold text-foreground">
                                        <a
                                            href={suggestionUrl()}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                                        >
                                            اقترح إضافة نبات
                                            <span className="sr-only"> (يفتح في نافذة جديدة)</span>
                                        </a>
                                    </h3>
                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                        لم تجد نباتاً سورياً أو منزلياً تبحث عنه؟ شاركنا اسمه لنوثّقه ونضيفه إلى دليل
                                        غرس.
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                    إرسال اقتراح
                                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                            </li>
                        </ul>
                    )}

                    <section aria-labelledby="ghars-sources" className="mt-10 rounded-2xl border border-border/70 bg-card p-6">
                        <div className="flex items-start gap-3">
                            <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                            <div className="min-w-0 space-y-3">
                                <h2 id="ghars-sources" className="text-base font-bold text-foreground">
                                    المصادر المفتوحة وحقوق البيانات
                                </h2>
                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    تعتمد بيانات التصنيف والانتشار ومتطلبات الحرارة والنمو في هذا الدليل على قواعد بيانات
                                    نباتية وزراعية مفتوحة المصدر وموثّقة، وتُعرض الصور برخص حرة من ويكيميديا كومنز مع حفظ
                                    كامل حقوق المصوّرين. كل صفحة نبات تذكر مصادرها الدقيقة بالروابط.
                                </p>
                                <ul className="space-y-1.5 text-sm">
                                    {sources.map((src) => (
                                        <li key={src.url}>
                                            <a
                                                href={src.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-foreground underline decoration-dotted underline-offset-4 hover:text-primary"
                                            >
                                                <span dir="ltr" className="text-start">
                                                    {src.title}
                                                </span>
                                                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                                                <span className="sr-only">(يفتح في نافذة جديدة)</span>
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                                {partners.length > 0 && (
                                    <div className="border-t border-border/60 pt-3">
                                        <h3 className="text-sm font-semibold text-foreground">شركاء البيانات</h3>
                                        <ul className="mt-1.5 space-y-1.5 text-sm">
                                            {partners.map((partner) => (
                                                <li key={partner.id}>
                                                    <a
                                                        href={partner.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1.5 text-primary underline decoration-dotted underline-offset-4"
                                                    >
                                                        <span>{partner.nameAr}</span>
                                                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                    </a>
                                                    {partner.noteAr && (
                                                        <span className="text-muted-foreground"> — {partner.noteAr}</span>
                                                    )}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>
                </PageBody>
            </div>
        </MainLayout>
    );
}
