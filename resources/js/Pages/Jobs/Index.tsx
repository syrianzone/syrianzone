import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { BriefcaseBusiness, ExternalLink, Plus } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { SectionCredit } from '@/Components/SectionCredit';
import { DirectoryFacetFilter } from '@/Components/directory/DirectoryFacetFilter';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import DirectoryLoadMore from '@/Components/directory/DirectoryLoadMore';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import { CardGrid, PageBody, PageHeader, SplitLayout } from '@/Components/layout';
import NotifyLink from '@/Components/NotifyLink';
import { Button } from '@/Components/ui/button';
import {
    deadlineLabel,
    groupJobs,
    jobCountLabel,
    jobPlaceLabel,
    jobRegion,
    NO_DEADLINE,
    regionLabel,
    tally,
    type Job,
    type JobPortal,
} from '@/Domain/jobs/jobs';
import {
    JOB_EMPLOYMENT_TYPES,
    JOB_FIELDS,
    JOB_ORG_TYPE_PLURALS,
    JOB_ORG_TYPES,
    jobFieldLabel,
    jobOrgTypeLabel,
    type JobTerm,
} from '@/Domain/jobs/vocabulary';
import type { SuggestionTargetOption } from '@/Domain/suggestions/types';
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';
import { formatSyrianDateTime } from '@/Lib/syrian-date';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { cn } from '@/Lib/utils';
import { JobCard } from './_components/JobCard';
import { JobsMap } from './_components/JobsMap';

const DirectorySuggestionDialog = lazy(() => import('@/Domain/suggestions/DirectorySuggestionDialog'));

interface JobsIndexProps {
    jobs: Job[];
    portals: JobPortal[];
    /** The server's Syrian calendar day (YYYY-MM-DD). */
    today: string;
    /** When the official pages were last read; null before the first check. */
    checkedAt: string | null;
}

const PAGE_SIZE = 24;

/** The facet with a control of its own on the page: the map. */
const REGION = 'region';

const searchText = (job: Job) =>
    [job.title, job.organization, job.unit, jobPlaceLabel(job), jobFieldLabel(job.field), jobOrgTypeLabel(job.org_type)]
        .filter(Boolean)
        .join(' ');

const asTarget = (job: Job): SuggestionTargetOption => ({ id: job.slug, label: job.title, subtitle: job.organization });

/** The vocabulary's terms some open job uses, in the vocabulary's order. */
const usedTerms = (terms: readonly JobTerm[], jobs: readonly Job[], keyOf: (job: Job) => string | null) =>
    terms
        .filter((term) => jobs.some((job) => keyOf(job) === term.key))
        .map((term) => ({ value: term.key, label: term.labelAr }));

/** A filter is worth showing when some choice in it leaves jobs out. */
const narrows = (facet: DirectoryFacet<Job>, jobs: readonly Job[]) =>
    facet.options.length > 1 || (facet.options.length === 1 && jobs.some((job) => facet.valueOf(job) === null));

const noteLink = 'underline underline-offset-2 hover:text-foreground';

