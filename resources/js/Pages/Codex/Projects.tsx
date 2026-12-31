import { useEffect, useMemo, useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import { ArrowUpDown, Code2, Plus } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import SmartFilterSearch from '@/Components/SmartFilterSearch';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { normalizeArabic } from '@/Lib/arabic';
import type { SmartFilterFacet, SmartFilterValue } from '@/Lib/smartFilterSearch';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import DirectorySuggestionDialog from '@/Domain/suggestions/DirectorySuggestionDialog';
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';
import {
    buildCodexUrlSearch,
    CODEX_CATEGORIES,
    CODEX_CATEGORY_LABELS,
    CODEX_SORT_LABELS,
    CODEX_STATUSES,
    CODEX_STATUS_LABELS,
    formatCodexDate,
    formatCodexNumber,
    matchesProjectFilters,
    parseCodexUrlState,
    projectSearchKey,
    sortProjects,
} from '@/Domain/codex/data';
import type { CodexProject, CodexProjectsPageProps } from '@/Domain/codex/types';
import { CodexSubNav } from './_components/CodexSubNav';
import { ProjectCard } from './_components/ProjectCard';

function readInitialFilters(pageUrl: string): SmartFilterValue {
    const parsed = parseCodexUrlState(new URL(pageUrl, 'https://syrian.zone').search);
    const filters: Record<string, string[]> = {};
    if (parsed.category.length) filters.category = parsed.category;
    if (parsed.language.length) filters.language = parsed.language;
    if (parsed.help.length) filters.help = parsed.help;
    if (parsed.status.length) filters.status = parsed.status;
    if (parsed.license.length) filters.license = parsed.license;

    return { search: parsed.query, filters, sort: parsed.sort };
}

export default function CodexProjects({
    projects,
    synced_at,
}: CodexProjectsPageProps) {
    const { url: pageUrl } = usePage();
    const [filterValue, setFilterValue] = useState(() => readInitialFilters(pageUrl));
    const [suggestOpen, setSuggestOpen] = useState(false);
    useAutoOpenSuggestion(() => setSuggestOpen(true));

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const nextSearch = buildCodexUrlSearch({
            tab: 'projects',
            query: filterValue.search,
            category: filterValue.filters.category,
            language: filterValue.filters.language,
            help: filterValue.filters.help,
            status: filterValue.filters.status,
            license: filterValue.filters.license,
            sort: filterValue.sort,
        });
        const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
        if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
            router.replace({ url: nextUrl, preserveState: true, preserveScroll: true });
        }
    }, [filterValue]);

    const searchKeys = useMemo(
        () => new Map(projects.map((p) => [p.slug, projectSearchKey(p)])),
        [projects],
    );

    const availableLanguages = useMemo(() => {
        const counts = new Map<string, number>();
        for (const p of projects) {
            const set = new Set(
                [p.primary_language, ...p.languages].filter((l): l is string => Boolean(l)),
            );
            for (const lang of set) {
                counts.set(lang, (counts.get(lang) ?? 0) + 1);
            }
        }
        return [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([value, count]) => ({ value, label: value, count }));
    }, [projects]);

    const availableLicenses = useMemo(() => {
        const counts = new Map<string, number>();
        for (const p of projects) {
            if (!p.license) continue;
            counts.set(p.license, (counts.get(p.license) ?? 0) + 1);
        }
        return [...counts.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([value, count]) => ({ value, label: value, count }));
    }, [projects]);

    const facets = useMemo<SmartFilterFacet[]>(() => {
        const count = (pred: (p: CodexProject) => boolean) => projects.filter(pred).length;

        return [
            {
                key: 'category',
                label: 'التصنيف',
                aliases: ['الفئة', 'النوع'],
                selectionMode: 'multiple',
                options: CODEX_CATEGORIES.map((c) => ({
                    value: c,
                    label: CODEX_CATEGORY_LABELS[c],
                    count: count((p) => p.category === c),
                })).filter((o) => o.count > 0),
            },
            {
                key: 'language',
                label: 'اللغة',
                aliases: ['البرمجة', 'التقنية'],
                selectionMode: 'multiple',
                options: availableLanguages,
            },
            {
                key: 'help',
                label: 'المساهمة',
                aliases: ['متطوعين', 'مساهمين'],
                selectionMode: 'single',
                options: [
                    {
                        value: 'yes',
                        label: 'يبحث عن مساهمين',
                        count: count((p) => p.looking_for_contributors),
                    },
                ],
            },
            {
                key: 'status',
                label: 'الحالة',
                selectionMode: 'multiple',
                options: CODEX_STATUSES.map((s) => ({
                    value: s,
                    label: CODEX_STATUS_LABELS[s],
                    count: count((p) => p.status === s),
                })).filter((o) => o.count > 0),
            },
            ...(availableLicenses.length > 0
                ? [
                      {
                          key: 'license',
                          label: 'الترخيص',
                          selectionMode: 'multiple' as const,
                          options: availableLicenses,
                      },
                  ]
                : []),
        ];
    }, [projects, availableLanguages, availableLicenses]);

    const sortOptions = useMemo(
        () =>
            (Object.keys(CODEX_SORT_LABELS) as Array<keyof typeof CODEX_SORT_LABELS>).map(
                (value) => ({ value, label: CODEX_SORT_LABELS[value] }),
            ),
        [],
    );

    const filteredProjects = useMemo(() => {
        const query = normalizeArabic(filterValue.search);
        const matched = projects.filter((p) =>
            matchesProjectFilters(p, filterValue.filters, searchKeys, query),
        );
        return sortProjects(matched, filterValue.sort);
    }, [projects, filterValue, searchKeys]);

    const { visibleItems, hasMore, remaining, showMore } = useProgressiveList(filteredProjects, {
        initial: 11,
        step: 12,
        resetKey: `${filterValue.search}|${JSON.stringify(filterValue.filters)}|${filterValue.sort}`,
    });

    const suggestionTargets = useMemo(
        () => projects.map((p) => ({ id: p.slug, label: p.name_ar, subtitle: p.github_repo ?? p.name })),
        [projects],
    );

    const suggestionCategories = useMemo(
        () => CODEX_CATEGORIES.map((c) => ({ id: c, label: CODEX_CATEGORY_LABELS[c] })),
        [],
    );

    const syncedLabel = formatCodexDate(synced_at);

    return (
        <MainLayout>
            <PageHeader
                breadcrumbs={[
                    { label: 'مجتمع كوديكس', href: '/codex' },
                    { label: 'دليل المشاريع' },
                ]}
                title="دليل المشاريع السورية مفتوحة المصدر"
                description="تصفّح المشاريع السورية مفتوحة المصدر حسب التصنيف ولغة البرمجة والترخيص والمشاريع الباحثة عن مساهمين."
                footer={<CodexSubNav active="projects" />}
                divider
            />

            <PageBody className="space-y-6 pt-6">
                {/* Search & Sort Controls: merged on mobile, equal-height sibling cards on desktop */}
                <div className="flex flex-col max-lg:divide-y max-lg:divide-border/60 max-lg:overflow-hidden max-lg:rounded-xl max-lg:border max-lg:border-input max-lg:bg-card max-lg:shadow-sm lg:flex-row lg:items-stretch lg:gap-3">
                    <div className="flex min-w-0 flex-1 items-center lg:rounded-xl lg:border lg:border-input lg:bg-card lg:shadow-sm lg:transition-colors lg:focus-within:border-foreground/25">
                        <SmartFilterSearch
                            embedded
                            className="w-full"
                            value={filterValue}
                            onChange={setFilterValue}
                            facets={facets}
                            placeholder="ابحث باسم المشروع، اللغة البرمجية، التصنيف أو اسم المشرف..."
                        />
                    </div>

                    <div className="flex shrink-0 items-center px-2 py-1.5 lg:rounded-xl lg:border lg:border-input lg:bg-card lg:px-2 lg:shadow-sm">
                        <Select
                            value={filterValue.sort}
                            onValueChange={(sort) => setFilterValue((prev) => ({ ...prev, sort }))}
                        >
                            <SelectTrigger
                                className="h-9 w-full border-0 bg-transparent px-2 text-sm shadow-none focus:ring-0 lg:w-[175px]"
                                aria-label="ترتيب المشاريع"
                            >
                                <div className="flex items-center gap-1.5">
                                    <ArrowUpDown
                                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <SelectValue />
                                </div>
                            </SelectTrigger>
                            <SelectContent>
                                {sortOptions.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {/* Projects List Header & Grid */}
                <section aria-labelledby="codex-projects-list-heading" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2
                            id="codex-projects-list-heading"
                            className="text-base font-bold text-foreground"
                        >
                            المشاريع المدرجة ({formatCodexNumber(filteredProjects.length)})
                        </h2>
                        {syncedLabel && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                                آخر تحديث للبيانات: {syncedLabel}
                            </span>
                        )}
                    </div>

                    {visibleItems.length === 0 ? (
                        <Card className="border-dashed border-border/80 bg-muted/20">
                            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                                <Code2 className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                                <div className="space-y-1">
                                    <h3 className="text-base font-bold text-foreground">
                                        لا توجد مشاريع مطابقة لخيارات البحث
                                    </h3>
                                    <p className="text-sm text-muted-foreground">
                                        جرّب إزالة بعض الفلاتر أو اقترح مشروعاً سورياً مفتوح المصدر لإضافته.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center justify-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                            setFilterValue({ search: '', filters: {}, sort: 'featured' })
                                        }
                                    >
                                        إعادة ضبط الفلاتر
                                    </Button>
                                    <Button type="button" size="sm" onClick={() => setSuggestOpen(true)}>
                                        <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                                        اقترح مشروعاً
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                                <div className="group relative flex h-full min-h-[15rem] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background">
                                    <span
                                        aria-hidden="true"
                                        className="flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-primary/40 bg-background text-primary transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                                    >
                                        <Plus className="h-5 w-5" />
                                    </span>
                                    <div className="space-y-1">
                                        <h3 className="text-base font-bold text-foreground">
                                            <button
                                                type="button"
                                                onClick={() => setSuggestOpen(true)}
                                                className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                                            >
                                                اقترح مشروعاً
                                            </button>
                                        </h3>
                                        <p className="text-xs leading-relaxed text-muted-foreground">
                                            لديك مشروع سوري مفتوح المصدر أو تعرف مستودعاً يستحق الإضافة؟ شاركنا رابطه لنراجعه ونضيفه إلى الدليل.
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                        إرسال اقتراح
                                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                    </span>
                                </div>

                                {visibleItems.map((project) => (
                                    <ProjectCard key={project.slug} project={project} />
                                ))}
                            </div>

                            {hasMore && (
                                <div className="flex justify-center pt-2">
                                    <Button type="button" variant="outline" onClick={showMore}>
                                        عرض المزيد ({formatCodexNumber(remaining)} مشروعاً متبقياً)
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                </section>
            </PageBody>

            <DirectorySuggestionDialog
                module="codex"
                open={suggestOpen}
                onOpenChange={setSuggestOpen}
                targets={suggestionTargets}
                categories={suggestionCategories}
            />
        </MainLayout>
    );
}
