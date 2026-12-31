import { useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import { BriefcaseBusiness, Edit3, ExternalLink, Eye, EyeOff, Inbox, Plus, RefreshCw } from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import DirectoryLoadMore from '@/Components/directory/DirectoryLoadMore';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { useDirectory } from '@/Components/directory/useDirectory';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { jobsAdminApi, type AdminJob, type AdminJobSource } from '@/Domain/jobs/api';
import { jobPlaceLabel } from '@/Domain/jobs/jobs';
import { jobFieldLabel } from '@/Domain/jobs/vocabulary';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';
import JobDialog from './_components/JobDialog';
import { SourcesTable } from './_components/SourcesTable';

interface AdminJobsProps {
    jobs: AdminJob[];
    sources: AdminJobSource[];
    pendingSuggestionsCount?: number;
}

type Tab = 'suggestions' | 'jobs' | 'sources';

const searchText = (job: AdminJob) =>
    `${job.title} ${job.organization} ${job.unit ?? ''} ${jobPlaceLabel(job) ?? ''} ${job.slug}`;

const countBadge = 'h-5 min-w-5 px-1.5 text-[11px] tabular-nums';
const tabClass = 'flex items-center gap-1.5 rounded-lg font-bold';

export default function JobsAdminIndex({ jobs, sources, pendingSuggestionsCount: initialPending = 0 }: AdminJobsProps) {
    const can = useCan();
    const canEdit = can('jobs.edit');
    const canToggle = can('jobs.toggle');

    const [tab, setTab] = useState<Tab>('suggestions');
    const [pending, setPending] = useState(initialPending);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [selected, setSelected] = useState<AdminJob | null>(null);
    const [togglingSlug, setTogglingSlug] = useState<string | null>(null);

    useEffect(() => setPending(initialPending), [initialPending]);

    const directory = useDirectory<AdminJob>({ items: jobs, searchText, pageSize: 50 });
    const failing = sources.filter((source) => source.error !== null).length;

    const openDialog = (job: AdminJob | null) => {
        setSelected(job);
        setDialogOpen(true);
    };

    const openTarget = (slug: string) => {
        setTab('jobs');
        directory.setQuery(slug);
        const job = jobs.find((candidate) => candidate.slug === slug);
        if (job && canEdit) openDialog(job);
    };

    useEffect(() => {
        const slug = new URLSearchParams(window.location.search).get('edit');
        if (slug) openTarget(slug);
        // Run once on initial load to honour ?edit=<slug> deep links from the inbox.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const toggle = async (job: AdminJob) => {
        setTogglingSlug(job.slug);
        try {
            notify.success(await jobsAdminApi.toggle(job.slug, !job.is_active));
            router.reload({ only: ['jobs'] });
        } catch (err) {
            notify.error(apiErrorMessage(err, 'تعذّر تحديث حالة الظهور'));
        } finally {
            setTogglingSlug(null);
        }
    };

    return (
        <AdminLayout
            title="إدارة فرص العمل"
            subtitle="مراجعة اقتراحات الزوار، وإضافة الوظائف يدوياً، ومتابعة قراءة صفحات التوظيف الرسمية كل يوم."
            activeSection="jobs"
            publicHref="/jobs"
            publicLabel="عرض فرص العمل"
            actions={
                can('jobs.create') ? (
                    <Button size="sm" onClick={() => openDialog(null)} className="gap-2">
                        <Plus className="size-4" aria-hidden="true" />
                        <span>إضافة وظيفة جديدة</span>
                    </Button>
                ) : undefined
            }
        >
            <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="w-full">
                <TabsList className="grid w-full max-w-xl grid-cols-3 rounded-xl bg-muted/60 p-1">
                    <TabsTrigger value="suggestions" className={tabClass}>
                        <Inbox className="size-4 max-sm:hidden" aria-hidden="true" />
                        <span>الاقتراحات</span>
                        {pending > 0 && <Badge className={countBadge}>{pending}</Badge>}
                    </TabsTrigger>
                    <TabsTrigger value="jobs" className={tabClass}>
                        <BriefcaseBusiness className="size-4 max-sm:hidden" aria-hidden="true" />
                        <span>الوظائف</span>
                        <Badge variant="secondary" className={countBadge}>
                            {jobs.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="sources" className={tabClass}>
                        <RefreshCw className="size-4 max-sm:hidden" aria-hidden="true" />
                        <span>المصادر</span>
                        {failing > 0 && (
                            <Badge variant="destructive" className={countBadge}>
                                {failing}
                            </Badge>
                        )}
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="suggestions" className="mt-6">
                    <SuggestionsReviewPanel
                        module="jobs"
                        canReview={canEdit}
                        onPendingCountChange={setPending}
                        onEditTarget={openTarget}
                    />
                </TabsContent>

                <TabsContent value="jobs" className="mt-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <DirectorySearch
                            value={directory.query}
                            onChange={directory.setQuery}
                            ariaLabel="ابحث في الوظائف"
                            placeholder="ابحث بالمسمى أو الجهة أو المعرّف..."
                            className="w-full max-w-md"
                        />
                        <DirectoryResultCount>{`المعروض: ${directory.total} من أصل ${jobs.length}`}</DirectoryResultCount>
                    </div>

                    <Card className="overflow-hidden">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>الوظيفة</TableHead>
                                    <TableHead>المجال</TableHead>
                                    <TableHead>المكان</TableHead>
                                    <TableHead>آخر موعد</TableHead>
                                    <TableHead>المصدر</TableHead>
                                    <TableHead className="text-end">إجراءات</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {directory.visible.map((job) => (
                                    <TableRow key={job.slug} className={job.is_active && job.is_open ? undefined : 'bg-muted/35'}>
                                        <TableCell className="min-w-48">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-semibold text-foreground">{job.title}</span>
                                                {!job.is_open && <Badge variant="outline">مغلقة</Badge>}
                                                {!job.is_active && <Badge variant="outline">مخفية</Badge>}
                                            </div>
                                            <div className="text-xs text-muted-foreground">{job.organization}</div>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-sm">{jobFieldLabel(job.field)}</TableCell>
                                        <TableCell className="text-sm">{jobPlaceLabel(job) ?? '—'}</TableCell>
                                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                                            {job.deadline ? formatGregorianSyrianShort(job.deadline) : '—'}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <Badge variant="secondary">{job.origin === 'sync' ? 'آلي' : 'يدوي'}</Badge>
                                        </TableCell>
                                        <TableCell className="text-end">
                                            <div className="inline-flex items-center gap-1">
                                                <Button asChild variant="ghost" size="icon">
                                                    <a
                                                        href={job.url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        aria-label={`فتح الإعلان: ${job.title}`}
                                                        title="فتح الإعلان"
                                                    >
                                                        <ExternalLink className="size-4" aria-hidden="true" />
                                                    </a>
                                                </Button>
                                                {canEdit && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => openDialog(job)}
                                                        aria-label={`تعديل: ${job.title}`}
                                                        title="تعديل"
                                                    >
                                                        <Edit3 className="size-4" aria-hidden="true" />
                                                    </Button>
                                                )}
                                                {canToggle && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={togglingSlug === job.slug}
                                                        onClick={() => void toggle(job)}
                                                        aria-label={job.is_active ? `إخفاء: ${job.title}` : `إظهار: ${job.title}`}
                                                        title={job.is_active ? 'إخفاء' : 'إظهار'}
                                                    >
                                                        {job.is_active ? (
                                                            <EyeOff className="size-4" aria-hidden="true" />
                                                        ) : (
                                                            <Eye className="size-4" aria-hidden="true" />
                                                        )}
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                    {directory.hasMore && <DirectoryLoadMore onClick={directory.loadMore} />}
                </TabsContent>

                <TabsContent value="sources" className="mt-6">
                    <SourcesTable sources={sources} />
                </TabsContent>
            </Tabs>

            <JobDialog open={dialogOpen} onOpenChange={setDialogOpen} job={selected} />
        </AdminLayout>
    );
}
