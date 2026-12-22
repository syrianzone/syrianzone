import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, router, usePage, useRemember } from '@inertiajs/react';
import MainLayout from '@/Layouts/MainLayout';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import SmartFilterSearch from '@/Components/SmartFilterSearch';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { ChartColumn, LayoutGrid, List, Plus, SearchX } from 'lucide-react';
import { PageBody, PageHeader } from '@/Components/layout';
import NotifyLink from '@/Components/NotifyLink';
import { ProgressiveListFooter } from '@/Components/directory/ProgressiveListFooter';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { consumeQueryParams } from '@/Lib/authRedirect';
import { toggleFilterValue, type SmartFilterValue } from '@/Lib/smartFilterSearch';
import { cn } from '@/Lib/utils';
import PromiseCard, { type PromiseCardLayout } from './_components/PromiseCard';
const PromiseCharts = React.lazy(() => import('./_components/PromiseCharts'));
const SuggestPromiseDialog = React.lazy(() => import('./_components/SuggestPromiseDialog'));
import type { SuggestPromiseMeta } from './_components/SuggestPromiseDialog';
import Scoreboard from './_components/Scoreboard';
import { activeScoreboardState, filterPromises, matchesState, narrowFromChart, promiseFilterFacets, promiseListUrl, readPromiseFilters, selectScoreboardState, SORT_OPTIONS, visiblePromises, type PromiseFilterOptions } from './_lib/filters';
import type { PromiseCardData, PromiseStats } from '@/Domain/promises/types';

const LAYOUT_KEY = 'promises-layout';
const LAYOUT_OPTIONS = [
    { value: 'grid', label: 'عرض كبطاقات', icon: LayoutGrid },
    { value: 'list', label: 'عرض كقائمة', icon: List },
    { value: 'charts', label: 'عرض كرسوم بيانية', icon: ChartColumn },
] as const;

/** Two card layouts, plus the same filtered promises drawn as charts. */
type PromiseView = PromiseCardLayout | 'charts';

interface Props {
    promises: PromiseCardData[];
    stats: PromiseStats;
    filters: PromiseFilterOptions;
    dueSoonDays: number;
    suggestMeta?: SuggestPromiseMeta;
}

const DEFAULT_SUGGEST_META: SuggestPromiseMeta = {
    venues: ['speech', 'interview', 'press', 'statement', 'social', 'other'],
    earliestDate: '2024-12-08',
    today: new Date().toISOString().slice(0, 10),
};

