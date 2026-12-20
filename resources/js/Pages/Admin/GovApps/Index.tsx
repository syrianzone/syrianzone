import React, { useState, useEffect } from 'react';
import { router } from '@inertiajs/react';
import AdminLayout from '@/Components/admin/AdminLayout';
import { Button } from '@/Components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { Badge } from '@/Components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { Card } from '@/Components/ui/card';
import { Switch } from '@/Components/ui/switch';
import { Plus, Edit3, Trash2, ArrowUpDown, Inbox, RotateCcw } from 'lucide-react';
import { notify } from '@/Lib/notify';
import { confirmDialog } from '@/Lib/confirm';
import AppDialog from './_components/AppDialog';
import SortableList from '@/Components/directory/SortableList';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { useDirectory } from '@/Components/directory/useDirectory';
import { useCan } from '@/Lib/useCan';
import { govAppsAdminApi } from '@/Domain/govapps/api';
import { DEFAULT_GOVAPP_ICON } from '@/Domain/govapps/media';
import type { GovApp, OfficialEntityOption } from '@/Domain/govapps/types';

interface AdminGovAppsProps {
    apps: GovApp[];
    trashedApps?: GovApp[];
    officialEntities?: OfficialEntityOption[];
    pendingSuggestionsCount?: number;
}

const appSearchText = (app: GovApp) => `${app.name} ${app.name_ar ?? ''} ${app.id}`;

