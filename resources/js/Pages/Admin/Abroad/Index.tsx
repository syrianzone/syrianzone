import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/Components/admin/AdminLayout';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { useDirectory } from '@/Components/directory/useDirectory';
import { Badge } from '@/Components/ui/badge';
import { Card } from '@/Components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { abroadKind } from '@/Domain/abroad/vocabulary';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';
import { ExternalLink, Globe2, Inbox } from 'lucide-react';

interface AdminAbroadCountry {
    id: number;
    slug: string;
    name_ar: string;
    name_en: string;
    is_active: boolean;
}

interface AdminAbroadResource {
    slug: string;
    country_slug: string | null;
    country_name_ar: string | null;
    kind: string;
    name_ar: string;
    name_original: string | null;
    publisher: string | null;
    url: string;
    verified_at: string | null;
    link_status: string | null;
    link_http_status: number | null;
    link_checked_at: string | null;
    is_active: boolean;
}

interface AdminAbroadProps {
    countries: AdminAbroadCountry[];
    resources: AdminAbroadResource[];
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
    pendingSuggestionsCount: initialPendingSuggestionsCount = 0,
}: AdminAbroadProps) {
    const can = useCan();
    const canReview = can('abroad.edit');

    const [activeTab, setActiveTab] = useState<'suggestions' | 'resources'>('suggestions');
    const [highlightedSlug, setHighlightedSlug] = useState<string | null>(null);
    const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(initialPendingSuggestionsCount);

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
        if (editSlug) {
            setActiveTab('resources');
            setHighlightedSlug(editSlug);
            directory.setQuery(editSlug);
        }
        // Run once on initial load to honour ?edit=<slug> deep links from the inbox.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleOpenTarget = (targetId: string) => {
        setActiveTab('resources');
        setHighlightedSlug(targetId);
        directory.setQuery(targetId);
    };

    const brokenCount = useMemo(
        () => resources.filter((r) => r.link_status === 'broken').length,
        [resources],
    );

    return (
        <AdminLayout
            title="إدارة دليل السوريين في الخارج"
            subtitle={`مراجعة اقتراحات الزوار ومتابعة حالة الروابط عبر ${countries.length} بلداً و${resources.length} مصدراً.`}
            activeSection="abroad"
            publicHref="/abroad"
            publicLabel="عرض دليل السوريين في الخارج"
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
                        canReview={canReview}
                        onPendingCountChange={setPendingSuggestionsCount}
                        onEditTarget={handleOpenTarget}
                    />
                </TabsContent>

                <TabsContent value="resources" className="mt-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <DirectorySearch
                            value={directory.query}
                            onChange={(next) => {
                                setHighlightedSlug(null);
                                directory.setQuery(next);
                            }}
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
                                    <TableHead className="text-end">الرابط</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredResources.map((resource) => {
                                    const kind = abroadKind(resource.kind);
                                    const isHighlighted = highlightedSlug === resource.slug;
                                    return (
                                        <TableRow
                                            key={resource.slug}
                                            className={isHighlighted ? 'bg-primary/10' : undefined}
                                        >
                                            <TableCell className="min-w-0">
                                                <div className="font-semibold text-foreground">{resource.name_ar}</div>
                                                {resource.publisher && (
                                                    <div className="text-xs text-muted-foreground">
                                                        {resource.publisher}
                                                    </div>
                                                )}
                                                <div dir="ltr" className="text-end font-mono text-[11px] text-muted-foreground">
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
                                                <a
                                                    href={resource.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-xs text-primary underline underline-offset-2"
                                                >
                                                    <span>فتح</span>
                                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                                </a>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </Card>
                </TabsContent>
            </Tabs>
        </AdminLayout>
    );
}