export default function PromisesIndex({ promises, stats, filters, dueSoonDays, suggestMeta = DEFAULT_SUGGEST_META }: Props) {
    const [suggestOpen, setSuggestOpen] = useState(false);

    useEffect(() => {
        const { suggest } = consumeQueryParams(['suggest']);
        if (suggest === '1') {
            setSuggestOpen(true);
        }
    }, []);
    const page = usePage();
    const facets = useMemo(() => promiseFilterFacets(filters), [filters]);
    // Remember free text alongside URL filters when navigating Back/Forward.
    const initialValue = useMemo(() => readPromiseFilters(page.url, facets), [page.url, facets]);
    const [value, setValue] = useRemember<SmartFilterValue>(initialValue, 'promises.filters');
    const base = useMemo(() => filterPromises(promises, value), [promises, value]);
    const visible = useMemo(() => visiblePromises(base, value, dueSoonDays), [base, value, dueSoonDays]);
    const progressive = useProgressiveList(visible, {
        initial: 18,
        step: 24,
        resetKey: `${value.search}|${value.sort}|${JSON.stringify(value.filters)}`,
    });
    const stateFacet = useMemo(() => facets.find((facet) => facet.key === 'state'), [facets]);
    const searchFacets = useMemo(() => facets.filter((facet) => facet.key !== 'state'), [facets]);
    const stateOptions = useMemo(() => stateFacet?.options.map((option) => ({
        ...option, count: base.filter((p) => matchesState(p, option.value, dueSoonDays)).length,
    })) ?? [], [stateFacet, base, dueSoonDays]);
    const { state: selectedStates = [], ...searchFilters } = value.filters;
    const searchValue = { ...value, filters: searchFilters };
    const listUrl = promiseListUrl(value);
    const filtersRef = useRef<HTMLDivElement>(null);
    // Read after mount (localStorage) so the server render and first client render match.
    const [layout, setLayout] = useState<PromiseView>('grid');

    useEffect(() => {
        try {
            const saved = localStorage.getItem(LAYOUT_KEY);
            if (saved === 'list' || saved === 'charts') setLayout(saved);
        } catch {
            /* storage unavailable: the grid stays the default */
        }
    }, []);

    function changeLayout(next: PromiseView) {
        setLayout(next);
        try {
            localStorage.setItem(LAYOUT_KEY, next);
        } catch {
            /* storage unavailable: the choice is just not remembered */
        }
    }

    useEffect(() => {
        const url = new URL(page.url, window.location.origin);
        if (!url.searchParams.has('q')) return;
        url.searchParams.delete('q');
        router.replace({ url: `${url.pathname}${url.search}${url.hash}`, preserveState: true, preserveScroll: true });
    }, [page.url]);

    function changeFilters(next: SmartFilterValue) {
        const previousUrl = promiseListUrl(value);
        setValue(next);
        const url = promiseListUrl(next);
        if (url === previousUrl) return;
        // page.url may lag behind a rapid second selection; compare local values.
        router.replace({ url, preserveState: true, preserveScroll: true });
    }

    const resetFilters = () => changeFilters({ search: '', filters: {}, sort: value.sort });

    function showScoreboardState(state: string | null) {
        changeFilters(selectScoreboardState(value, state));
        // Bring the results up when they start low on screen (phones, mostly).
        const box = filtersRef.current;
        if (!box || box.getBoundingClientRect().bottom <= window.innerHeight * 0.7) return;
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        box.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }

    return (
        <MainLayout>
            <PageHeader
                title="عداد الوعود"
                description="سجل علني لما وعد به المسؤولون السوريون منذ 8 كانون الأول 2024، بالمصدر والتاريخ والموعد، مع عدّاد لكل وعد يبيّن ما بقي من الوقت أو ما مضى على انقضائه."
                divider
                actions={
                    <>
                        <NotifyLink />
                        <Button type="button" size="sm" className="h-9 gap-1.5" onClick={() => setSuggestOpen(true)}>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            <span>اقترح وعداً</span>
                        </Button>
                    </>
                }
            />

            <PageBody className="pt-6 space-y-6">

                <Scoreboard stats={stats} active={activeScoreboardState(value)} onSelect={showScoreboardState} />

                <div ref={filtersRef} className="scroll-mt-20 rounded-xl border border-input bg-card shadow-sm transition-colors focus-within:border-foreground/25">
                    <div className="flex flex-nowrap gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-border/70 p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible" role="group" aria-label="تصفية حسب الحالة">
                        {[{ value: 'all', label: 'الكل', count: base.length }, ...stateOptions].map((option) => {
                            const active = option.value === 'all' ? selectedStates.length === 0 : selectedStates.includes(option.value);
                            return (
                                <FilterChip key={option.value} active={active} activeVariant="outline"
                                    className={cn(
                                        'min-h-9 shrink-0 gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shadow-none transition-none focus:ring-0 focus:ring-offset-0 focus-visible:ring-1 focus-visible:ring-border',
                                        active ? 'border-foreground/15 bg-muted/60 text-foreground'
                                            : 'border-border/70 bg-transparent text-muted-foreground',
                                    )}
                                    onClick={() => {
                                        if (option.value === 'all') changeFilters(searchValue);
                                        else if (stateFacet) changeFilters(toggleFilterValue(value, stateFacet, option.value));
                                    }}>
                                    {option.label}
                                    <span className="text-xs tabular-nums">{option.count}</span>
                                </FilterChip>
                            );
                        })}
                    </div>
                    <SmartFilterSearch
                        embedded
                        mobileFiltersScroll
                        facets={searchFacets} value={value}
                        onChange={changeFilters}
                        placeholder="ابحث بالعنوان أو اسم المسؤول..." ariaLabel="ابحث في الوعود"
                    />
                </div>

                <div className="flex items-center justify-between gap-3">
                    <p className="me-auto min-w-0 text-sm text-muted-foreground" role="status" aria-live="polite" aria-atomic="true">
                        {visible.length === promises.length ? `عدد الوعود: ${promises.length}` : `الوعود المعروضة: ${visible.length} من أصل ${promises.length}`}
                    </p>
                    <Select value={value.sort} onValueChange={(sort) => changeFilters({ ...value, sort })}>
                        <SelectTrigger aria-label="ترتيب الوعود"
                            className="h-10 w-auto shrink-0 gap-2 border-0 px-1.5 text-muted-foreground shadow-none focus:ring-0 focus-visible:ring-1 focus-visible:ring-border focus-visible:ring-offset-0">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent align="end">
                            {SORT_OPTIONS.map((option) => (
                                <SelectItem key={option.value} value={option.value}
                                    className="focus:bg-muted/50 focus:text-foreground data-[highlighted]:bg-muted/50 data-[highlighted]:text-foreground">
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <div role="group" aria-label="طريقة العرض" className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border/70 p-0.5">
                        {LAYOUT_OPTIONS.map(({ value: option, label, icon: Icon }) => (
                            <Button key={option} variant="ghost" size="icon" aria-label={label} title={label}
                                aria-pressed={layout === option} onClick={() => changeLayout(option)}
                                className={cn('h-8 w-8 focus-visible:ring-1 focus-visible:ring-border focus-visible:ring-offset-0',
                                    layout === option ? 'bg-foreground/10 text-foreground' : 'text-muted-foreground')}>
                                <Icon aria-hidden="true" />
                            </Button>
                        ))}
                    </div>
                </div>

                {visible.length > 0 ? (
                    layout === 'charts' ? (
                        <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">جارٍ تحميل الرسوم البيانية…</div>}>
                            <PromiseCharts promises={visible} returnUrl={listUrl}
                                canFilter={(key, id) => narrowFromChart(value, key, id) !== null}
                                onFilter={(key, id) => changeFilters(narrowFromChart(value, key, id) ?? value)} />
                        </Suspense>
                    ) : (
                        <>
                        <div className={layout === 'list' ? 'flex flex-col gap-2 sm:gap-3' : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'}>
                            {progressive.visibleItems.map((p) => <PromiseCard key={p.id} promise={p} returnUrl={listUrl} layout={layout} />)}
                        </div>
                        <ProgressiveListFooter
                            hasMore={progressive.hasMore}
                            remaining={progressive.remaining}
                            onShowMore={progressive.showMore}
                            sentinelRef={progressive.sentinelRef}
                        />
                        </>
                    )
                ) : (
                    <Card>
                        <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
                            <SearchX className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                            <p className="font-semibold text-foreground">
                                {promises.length === 0 ? 'لم يُنشر أي وعد بعد' : 'لا توجد وعود تطابق هذه التصفية'}
                            </p>
                            {promises.length > 0 && <Button variant="outline" onClick={resetFilters}>إعادة ضبط التصفية</Button>}
                        </CardContent>
                    </Card>
                )}

                <Accordion type="single">
                    <AccordionItem value="method">
                        <AccordionTrigger>كيف يعمل العداد؟</AccordionTrigger>
                        <AccordionContent>
                            <ul className="list-disc space-y-2 ps-5 text-sm leading-relaxed text-muted-foreground">
                                <li>نُدرج الوعود العلنية فقط: منشورات المسؤولين ومقابلاتهم ومؤتمراتهم الصحفية وخطاباتهم وبياناتهم الرسمية، ولكل وعد مصدر واحد على الأقل مع نسخة مؤرشفة متى أمكن.</li>
                                <li>حين يذكر المسؤول موعداً غير دقيق (مثل «قبل الصيف») نحوّله إلى تاريخ محدد ونعرض عبارته الأصلية وطريقة التحويل إلى جانبه. وإن لم يذكر موعداً نعدّ الأيام منذ إطلاق الوعد.</li>
                                <li>حين ينقضي الموعد دون حكم يظهر الوعد «متأخراً». لا يتحول أي وعد إلى «لم يتحقق» تلقائياً، بل يحكم المحررون بمصدر موثّق، ويُسجَّل كل تغيير في الحالة علناً.</li>
                                <li>إذا أعاد المسؤول الوعد بموعد جديد يُسجَّل وعداً جديداً مرتبطاً بالأصلي، ويُعلَّم الأصلي «أُجّل».</li>
                                <li>يمكن لأي مستخدم مسجّل اقتراح وعد أو إرسال تحديث أو الإبلاغ عن خطأ، ولا يُنشر شيء قبل مراجعة المحررين.</li>
                            </ul>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>

                {promises.length > 0 && (
                    <section
                        aria-labelledby="all-promises-index-heading"
                        className="border-t border-border pt-8 [content-visibility:auto] [contain-intrinsic-size:auto_500px]"
                    >
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <h2
                                id="all-promises-index-heading"
                                className="text-lg font-bold text-foreground"
                            >
                                فهرس جميع الوعود الحكومية
                            </h2>
                            <span className="text-xs tabular-nums text-muted-foreground">
                                {promises.length} وعداً
                            </span>
                        </div>
                        <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 [&_a]:inline-block [&_a]:max-w-full [&_a]:truncate [&_a]:py-0.5 [&_a]:font-medium [&_a]:text-foreground [&_a]:underline-offset-4 [&_a:hover]:text-primary [&_a:hover]:underline [&_a:focus-visible]:outline-none [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-ring">
                            {promises.map((p) => (
                                <li key={p.id} className="min-w-0">
                                    <Link href={`/promises/${p.number}`}>
                                        {p.title}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </PageBody>

            {suggestOpen && (
                <Suspense fallback={null}>
                    <SuggestPromiseDialog
                        open={suggestOpen}
                        onOpenChange={setSuggestOpen}
                        venues={suggestMeta.venues}
                        earliestDate={suggestMeta.earliestDate}
                        today={suggestMeta.today}
                    />
                </Suspense>
            )}
        </MainLayout>
    );
}
