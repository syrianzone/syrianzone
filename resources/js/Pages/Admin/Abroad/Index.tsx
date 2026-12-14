import { useEffect, useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import AdminLayout from '@/Components/admin/AdminLayout';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { useDirectory } from '@/Components/directory/useDirectory';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import {
    abroadAdminApi,
    type AdminAbroadCountry,
    type AdminAbroadOfficialEntity,
    type AdminAbroadResource,
} from '@/Domain/abroad/api';
import { abroadKind } from '@/Domain/abroad/vocabulary';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';
import { Edit3, ExternalLink, Eye, EyeOff, Globe2, Inbox, Plus } from 'lucide-react';
import ResourceDialog from './_components/ResourceDialog';

interface AdminAbroadProps {
    countries: AdminAbroadCountry[];
    resources: AdminAbroadResource[];
    officialEntities?: AdminAbroadOfficialEntity[];
    pendingSuggestionsCount?: number;
}

const resourceSearchText = (r: AdminAbroadResource) =>
    `${r.name_ar} ${r.name_original ?? ''} ${r.publisher ?? ''} ${r.country_name_ar ?? 'عام'} ${r.slug}`;

function linkStatusBadge(status: string | null, httpStatus: number | null) {
    if (!status) {
        return <Badge variant="outline">لم يُفحص بعد</Badge>;
    }
    if (status === 'ok') {
        return <Badge variant="secondary">سليم{httpStatus ? ` (${httpStatus})` : ''}</Badge>;
    }
    if (status === 'broken') {
        return <Badge variant="destructive">معطّل{httpStatus ? ` (${httpStatus})` : ''}</Badge>;
    }
    return <Badge variant="outline">{status}</Badge>;
}

export default function AbroadAdminIndex({
    countries,
    resources,
    officialEntities = [],
    pendingSuggestionsCount: initialPendingSuggestionsCount = 0,
}: AdminAbroadProps) {
    const can = useCan();
    const canCreate = can('abroad.create');
    const canEdit = can('abroad.edit');
    const canToggle = can('abroad.toggle');

    const [activeTab, setActiveTab] = useState<'suggestions' | 'resources'>('suggestions');
    const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(initialPendingSuggestionsCount);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [selectedResource, setSelectedResource] = useState<AdminAbroadResource | null>(null);
    const [togglingSlug, setTogglingSlug] = useState<string | null>(null);

    useEffect(() => {
        setPendingSuggestionsCount(initialPendingSuggestionsCount);
    }, [initialPendingSuggestionsCount]);

    const directory = useDirectory<AdminAbroadResource>({
        items: resources,
        searchText: resourceSearchText,
    });

    const filteredResources = directory.results;

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const editSlug = params.get('edit');
        if (!editSlug) return;
        const target = resources.find((r) => r.slug === editSlug);
        setActiveTab('resources');
        directory.setQuery(editSlug);
        if (target && canEdit) {
            setSelectedResource(target);
            setDialogOpen(true);
        }
        // Run once on initial load to honour ?edit=<slug> deep links from the inbox.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleOpenTarget = (targetId: string) => {
        const target = resources.find((r) => r.slug === targetId);
        setActiveTab('resources');
        directory.setQuery(targetId);
        if (target && canEdit) {
            setSelectedResource(target);
            setDialogOpen(true);
        }
    };

    const handleToggle = async (resource: AdminAbroadResource) => {
        setTogglingSlug(resource.slug);
        try {
            const res = await abroadAdminApi.toggleResource(resource.slug, !resource.is_active);
            notify.success(res.message);
            router.reload({ only: ['resources'] });
        } catch (err) {
            notify.error(apiErrorMessage(err, 'تعذّر تحديث حالة الظهور'));
        } finally {
            setTogglingSlug(null);
        }
    };

    const brokenCount = useMemo(
        () => resources.filter((r) => r.link_status === 'broken').length,
        [resources],
    );

    const entityById = useMemo(
        () => new Map(officialEntities.map((entity) => [entity.id, entity])),
        [officialEntities],
    );

    return (
        <AdminLayout
            title="إدارة دليل السوريين في الخارج"
            subtitle={`إدارة المصادر ومراجعة اقتراحات الزوار ومتابعة حالة الروابط عبر ${countries.length} بلداً و${resources.length} مصدراً.`}
            activeSection="abroad"
            publicHref="/abroad"
            publicLabel="عرض دليل السوريين في الخارج"
            actions={
                canCreate ? (
                    <Button
                        size="sm"
                        onClick={() => {
                            setSelectedResource(null);
                            setDialogOpen(true);
                        }}
                        className="gap-2"
                    >
                        <Plus className="size-4" aria-hidden="true" />
                        <span>إضافة مصدر جديد</span>
                    </Button>
                ) : undefined
            }
        >
            <Tabs
                value={activeTab}
                onValueChange={(value) => setActiveTab(value as 'suggestions' | 'resources')}
                className="w-full"
            >
                <TabsList className="grid w-full max-w-md grid-cols-2 rounded-xl bg-muted/60 p-1">
                    <TabsTrigger value="suggestions" className="flex items-center gap-1.5 rounded-lg font-bold">
                        <Inbox className="size-4" aria-hidden="true" />
                        <span>الاقتراحات</span>
                        {pendingSuggestionsCount > 0 && (
                            <Badge variant="default" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                                {pendingSuggestionsCount}
                            </Badge>
                        )}
                    </TabsTrigger>
                    <TabsTrigger value="resources" className="flex items-center gap-1.5 rounded-lg font-bold">
                        <Globe2 className="size-4" aria-hidden="true" />
                        <span>المصادر</span>
                        <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                            {resources.length}
                        </Badge>
                        {brokenCount > 0 && (
                            <Badge variant="destructive" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                                {brokenCount}
                            </Badge>
                        )}
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="suggestions" className="mt-6">
                    <SuggestionsReviewPanel
                        module="abroad"
                        canReview={canEdit}
                        onPendingCountChange={setPendingSuggestionsCount}
                        onEditTarget={handleOpenTarget}
                    />
                </TabsContent>

                <TabsContent value="resources" className="mt-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <DirectorySearch
                            value={directory.query}
                            onChange={directory.setQuery}
                            ariaLabel="ابحث في مصادر دليل السوريين في الخارج"
                            placeholder="ابحث بالاسم أو البلد أو المعرّف..."
                            className="w-full max-w-md"
                        />
                        <DirectoryResultCount>
                            {`المعروض: ${filteredResources.length} من أصل ${resources.length} مصدر`}
                        </DirectoryResultCount>
                    </div>

                    <Card className="overflow-hidden">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>المصدر</TableHead>
                                    <TableHead>البلد</TableHead>
                                    <TableHead>التصنيف</TableHead>
                                    <TableHead>حالة الرابط</TableHead>
                                    <TableHead>آخر تحقق</TableHead>
                                    <TableHead className="text-end">إجراءات</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredResources.map((resource) => {
                                    const kind = abroadKind(resource.kind);
                                    const linkedEntity = resource.official_entity_id
                                        ? entityById.get(resource.official_entity_id)
                                        : undefined;
                                    return (
                                        <TableRow
                                            key={resource.slug}
                                            className={!resource.is_active ? 'bg-muted/35' : undefined}
                                        >
                                            <TableCell className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-semibold text-foreground">
                                                        {resource.name_ar}
                                                    </span>
                                                    {resource.official_entity_id && (
                                                        <Badge variant="secondary" className="font-normal">
                                                            مرتبط: {linkedEntity?.name_ar || linkedEntity?.name || resource.official_entity_id}
                                                        </Badge>
                                                    )}
                                                    {!resource.is_active && <Badge variant="outline">مخفي</Badge>}
                                                </div>
                                                {resource.publisher && (
                                                    <div className="text-xs text-muted-foreground">
                                                        {resource.publisher}
                                                    </div>
                                                )}
                                                <div
                                                    dir="ltr"
                                                    className="text-end font-mono text-[11px] text-muted-foreground"
                                                >
                                                    {resource.slug}
                                                </div>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm">
                                                {resource.country_name_ar ?? 'لكل السوريين'}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <Badge variant="outline">{kind?.badgeAr ?? resource.kind}</Badge>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                {linkStatusBadge(resource.link_status, resource.link_http_status)}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                                                {resource.verified_at
                                                    ? formatGregorianSyrianShort(resource.verified_at)
                                                    : '—'}
                                            </TableCell>
                                            <TableCell className="text-end">
                                                <div className="inline-flex items-center gap-1">
                                                    <Button asChild variant="ghost" size="icon">
                                                        <a
                                                            href={resource.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            aria-label={`فتح الموقع: ${resource.name_ar}`}
                                                            title="فتح الموقع"
                                                        >
                                                            <ExternalLink className="size-4" aria-hidden="true" />
                                                        </a>
                                                    </Button>
                                                    {canEdit && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            onClick={() => {
                                                                setSelectedResource(resource);
                                                                setDialogOpen(true);
                                                            }}
                                                            aria-label={`تعديل: ${resource.name_ar}`}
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
                                                            disabled={togglingSlug === resource.slug}
                                                            onClick={() => void handleToggle(resource)}
                                                            aria-label={
                                                                resource.is_active
                                                                    ? `إخفاء: ${resource.name_ar}`
                                                                    : `إظهار: ${resource.name_ar}`
                                                            }
                                                            title={resource.is_active ? 'إخفاء' : 'إظهار'}
                                                        >
                                                            {resource.is_active ? (
                                                                <EyeOff className="size-4" aria-hidden="true" />
                                                            ) : (
                                                                <Eye className="size-4" aria-hidden="true" />
                                                            )}
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </Card>
                </TabsContent>
            </Tabs>

            <ResourceDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                resource={selectedResource}
                countries={countries}
                officialEntities={officialEntities}
            />
        </AdminLayout>
    );
}