export default function GovAppsAdminIndex({
    apps,
    trashedApps = [],
    officialEntities = [],
    pendingSuggestionsCount: initialPendingSuggestionsCount = 0,
}: AdminGovAppsProps) {

    // Each control is gated on the capability its route requires (routes/web.php).
    const can = useCan();
    const canCreate = can('govapps.create');
    const canEdit = can('govapps.edit');
    const canToggle = can('govapps.toggle');
    const canDelete = can('govapps.delete');
    const canRestore = canDelete && canEdit;
    const canReorder = can('govapps.reorder');

    const [activeTab, setActiveTab] = useState('list');
    const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(initialPendingSuggestionsCount);

    useEffect(() => {
        setPendingSuggestionsCount(initialPendingSuggestionsCount);
    }, [initialPendingSuggestionsCount]);

    // The public listing's search, so «احمد» finds «أحمد» here too.
    const directory = useDirectory<GovApp>({ items: apps, searchText: appSearchText });
    const filteredApps = directory.results;

    const [appDialogOpen, setAppDialogOpen] = useState(false);
    const [selectedApp, setSelectedApp] = useState<GovApp | null>(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const editId = params.get('edit');
        if (editId) {
            const target = apps.find((e) => e.id === editId);
            if (target) {
                setSelectedApp(target);
                setAppDialogOpen(true);
            }
        }
    }, [apps]);

    const handleEditTarget = (targetId: string) => {
        const target = apps.find((e) => e.id === targetId);
        if (!target) {
            notify.error('لم يتم العثور على التطبيق المطلوب');
            return;
        }
        setActiveTab('list');
        setSelectedApp(target);
        setAppDialogOpen(true);
    };

    const handleDeleteApp = async (appId: string) => {
        const ok = await confirmDialog({ title: 'حذف هذا التطبيق الحكومي؟', destructive: true, confirmText: 'حذف' });
        if (!ok) return;
        await govAppsAdminApi.deleteApp(appId);
    };

    const handleToggleApp = async (appId: string) => {
        await govAppsAdminApi.toggleApp(appId);
    };

    const handleRestoreApp = async (app: GovApp) => {
        const ok = await confirmDialog({
            title: `استعادة «${app.name_ar || app.name}»؟`,
            description: 'سيعود التطبيق إلى القائمة النشطة بحالته السابقة قبل الحذف.',
            confirmText: 'استعادة',
        });
        if (!ok) return;
        await govAppsAdminApi.restoreApp(app.id);
    };

    return (
        <AdminLayout
            title="إدارة دليل التطبيقات الحكومية"
            subtitle="تحكم كامل في التطبيقات والخدمات الإلكترونية الصادرة عن الجهات الحكومية السورية."
            activeSection="govapps"
            publicHref="/govapps"
            publicLabel="عرض التطبيقات الحكومية"
            actions={canCreate ? (
                <Button
                    size="sm"
                    onClick={() => {
                        setSelectedApp(null);
                        setAppDialogOpen(true);
                    }}
                    className="gap-2"
                >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>إضافة تطبيق جديد</span>
                </Button>
            ) : undefined}
        >
                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="flex flex-wrap h-auto w-fit max-w-full bg-muted/60 p-1 rounded-xl gap-1">
                        <TabsTrigger value="list" className="rounded-lg font-bold">قائمة التطبيقات</TabsTrigger>
                        <TabsTrigger value="reorder" className="rounded-lg font-bold flex items-center gap-1.5">
                            <ArrowUpDown className="w-4 h-4" />
                            <span>ترتيب العرض</span>
                        </TabsTrigger>
                        <TabsTrigger value="suggestions" className="rounded-lg font-bold flex items-center gap-1.5">
                            <Inbox className="w-4 h-4" />
                            <span>الاقتراحات</span>
                            {pendingSuggestionsCount > 0 && (
                                <Badge variant="default" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                                    {pendingSuggestionsCount}
                                </Badge>
                            )}
                        </TabsTrigger>
                        {trashedApps.length > 0 && (
                            <TabsTrigger value="trashed" className="rounded-lg font-bold flex items-center gap-1.5">
                                <Trash2 className="w-4 h-4" />
                                <span>المحذوفة</span>
                                <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                                    {trashedApps.length}
                                </Badge>
                            </TabsTrigger>
                        )}
                    </TabsList>

                    <TabsContent value="list" className="mt-6 space-y-4">
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                            <DirectorySearch
                                className="w-full sm:w-96"
                                value={directory.query}
                                onChange={directory.setQuery}
                                placeholder="ابحث بالاسم أو المعرف..."
                                ariaLabel="ابحث بالاسم أو المعرف..."
                            />

                            <DirectoryResultCount className="text-xs">
                                الإجمالي: {filteredApps.length} تطبيق
                            </DirectoryResultCount>
                        </div>

                        <Card className="overflow-hidden border">
                            <Table>
                                <TableHeader className="bg-muted/60">
                                    <TableRow>
                                        <TableHead className="font-bold">التطبيق</TableHead>
                                        <TableHead className="font-bold">المعرف</TableHead>
                                        <TableHead className="font-bold">الروابط المتاحة</TableHead>
                                        <TableHead className="font-bold">دليل SEO</TableHead>
                                        <TableHead className="font-bold">الحالة</TableHead>
                                        <TableHead className="text-end font-bold">الإجراءات</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredApps.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                                                لا توجد تطبيقات مطابقة للبحث.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredApps.map((item) => (
                                            <TableRow key={item.id} className="hover:bg-muted/30">
                                                <TableCell className="font-medium">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-xl overflow-hidden bg-muted flex-shrink-0 border flex items-center justify-center">
                                                            <img
                                                                src={item.icon || DEFAULT_GOVAPP_ICON}
                                                                alt=""
                                                                width={40}
                                                                height={40}
                                                                loading="lazy"
                                                                decoding="async"
                                                                className="w-full h-full object-cover"
                                                                onError={(e) => {
                                                                    (e.target as HTMLImageElement).src = DEFAULT_GOVAPP_ICON;
                                                                }}
                                                            />
                                                        </div>
                                                        <div>
                                                            <div className="text-foreground font-semibold text-sm">{item.name_ar || item.name}</div>
                                                            <div className="text-xs text-muted-foreground">{item.name}</div>
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-xs font-mono text-muted-foreground">
                                                    {item.id}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {item.links?.android && <Badge variant="outline" className="text-[10px] bg-success/10 text-foreground border-success/30">Android</Badge>}
                                                        {item.links?.apple && <Badge variant="outline" className="text-[10px] bg-muted text-foreground border-border">iOS</Badge>}
                                                        {item.links?.official && <Badge variant="outline" className="text-[10px] bg-info/10 text-foreground border-info/30">Website</Badge>}
                                                    </div>
                                                </TableCell>
                                                <TableCell>
                                                    {item.has_rich_guide ? (
                                                        <Badge variant="success">دليل SEO مكتمل</Badge>
                                                    ) : (
                                                        <Badge variant="warning">دليل ناقص — غير مفهرس مستقلاً</Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell>
                                                    <div className="flex items-center gap-2">
                                                        {canToggle && (
                                                            <Switch
                                                                checked={Boolean(item.is_active)}
                                                                onCheckedChange={() => void handleToggleApp(item.id)}
                                                                aria-label={`تبديل حالة ${item.name_ar || item.name}`}
                                                            />
                                                        )}
                                                        {item.is_active ? (
                                                            <Badge variant="success">مفعل</Badge>
                                                        ) : (
                                                            <Badge variant="secondary">مخفي</Badge>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-end">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {canEdit && (
                                                            <Button aria-label={`تعديل بيانات ${item.name_ar || item.name}`}
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={() => {
                                                                    setSelectedApp(item);
                                                                    setAppDialogOpen(true);
                                                                }}
                                                                title="تعديل البيانات"
                                                            >
                                                                <Edit3 className="w-4 h-4 text-muted-foreground hover:text-primary" aria-hidden="true" />
                                                            </Button>
                                                        )}
                                                        {canDelete && (
                                                            <Button aria-label={`حذف ${item.name_ar || item.name}`}
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={() => handleDeleteApp(item.id)}
                                                                title="حذف"
                                                            >
                                                                <Trash2 className="w-4 h-4 text-destructive" aria-hidden="true" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </Card>
                    </TabsContent>

                    <TabsContent value="reorder" className="mt-6">
                        <SortableList
                            items={apps.map((app) => ({ id: app.id, label: app.name_ar || app.name, subtitle: app.id, image: app.icon ?? undefined }))}
                            endpoint={govAppsAdminApi.reorderEndpoint()}
                            capability="govapps.reorder"
                            canReorder={canReorder}
                        />
                    </TabsContent>

                    <TabsContent value="suggestions" className="mt-6">
                        <SuggestionsReviewPanel
                            module="govapps"
                            canReview={can('govapps.edit')}
                            onPendingCountChange={setPendingSuggestionsCount}
                            onEditTarget={handleEditTarget}
                        />
                    </TabsContent>

                    {trashedApps.length > 0 && (
                        <TabsContent value="trashed" className="mt-6">
                            <Card className="overflow-hidden border">
                                <Table>
                                    <TableHeader className="bg-muted/60">
                                        <TableRow>
                                            <TableHead className="font-bold">التطبيق</TableHead>
                                            <TableHead className="font-bold">المعرف</TableHead>
                                            <TableHead className="font-bold">الحالة السابقة</TableHead>
                                            <TableHead className="text-end font-bold">الإجراءات</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {trashedApps.map((item) => (
                                            <TableRow key={item.id} className="bg-muted/20 hover:bg-muted/35">
                                                <TableCell className="font-medium">
                                                    <div className="text-foreground font-semibold text-sm">{item.name_ar || item.name}</div>
                                                    <div className="text-xs text-muted-foreground">{item.name}</div>
                                                </TableCell>
                                                <TableCell className="text-xs font-mono text-muted-foreground">
                                                    {item.id}
                                                </TableCell>
                                                <TableCell>
                                                    {item.is_active ? (
                                                        <Badge variant="success">مفعل</Badge>
                                                    ) : (
                                                        <Badge variant="secondary">مخفي</Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-end">
                                                    {canRestore && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            className="gap-1.5"
                                                            onClick={() => void handleRestoreApp(item)}
                                                        >
                                                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                                            استعادة
                                                        </Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </Card>
                        </TabsContent>
                    )}
                </Tabs>

                <AppDialog
                    open={appDialogOpen}
                    onOpenChange={setAppDialogOpen}
                    app={selectedApp}
                    officialEntities={officialEntities}
                />
        </AdminLayout>
    );
}
