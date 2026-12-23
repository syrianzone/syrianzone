import React, { useState, useEffect, useMemo } from 'react';
import { Link, router } from '@inertiajs/react';
import AdminLayout from '@/Components/admin/AdminLayout';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Button } from '@/Components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { Badge } from '@/Components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/Components/ui/card';
import { Plus, Edit3, Trash2, Layers, FolderPlus, ArrowUpDown, Globe, Eye, EyeOff, Inbox, Info } from 'lucide-react';
import CategoryDialog from '@/Components/directory/CategoryDialog';
import SortableList from '@/Components/directory/SortableList';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import EntityDialog from './_components/EntityDialog';
import type { AdminOfficialEntity, OfficialCategory } from '@/Domain/syofficial/types';
import { syOfficialAdminApi } from '@/Domain/syofficial/api';
import { Switch } from '@/Components/ui/switch';
import { formatEntityImage } from '@/Lib/entityImage';
import { useCan } from '@/Lib/useCan';
import { notify } from '@/Lib/notify';
import { confirmDialog } from '@/Lib/confirm';

interface AdminSyOfficialProps {
    categories: OfficialCategory[];
    entities: AdminOfficialEntity[];
    pendingSuggestionsCount?: number;
}

const entitySearchText = (entity: AdminOfficialEntity) =>
    `${entity.name} ${entity.name_ar} ${entity.id}`;