export default function JobsIndex({ jobs, portals, today, checkedAt }: JobsIndexProps) {
    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);
    /** Phones only: the map starts folded there, so the search and the jobs come first. */
    const [mapOpen, setMapOpen] = useState(false);

    const regions = useMemo(() => tally(jobs, jobRegion), [jobs]);
    const organizations = useMemo(() => tally(jobs, (job) => job.organization), [jobs]);

    const facets = useMemo<DirectoryFacet<Job>[]>(
        () => [
            { key: 'field', label: 'المجال', options: usedTerms(JOB_FIELDS, jobs, (job) => job.field), valueOf: (job) => job.field },
            {
                key: 'deadline',
                label: 'آخر موعد للتقديم',
                // Nearest day first; NO_DEADLINE sorts after every date.
                options: [...new Set(jobs.map((job) => job.deadline ?? NO_DEADLINE))]
                    .sort()
                    .map((key) => ({ value: key, label: deadlineLabel(key, today) })),
                valueOf: (job) => job.deadline ?? NO_DEADLINE,
            },
            {
                key: 'organization',
                label: 'الجهة',
                options: organizations.map(({ key }) => ({ value: key, label: key })),
                valueOf: (job) => job.organization,
            },
            {
                key: 'org_type',
                label: 'نوع الجهة',
                options: usedTerms(JOB_ORG_TYPES, jobs, (job) => job.org_type),
                valueOf: (job) => job.org_type,
            },
            {
                key: 'employment_type',
                label: 'نوع العمل',
                options: usedTerms(JOB_EMPLOYMENT_TYPES, jobs, (job) => job.employment_type),
                valueOf: (job) => job.employment_type,
            },
            {
                key: REGION,
                label: 'المكان',
                options: regions.map(({ key }) => ({ value: key, label: regionLabel(key) })),
                valueOf: jobRegion,
            },
        ],
        [jobs, organizations, regions, today],
    );

    const directory = useDirectory<Job>({ items: jobs, searchText, facets, pageSize: 0 });
    const grouped = useMemo(() => groupJobs(directory.results), [directory.results]);
    const resetKey = `${directory.query}\u0000${JSON.stringify(directory.filters)}`;
    const progressive = useProgressiveList(grouped, { initial: PAGE_SIZE, step: PAGE_SIZE, resetKey });
    const choose = (facet: string, values: string[]) => directory.setFilters({ ...directory.filters, [facet]: values });
    const chosen = (facet: string) => directory.filters[facet] ?? [];
    const chosenRegions = chosen(REGION);
    const { countsFor } = directory;
    const counts = useMemo(() => new Map(facets.map(({ key }) => [key, countsFor(key)])), [facets, countsFor]);
    const countsOf = (facet: string) => counts.get(facet) ?? new Map<string, number>();

    const suggest = (target: SuggestionTargetOption | null) => {
        setSuggestionTarget(target);
        setSuggestionOpen(true);
    };
    useAutoOpenSuggestion((targetId) => {
        const job = targetId ? jobs.find((candidate) => candidate.slug === targetId) : undefined;
        suggest(job ? asTarget(job) : null);
    });

    const portalGroups = JOB_ORG_TYPES.map((type) => ({
        key: type.key,
        portals: portals.filter((portal) => portal.org_type === type.key),
    })).filter((group) => group.portals.length > 0);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    title="فرص العمل"
                    description="وظائف مفتوحة في الوزارات والهيئات الحكومية والمنظمات السورية من صفحاتها الرسمية، مع روابط بوابات توظيف أخرى."
                    actions={
                        <>
                            <NotifyLink />
                            <Button type="button" size="sm" onClick={() => suggest(null)} className="gap-1.5">
                                <Plus className="size-4" aria-hidden="true" />
                                <span>إضافة وظيفة أو اقتراح تعديل</span>
                            </Button>
                        </>
                    }
                    divider
                />

                <PageBody className="grid gap-8 pt-6 pb-4">
                    <SplitLayout
                        side="start"
                        sticky
                        className="lg:grid-cols-[20rem_minmax(0,1fr)]"
                        aside={
                            jobs.length > 0 && (
                                <section
                                    aria-labelledby="jobs-map"
                                    className="grid gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4"
                                >
                                    <SectionHeading
                                        id="jobs-map"
                                        className="[&_h2]:text-lg"
                                        action={
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="lg:hidden"
                                                aria-expanded={mapOpen}
                                                aria-controls="jobs-map-panel"
                                                onClick={() => setMapOpen(!mapOpen)}
                                            >
                                                {mapOpen
                                                    ? 'إخفاء الخريطة'
                                                    : chosenRegions.length === 1
                                                      ? `الخريطة: ${regionLabel(chosenRegions[0])}`
                                                      : chosenRegions.length > 1
                                                        ? `الخريطة: ${chosenRegions.length} أماكن`
                                                        : 'عرض الخريطة'}
                                            </Button>
                                        }
                                    >
                                        أماكن العمل
                                    </SectionHeading>
                                    <div id="jobs-map-panel" className={cn(!mapOpen && 'max-lg:hidden')}>
                                        <JobsMap
                                            regions={regions}
                                            counts={countsOf(REGION)}
                                            selected={chosenRegions}
                                            onSelect={(next) => choose(REGION, next)}
                                        />
                                    </div>
                                </section>
                            )
                        }
                    >
                        <section aria-labelledby="jobs-list" className="grid min-w-0 gap-4">
                            <SectionHeading id="jobs-list">الوظائف المفتوحة</SectionHeading>
                            <DirectorySearch
                                value={directory.query}
                                onChange={directory.setQuery}
                                ariaLabel="ابحث في الوظائف"
                                placeholder="ابحث بالمسمى أو الجهة أو المدينة..."
                            />
                            <div role="group" aria-label="تصفية الوظائف" className="flex flex-wrap items-center gap-2">
                                {facets
                                    .filter((facet) => facet.key !== REGION && narrows(facet, jobs))
                                    .map((facet) => (
                                        <DirectoryFacetFilter
                                            key={facet.key}
                                            label={facet.label}
                                            options={facet.options}
                                            multiple
                                            counts={countsOf(facet.key)}
                                            value={chosen(facet.key)}
                                            onChange={(values) => choose(facet.key, values)}
                                        />
                                    ))}
                            </div>
                            <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
                                <DirectoryResultCount>
                                    {directory.isFiltered
                                        ? grouped.length < directory.total
                                            ? `${jobCountLabel(grouped.length)} (${directory.total} شاغراً في المحافظات) من أصل ${jobs.length}`
                                            : `${jobCountLabel(directory.total)} من أصل ${jobs.length}`
                                        : grouped.length < jobs.length
                                          ? `${jobCountLabel(grouped.length)} (${jobs.length} شاغراً في المحافظات) لدى ${organizations.length} من الجهات`
                                          : `${jobCountLabel(jobs.length)} لدى ${organizations.length} من الجهات`}
                                </DirectoryResultCount>
                                {directory.isFiltered && (
                                    <Button type="button" variant="ghost" size="sm" onClick={directory.clear}>
                                        مسح التصفية
                                    </Button>
                                )}
                            </div>

                            {directory.total === 0 ? (
                                <DirectoryEmptyState
                                    icon={BriefcaseBusiness}
                                    title={jobs.length === 0 ? 'لا وظائف مفتوحة الآن' : 'لا وظائف بهذا الاختيار'}
                                    description={
                                        jobs.length === 0
                                            ? 'نراجع صفحات التوظيف الرسمية كل يوم، وتظهر الشواغر الجديدة هنا.'
                                            : 'غيّر البحث أو التصفية لترى وظائف أخرى.'
                                    }
                                    directory={directory}
                                />
                            ) : (
                                <CardGrid columns={2}>
                                    {progressive.visibleItems.map((group) => (
                                        <JobCard
                                            key={group.key}
                                            job={group.primary}
                                            variants={group.variants}
                                            today={today}
                                            onSuggestEdit={(item) => suggest(asTarget(item))}
                                        />
                                    ))}
                                </CardGrid>
                            )}
                            {progressive.hasMore && (
                                <>
                                    <div ref={progressive.sentinelRef} aria-hidden="true" />
                                    <DirectoryLoadMore onClick={progressive.showMore} className="mt-4 pb-2" />
                                </>
                            )}
                        </section>
                    </SplitLayout>

                    {portalGroups.length > 0 && (
                        <section aria-labelledby="jobs-portals" className="grid gap-4 border-t border-border pt-6">
                            <SectionHeading
                                id="jobs-portals"
                                description="جهات تنشر شواغرها على صفحات لا نستطيع قراءتها آلياً. افتحها مباشرة."
                            >
                                صفحات توظيف أخرى
                            </SectionHeading>
                            <div className="grid gap-5 sm:grid-cols-2">
                                {portalGroups.map((group) => (
                                    <div key={group.key} className="grid content-start gap-2">
                                        <h3 className="text-sm font-bold text-foreground">{JOB_ORG_TYPE_PLURALS[group.key]}</h3>
                                        <ul className="flex flex-wrap gap-2">
                                            {group.portals.map((portal) => (
                                                <li key={portal.url}>
                                                    <a
                                                        href={portal.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary/50"
                                                    >
                                                        <span>{portal.name}</span>
                                                        <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                                        <span className="sr-only">(يُفتح في نافذة جديدة)</span>
                                                    </a>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}

                    <div className="grid gap-4">
                        <p className="text-xs leading-relaxed text-muted-foreground">
                            الوظائف منقولة عن المواقع الرسمية لجهات مدرجة في{' '}
                            <Link href="/sites" className={noteLink}>
                                دليل المواقع
                            </Link>{' '}
                            و
                            <Link href="/ministries" className={noteLink}>
                                وزارات سوريا
                            </Link>{' '}
                            و
                            <Link href="/syofficial" className={noteLink}>
                                الحسابات الرسمية
                            </Link>{' '}
                            ومن مرصد{' '}
                            <a href="https://jard.chat/jobs" target="_blank" rel="noopener noreferrer" className={noteLink}>
                                جَرد (jard.chat)
                                <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                            </a>
                            ، وتُراجَع كل يوم.
                            {checkedAt && (
                                <>
                                    {' '}
                                    آخر مراجعة: <time dateTime={checkedAt}>{formatSyrianDateTime(checkedAt)}</time>.
                                </>
                            )}{' '}
                            المرجع هو الإعلان الأصلي، والتقديم يتم لدى الجهة نفسها.
                        </p>
                        <SectionCredit by="mohamadNour" />
                    </div>
                </PageBody>
            </div>

            {suggestionOpen && (
                <Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="jobs"
                        open={suggestionOpen}
                        onOpenChange={setSuggestionOpen}
                        defaultKind={suggestionTarget ? 'edit' : 'add'}
                        fixedTarget={suggestionTarget}
                        targets={jobs.map(asTarget)}
                    />
                </Suspense>
            )}
        </MainLayout>
    );
}