export default function SyOfficialAdminIndex({
    categories,
    entities,
    pendingSuggestionsCount: initialPendingSuggestionsCount = 0,
}: AdminSyOfficialProps) {

    // Each control is gated on the capability its route requires (routes/web.php).
    const can = useCan();
    const canCreate = can('syofficial.create');
    const canEdit = can('syofficial.edit');
    const canToggle = can('syofficial.toggle');
    const canDelete = can('syofficial.delete');
    const canReorder = can('syofficial.reorder');

    const [activeTab, setActiveTab] = useState('entities');
    const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(initialPendingSuggestionsCount);

    useEffect(() => {
        setPendingSuggestionsCount(initialPendingSuggestionsCount);
    }, [initialPendingSuggestionsCount]);

    // The public directory's search and category filter, shared by both tabs.
    const categoryFacet = useMemo<DirectoryFacet<AdminOfficialEntity>>(() => ({
        key: 'category',
        label: 'الفئة',
        options: categories.map((cat) => ({ value: cat.id, label: cat.label_ar })),
        valueOf: (entity) => entity.category_id,
    }), [categories]);
    const directory = useDirectory<AdminOfficialEntity>({
        items: entities,
        searchText: entitySearchText,
        facets: [categoryFacet],
    });
    const selectedCategoryFilter = directory.filters.category?.[0] ?? 'all';
    const filteredEntities = directory.results;
    const selectCategory = (category: string) =>
        directory.setFilters({ ...directory.filters, category: category === 'all' ? [] : [category] });

    const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<OfficialCategory | null>(null);

    const [entityDialogOpen, setEntityDialogOpen] = useState(false);
    const [selectedEntity, setSelectedEntity] = useState<AdminOfficialEntity | null>(null);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const editId = params.get('edit');
        if (editId) {
            const target = entities.find((e) => e.id === editId);
            if (target) {
                setSelectedEntity(target);
                setEntityDialogOpen(true);
            }
        }
    }, [entities]);

    const handleEditTarget = (targetId: string) => {
        const target = entities.find((e) => e.id === targetId);
        if (!target) {
            notify.error('لم يتم العثور على الجهة المطلوبة');
            return;
        }
        setActiveTab('entities');
        setSelectedEntity(target);
        setEntityDialogOpen(true);
    };

    const handleDeleteCategory = async (catId: string) => {
        const ok = await confirmDialog({ title: 'حذف هذه الفئة؟', description: 'سيتم حذف جميع الحسابات التابعة لها.', destructive: true, confirmText: 'حذف' });
        if (!ok) return;
        await syOfficialAdminApi.deleteCategory(catId);
    };

    const handleToggleCategory = async (catId: string) => {
        await syOfficialAdminApi.toggleCategory(catId);
    };

    const handleDeleteEntity = async (entId: string) => {
        const ok = await confirmDialog({ title: 'حذف هذه الجهة الرسمية؟', destructive: true, confirmText: 'حذف' });
        if (!ok) return;
        await syOfficialAdminApi.deleteEntity(entId);
    };

    const handleToggleEntity = async (entId: string) => {
        await syOfficialAdminApi.toggleEntity(entId);
    };

    return (
        <AdminLayout
            title="لوحة إدارة الحسابات الرسمية (SyOfficial)"
            subtitle="إضافة، تعديل، وترتيب الجهات الرسمية والفئات واستضافة الصور عبر Cloudflare R2"
            activeSection="syofficial"
            publicHref="/syofficial"
            publicLabel="عرض الحسابات الرسمية"
            actions={canCreate ? (
                <>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            setSelectedCategory(null);
                            setCategoryDialogOpen(true);
                        }}
                        className="gap-2"
                    >
                        <FolderPlus className="w-4 h-4" aria-hidden="true" />
                        <span>إضافة فئة جديدة</span>
                    </Button>

                    <Button
                        size="sm"
                        onClick={() => {
                            setSelectedEntity(null);
                            setEntityDialogOpen(true);
                        }}
                        className="gap-2"
                    >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>إضافة جهة جديدة</span>
                    </Button>
                </>
            ) : undefined}
        >
            <Alert variant="info">
                <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <AlertDescription>
                    تُدار حسابات المسؤولين والشخصيات العامة (<strong>الوزراء</strong>،{' '}
                    <strong>المحافظون</strong>، <strong>الشخصيات العامة</strong>) حصراً من قسم{' '}
                    <Link
                        href="/admin/govtcvs"
                        className="font-semibold underline underline-offset-4 hover:text-primary"
                    >
                        السير الذاتية للمسؤولين (<span dir="ltr">/admin/govtcvs</span>)
                    </Link>{' '}
                    وتُعرض تلقائياً في دليل الحسابات الرسمية (<span dir="ltr">/syofficial</span>).
                </AlertDescription>
            </Alert>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                        <TabsList className="bg-card border border-border p-1 rounded-xl flex flex-wrap h-auto max-w-full">
                            <TabsTrigger value="entities" className="gap-2 text-sm">
                                <Globe className="w-4 h-4" />
                                <span>الجهات الرسمية ({entities.length})</span>
                            </TabsTrigger>
                            <TabsTrigger value="categories" className="gap-2 text-sm">
                                <Layers className="w-4 h-4" />
                                <span>الفئات ({categories.length})</span>
                            </TabsTrigger>
                            <TabsTrigger value="sorting" className="gap-2 text-sm">
                                <ArrowUpDown className="w-4 h-4" />
                                <span>إعادة الترتيب (Drag & Drop)</span>
                            </TabsTrigger>
                            <TabsTrigger value="suggestions" className="gap-2 text-sm">
                                <Inbox className="w-4 h-4" />
                                <span>الاقتراحات</span>
                                {pendingSuggestionsCount > 0 && (
                                    <Badge variant="default" className="h-5 min-w-5 px-1.5 text-[11px] tabular-nums">
                                        {pendingSuggestionsCount}
                                    </Badge>
                                )}
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="entities" className="space-y-4">
                            <Card className="border-border">
                                <CardHeader className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                                    <div>
                                        <CardTitle className="text-lg">دليل الجهات الرسمية</CardTitle>
                                        <CardDescription>عرض وتصفية وتعديل الحسابات الرسمية السورية</CardDescription>
                                    </div>

                                    <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                                        <DirectorySearch
                                            className="w-full sm:w-64"
                                            value={directory.query}
                                            onChange={directory.setQuery}
                                            placeholder="بحث بالاسم أو ID..."
                                            ariaLabel="بحث بالاسم أو ID..."
                                        />

                                        <Select value={selectedCategoryFilter} onValueChange={selectCategory}>
                                            <SelectTrigger aria-label="تصفية حسب الفئة" className="h-9 w-full sm:w-48 bg-card">
                                                <SelectValue placeholder="جميع الفئات" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="all">جميع الفئات</SelectItem>
                                                {categories.map((c) => (
                                                    <SelectItem key={c.id} value={c.id}>
                                                        {c.label_ar}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </CardHeader>

                                <CardContent>
                                    <DirectoryResultCount className="mb-3 text-xs">
                                        عرض {filteredEntities.length} من أصل {entities.length} جهة
                                    </DirectoryResultCount>
                                    <div className="rounded-xl border border-border overflow-hidden">
                                        <Table>
                                            <TableHeader className="bg-muted/50">
                                                <TableRow>
                                                    <TableHead className="text-start font-bold">الجهة</TableHead>
                                                    <TableHead className="text-start font-bold">الفئة</TableHead>
                                                    <TableHead className="text-start font-bold">الوصف</TableHead>
                                                    <TableHead className="text-start font-bold">وسائل التواصل</TableHead>
                                                    <TableHead className="text-start font-bold">الحالة</TableHead>
                                                    <TableHead className="text-end font-bold">الإجراءات</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {filteredEntities.length === 0 ? (
                                                    <TableRow>
                                                        <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                                                            لا توجد نتائج مطابقة للبحث.
                                                        </TableCell>
                                                    </TableRow>
                                                ) : (
                                                    filteredEntities.map((ent) => (
                                                        <TableRow key={ent.id} className="hover:bg-muted/30">
                                                            <TableCell>
                                                                <div className="flex items-center gap-3">
                                                                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-muted flex-shrink-0 border">
                                                                        <img
                                                                            src={formatEntityImage(ent.image)}
                                                                            alt=""
                                                                            className="w-full h-full object-cover"
                                                                        />
                                                                    </div>
                                                                    <div>
                                                                        <p className="font-bold text-sm text-foreground">{ent.name_ar}</p>
                                                                        <p className="text-xs text-muted-foreground">{ent.name}</p>
                                                                    </div>
                                                                </div>
                                                            </TableCell>

                                                            <TableCell>
                                                                <Badge variant="secondary" className="font-normal">
                                                                    {categories.find((c) => c.id === ent.category_id)?.label_ar || ent.category_id}
                                                                </Badge>
                                                            </TableCell>

                                                            <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                                                                {ent.description_ar || ent.description || '-'}
                                                            </TableCell>

                                                            <TableCell>
                                                                <span className="text-xs font-semibold text-muted-foreground">
                                                                    {ent.socials ? Object.values(ent.socials).filter(url => url && typeof url === 'string' && url.trim().length > 0).length : 0} روابط
                                                                </span>
                                                            </TableCell>

                                                            <TableCell>
                                                                <div className="flex items-center gap-2">
                                                                    {canToggle && (
                                                                        <Switch
                                                                            checked={Boolean(ent.is_active)}
                                                                            onCheckedChange={() => void handleToggleEntity(ent.id)}
                                                                            aria-label={`تبديل حالة ${ent.name_ar}`}
                                                                        />
                                                                    )}
                                                                    {ent.is_active ? (
                                                                        <Badge variant="success" className="gap-1 font-normal">
                                                                            <Eye className="w-3 h-3" />
                                                                            <span>مفعلة</span>
                                                                        </Badge>
                                                                    ) : (
                                                                        <Badge variant="outline" className="text-muted-foreground gap-1 font-normal">
                                                                            <EyeOff className="w-3 h-3" />
                                                                            <span>معطلة</span>
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                            </TableCell>

                                                            <TableCell className="text-end">
                                                                <div className="flex items-center justify-end gap-1">
                                                                    {canEdit && (
                                                                        <Button aria-label="تعديل"
                                                                            size="icon"
                                                                            variant="ghost"
                                                                            title="تعديل"
                                                                            onClick={() => {
                                                                                setSelectedEntity(ent);
                                                                                setEntityDialogOpen(true);
                                                                            }}
                                                                        >
                                                                            <Edit3 className="w-4 h-4 text-muted-foreground" />
                                                                        </Button>
                                                                    )}
                                                                    {canDelete && (
                                                                        <Button aria-label="حذف"
                                                                            size="icon"
                                                                            variant="ghost"
                                                                            title="حذف"
                                                                            onClick={() => handleDeleteEntity(ent.id)}
                                                                        >
                                                                            <Trash2 className="w-4 h-4 text-destructive" />
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    ))
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="categories" className="space-y-4">
                            <Card className="border-border">
                                <CardHeader>
                                    <CardTitle className="text-lg">فئات الحسابات الرسمية</CardTitle>
                                    <CardDescription>إدارة تصنيفات الجهات الرسمية التي تظهر في التبويبات الفوقية</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <div className="rounded-xl border border-border overflow-hidden">
                                        <Table>
                                            <TableHeader className="bg-muted/50">
                                                <TableRow>
                                                    <TableHead className="text-start font-bold">معرف الفئة (Slug)</TableHead>
                                                    <TableHead className="text-start font-bold">الاسم بالعربية</TableHead>
                                                    <TableHead className="text-start font-bold">الاسم بالإنجليزية</TableHead>
                                                    <TableHead className="text-start font-bold">عدد الجهات التابعة</TableHead>
                                                    <TableHead className="text-start font-bold">الحالة</TableHead>
                                                    <TableHead className="text-end font-bold">الإجراءات</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {categories.map((cat) => {
                                                    const count = entities.filter((e) => e.category_id === cat.id).length;
                                                    return (
                                                        <TableRow key={cat.id} className="hover:bg-muted/30">
                                                            <TableCell className="font-mono text-xs text-muted-foreground">{cat.id}</TableCell>
                                                            <TableCell className="font-bold text-sm text-foreground">{cat.label_ar}</TableCell>
                                                            <TableCell className="text-sm text-muted-foreground">{cat.label_en}</TableCell>
                                                            <TableCell>
                                                                <Badge variant="secondary" className="font-normal">{count} جهة</Badge>
                                                            </TableCell>
                                                            <TableCell>
                                                                <div className="flex items-center gap-2">
                                                                    {canToggle && (
                                                                        <Switch
                                                                            checked={Boolean(cat.is_active)}
                                                                            onCheckedChange={() => void handleToggleCategory(cat.id)}
                                                                            aria-label={`تبديل حالة فئة ${cat.label_ar}`}
                                                                        />
                                                                    )}
                                                                    {cat.is_active ? (
                                                                        <Badge variant="success" className="font-normal">مفعلة</Badge>
                                                                    ) : (
                                                                        <Badge variant="outline" className="font-normal">معطلة</Badge>
                                                                    )}
                                                                </div>
                                                            </TableCell>
                                                            <TableCell className="text-end">
                                                                <div className="flex items-center justify-end gap-1">
                                                                    {canEdit && (
                                                                        <Button aria-label="تعديل"
                                                                            size="icon"
                                                                            variant="ghost"
                                                                            title="تعديل"
                                                                            onClick={() => {
                                                                                setSelectedCategory(cat);
                                                                                setCategoryDialogOpen(true);
                                                                            }}
                                                                        >
                                                                            <Edit3 className="w-4 h-4 text-muted-foreground" />
                                                                        </Button>
                                                                    )}
                                                                    {canDelete && (
                                                                        <Button aria-label="حذف"
                                                                            size="icon"
                                                                            variant="ghost"
                                                                            title="حذف"
                                                                            onClick={() => handleDeleteCategory(cat.id)}
                                                                        >
                                                                            <Trash2 className="w-4 h-4 text-destructive" />
                                                                        </Button>
                                                                    )}
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </div>
                                </CardContent>
                            </Card>
                        </TabsContent>

                        <TabsContent value="sorting" className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <Card className="border-border">
                                    <CardHeader>
                                        <CardTitle className="text-lg">ترتيب الفئات</CardTitle>
                                        <CardDescription>تحديد ترتيب ظهور أزرار الفئات الفوقية في الصفحة</CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <SortableList
                                            items={categories.map((c) => ({ id: c.id, label: c.label_ar, subtitle: c.label_en }))}
                                            endpoint={syOfficialAdminApi.reorderCategoriesEndpoint()}
                                            capability="syofficial.reorder"
                                            canReorder={canReorder}
                                            onSaved={() => router.reload()}
                                        />
                                    </CardContent>
                                </Card>

                                <Card className="border-border">
                                    <CardHeader>
                                        <CardTitle className="text-lg">ترتيب جهات فئة محددة</CardTitle>
                                        <CardDescription>اختر فئة لإعادة ترتيب كروت الجهات التابعة لها</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <Select
                                            value={selectedCategoryFilter === 'all' ? (categories[0]?.id ?? undefined) : selectedCategoryFilter}
                                            onValueChange={selectCategory}
                                        >
                                            <SelectTrigger aria-label="تصفية حسب الفئة" className="mb-4 h-9 w-full bg-card">
                                                <SelectValue placeholder="اختر فئة" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((c) => (
                                                    <SelectItem key={c.id} value={c.id}>
                                                        {c.label_ar}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>

                                        <SortableList
                                            key={selectedCategoryFilter}
                                            items={entities
                                                .filter((e) => selectedCategoryFilter === 'all' || e.category_id === selectedCategoryFilter)
                                                .map((e) => ({ id: e.id, label: e.name_ar, subtitle: e.name, image: formatEntityImage(e.image) }))}
                                            endpoint={syOfficialAdminApi.reorderEntitiesEndpoint()}
                                            capability="syofficial.reorder"
                                            canReorder={canReorder}
                                            onSaved={() => router.reload()}
                                        />
                                    </CardContent>
                                </Card>
                            </div>
                        </TabsContent>

                        <TabsContent value="suggestions" className="space-y-4">
                            <SuggestionsReviewPanel
                                module="syofficial"
                                canReview={can('syofficial.edit')}
                                onPendingCountChange={setPendingSuggestionsCount}
                                onEditTarget={handleEditTarget}
                            />
                        </TabsContent>
                    </Tabs>

            <CategoryDialog
                open={categoryDialogOpen}
                onOpenChange={setCategoryDialogOpen}
                category={selectedCategory}
                endpoint={syOfficialAdminApi.categoriesEndpoint()}
            />

            <EntityDialog
                open={entityDialogOpen}
                onOpenChange={setEntityDialogOpen}
                entity={selectedEntity}
                categories={categories}
            />
        </AdminLayout>
    );
}
