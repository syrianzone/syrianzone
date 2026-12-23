import React, { useEffect, useRef, useState, useMemo } from 'react';
import { router } from '@inertiajs/react';
import {
    Plus, Edit, Trash2, Eye, EyeOff, Phone, ExternalLink, Inbox, ArrowUpDown
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/Components/ui/card";
import SortableList from '@/Components/directory/SortableList';
import { Button } from "@/Components/ui/button";
import { Input } from "@/Components/ui/input";
import { Badge } from "@/Components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/Components/ui/dialog";
import FieldError, { fieldA11y } from "@/Components/ui/field-error";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/Components/ui/tabs";
import CategoryDialog from '@/Components/directory/CategoryDialog';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import SuggestionsReviewPanel from '@/Domain/suggestions/SuggestionsReviewPanel';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import { Label } from "@/Components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/Components/ui/select";
import { Switch } from "@/Components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/Components/ui/table";
import AdminLayout from '@/Components/admin/AdminLayout';
import OfficialEntitySelect, { type OfficialEntitySelectOption } from '@/Components/admin/OfficialEntitySelect';
import { useCan } from '@/Lib/useCan';
import { notify } from '@/Lib/notify';
import { confirmDialog } from '@/Lib/confirm';
import { governorateById, governorateOptions } from '@/Domain/geography/governorates';
import { phonebookAdminApi } from '@/Domain/phonebook/api';
import type { PhonebookCategory, PhonebookEntry, PhonebookEntryPayload } from '@/Domain/phonebook/types';

interface AdminPhonebookProps {
    categories: PhonebookCategory[];
    entries: PhonebookEntry[];
    officialEntities?: OfficialEntitySelectOption[];
    pendingSuggestionsCount?: number;
}

const entrySearchText = (entry: PhonebookEntry) =>
    `${entry.name_ar} ${entry.name_en ?? ''} ${entry.number}`;

export default function PhonebookAdminIndex({
    categories,
    entries,
    officialEntities = [],
    pendingSuggestionsCount: initialPendingSuggestionsCount = 0,
}: AdminPhonebookProps) {
    // Each control is gated on the capability its route requires (routes/web.php).
    const can = useCan();
    const canCreate = can('phonebook.create');
    const canEdit = can('phonebook.edit');
    const canToggle = can('phonebook.toggle');
    const canDelete = can('phonebook.delete');
    const canReorder = can('phonebook.reorder');

    const [activeTab, setActiveTab] = useState('entries');
    const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(initialPendingSuggestionsCount);

    useEffect(() => {
        setPendingSuggestionsCount(initialPendingSuggestionsCount);
    }, [initialPendingSuggestionsCount]);

    // The same search and category filter the public directory runs on, so a
    // spelling that matches there matches here.
    const categoryFacet = useMemo<DirectoryFacet<PhonebookEntry>>(() => ({
        key: 'category',
        label: 'الفئة',
        options: categories.map((cat) => ({ value: cat.id, label: cat.label_ar })),
        valueOf: (entry) => entry.category_id,
    }), [categories]);
    const directory = useDirectory<PhonebookEntry>({
        items: entries,
        searchText: entrySearchText,
        facets: [categoryFacet],
    });
    const selectedCategory = directory.filters.category?.[0] ?? 'all';
    const filteredEntries = directory.results;

    const [categoryModalOpen, setCategoryModalOpen] = useState(false);
    const [editingCategory, setEditingCategory] = useState<PhonebookCategory | null>(null);

    const [entryModalOpen, setEntryModalOpen] = useState(false);
    const [editingEntry, setEditingEntry] = useState<PhonebookEntry | null>(null);
    const [entrySaving, setEntrySaving] = useState(false);
    const [entryErrors, setEntryErrors] = useState<Record<string, string>>({});
    const entryFormRef = useRef<HTMLFormElement>(null);

    // After a rejected save, move focus to the first invalid field so its
    // message is announced and can be fixed straight away.
    useEffect(() => {
        if (Object.keys(entryErrors).length === 0) return;
        entryFormRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [entryErrors]);
    const governorateChoices = useMemo(() => governorateOptions(), []);
    const entityById = useMemo(
        () => new Map(officialEntities.map((entity) => [entity.id, entity])),
        [officialEntities],
    );

    const [entryForm, setEntryForm] = useState({
        id: '',
        category_id: categories[0]?.id || 'emergency',
        governorate_id: '',
        official_entity_id: '',
        name_ar: '',
        name_en: '',
        number: '',
        is_whatsapp: false,
        source_url: '',
        is_active: true,
    });

    const openCreateCategory = () => {
        setEditingCategory(null);
        setCategoryModalOpen(true);
    };

    const openEditCategory = (cat: PhonebookCategory) => {
        setEditingCategory(cat);
        setCategoryModalOpen(true);
    };

    const handleDeleteCategory = async (id: string) => {
        const ok = await confirmDialog({ title: 'حذف هذه الفئة بالكامل؟', destructive: true, confirmText: 'حذف' });
        if (!ok) return;
        await phonebookAdminApi.deleteCategory(id, {
            onSuccess: () => setCategoryModalOpen(false),
        });
    };

    const handleToggleCategory = (id: string) => {
        void phonebookAdminApi.toggleCategory(id);
    };

    const openCreateEntry = () => {
        setEditingEntry(null);
        setEntryErrors({});
        setEntryForm({
            id: '',
            category_id: categories[0]?.id || 'emergency',
            governorate_id: '',
            official_entity_id: '',
            name_ar: '',
            name_en: '',
            number: '',
            is_whatsapp: false,
            source_url: '',
            is_active: true,
        });
        setEntryModalOpen(true);
    };

    const openEditEntry = (entry: PhonebookEntry) => {
        setEditingEntry(entry);
        setEntryErrors({});
        setEntryForm({
            id: entry.id,
            category_id: entry.category_id ?? categories[0]?.id ?? 'emergency',
            governorate_id: entry.governorate_id ?? '',
            official_entity_id: entry.official_entity_id ?? '',
            name_ar: entry.name_ar,
            name_en: entry.name_en || '',
            number: entry.number,
            is_whatsapp: entry.is_whatsapp,
            source_url: entry.source_url || '',
            is_active: entry.is_active ?? true,
        });
        setEntryModalOpen(true);
    };

    const handleEditTarget = (targetId: string) => {
        const target = entries.find((e) => e.id === targetId);
        if (!target) {
            notify.error('لم يتم العثور على الرقم المطلوب');
            return;
        }
        setActiveTab('entries');
        openEditEntry(target);
    };

    const handleSaveEntry = (e: React.FormEvent) => {
        e.preventDefault();
        if (entrySaving) return;
        setEntrySaving(true);
        setEntryErrors({});
        const payload: PhonebookEntryPayload = {
            ...entryForm,
            governorate_id: entryForm.governorate_id || null,
            official_entity_id: entryForm.official_entity_id || null,
        };
        void phonebookAdminApi.saveEntry(editingEntry ? editingEntry.id : null, payload, {
            onSuccess: () => setEntryModalOpen(false),
            onFieldErrors: (errors) => {
                setEntryErrors(errors);
                // Errors on fields the form shows are rendered inline; anything
                // else still needs a visible outcome.
                const shown = ['name_ar', 'name_en', 'number', 'category_id', 'governorate_id', 'official_entity_id', 'source_url'];
                if (!Object.keys(errors).some((key) => shown.includes(key))) {
                    notify.error(Object.values(errors)[0] ?? 'تعذر حفظ البيانات');
                }
            },
        }).finally(() => setEntrySaving(false));
    };

    const handleToggleActive = (id: string) => {
        void phonebookAdminApi.toggleEntry(id);
    };

    const handleDeleteEntry = async (id: string) => {
        const ok = await confirmDialog({ title: 'حذف هذا الرقم؟', destructive: true, confirmText: 'حذف' });
        if (!ok) return;
        await phonebookAdminApi.deleteEntry(id);
    };

    return (
        <AdminLayout
            title="لوحة إدارة دليل الهاتف والواتساب"
            subtitle="إضافة، تعديل، ترتيب، وإخفاء أرقام الطوارئ والجهات الرسمية."
            activeSection="phonebook"
            publicHref="/phonebook"
            publicLabel="عرض دليل الهاتف"
            actions={canCreate ? (
                <>
                    <Button onClick={openCreateCategory} variant="outline" size="sm" className="gap-2">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>إضافة فئة جديدة</span>
                    </Button>
                    <Button onClick={openCreateEntry} size="sm" className="gap-2">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>إضافة رقم جديد</span>
                    </Button>
                </>
            ) : undefined}
        >
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                        <TabsList className="bg-card border border-border p-1 rounded-xl flex flex-wrap h-auto w-fit max-w-full">
                            <TabsTrigger value="entries" className="gap-2 text-sm">
                                <Phone className="w-4 h-4" />
                                <span>الأرقام ({entries.length})</span>
                            </TabsTrigger>
                            <TabsTrigger value="sorting" className="gap-2 text-sm">
                                <ArrowUpDown className="w-4 h-4" />
                                <span>إعادة الترتيب</span>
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

                        <TabsContent value="entries" className="space-y-6">
                    <div className="flex items-center gap-2 overflow-x-auto pb-2">
                        <Button
                            variant={selectedCategory === 'all' ? 'default' : 'outline'}
                            onClick={() => directory.setFilters({ ...directory.filters, category: [] })}
                            className="rounded-full text-xs font-semibold shrink-0"
                        >
                            الكل ({entries.length})
                        </Button>
                        {categories.map(cat => {
                            const count = entries.filter(e => e.category_id === cat.id).length;
                            return (
                                <div key={cat.id} className="flex items-center gap-1 shrink-0">
                                    <Button
                                        variant={selectedCategory === cat.id ? 'default' : 'outline'}
                                        onClick={() => directory.setFilters({ ...directory.filters, category: [cat.id] })}
                                        className="rounded-full text-xs font-semibold gap-1.5"
                                    >
                                        <span>{cat.label_ar}</span>
                                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                                            {count}
                                        </Badge>
                                    </Button>
                                    {canToggle && (
                                        <Button
                                            aria-label={cat.is_active ? `إخفاء فئة ${cat.label_ar}` : `تفعيل فئة ${cat.label_ar}`}
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleToggleCategory(cat.id)}
                                            className="h-9 w-9 text-muted-foreground hover:text-foreground"
                                            title={cat.is_active ? 'إخفاء الفئة' : 'تفعيل الفئة'}
                                        >
                                            {cat.is_active ? (
                                                <Eye className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                            ) : (
                                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                            )}
                                        </Button>
                                    )}
                                    {canEdit && (
                                        <Button aria-label="تعديل الفئة"
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => openEditCategory(cat)}
                                            className="h-9 w-9 text-muted-foreground hover:text-foreground"
                                            title="تعديل الفئة"
                                        >
                                            <Edit className="h-3.5 w-3.5" />
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-4 justify-between items-center bg-card p-4 rounded-xl border border-border">
                        <DirectorySearch
                            className="w-full sm:w-80"
                            value={directory.query}
                            onChange={directory.setQuery}
                            placeholder="ابحث بالاسم أو الرقم..."
                            ariaLabel="ابحث بالاسم أو الرقم..."
                        />
                        <DirectoryResultCount className="text-xs">
                            عرض <span className="font-bold text-foreground">{filteredEntries.length}</span> من أصل {entries.length} رقم
                        </DirectoryResultCount>
                    </div>

                    <div className="bg-card rounded-2xl border border-border shadow-xs overflow-hidden">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow>
                                    <TableHead className="text-start font-bold">الحالة</TableHead>
                                    <TableHead className="text-start font-bold">اسم الجهة / الرقم</TableHead>
                                    <TableHead className="text-start font-bold">الرقم</TableHead>
                                    <TableHead className="text-start font-bold">الفئة</TableHead>
                                    <TableHead className="text-start font-bold">الخدمات</TableHead>
                                    <TableHead className="text-end font-bold">الإجراءات</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredEntries.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                                            لا توجد أرقام مطابقة للبحث.
                                        </TableCell>
                                    </TableRow>
                                )}
                                {filteredEntries.map((item) => (
                                    <TableRow key={item.id} className={`hover:bg-muted/40 transition-colors ${!item.is_active ? 'bg-muted/35' : ''}`}>
                                        <TableCell>
                                            <Button aria-label={
                                                    !canToggle
                                                        ? 'يحتاج صلاحية phonebook.toggle'
                                                        : item.is_active
                                                          ? 'انقر لإخفاء الرقم من الواجهة'
                                                          : 'انقر لإظهار الرقم في الواجهة'
                                                }
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => handleToggleActive(item.id)}
                                                className="gap-1.5 text-xs h-8 px-2"
                                                disabled={!canToggle}
                                                title={
                                                    !canToggle
                                                        ? 'يحتاج صلاحية phonebook.toggle'
                                                        : item.is_active
                                                          ? 'انقر لإخفاء الرقم من الواجهة'
                                                          : 'انقر لإظهار الرقم في الواجهة'
                                                }
                                            >
                                                {item.is_active ? (
                                                    <Badge variant="success" className="gap-1 font-semibold">
                                                        <Eye className="h-3 w-3" />
                                                        <span>ظاهر</span>
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="secondary" className="gap-1 font-semibold">
                                                        <EyeOff className="h-3 w-3" />
                                                        <span>مخفي</span>
                                                    </Badge>
                                                )}
                                            </Button>
                                        </TableCell>
                                        <TableCell className="font-medium">
                                            <div>
                                                <span className="font-bold text-foreground text-sm block">{item.name_ar}</span>
                                                {item.name_en && (
                                                    <span className="text-xs text-muted-foreground block">{item.name_en}</span>
                                                )}
                                                {(item.governorate_id || item.official_entity_id) && (
                                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                                        {item.governorate_id && (
                                                            <Badge variant="secondary" className="text-[11px] font-normal">
                                                                {governorateById(item.governorate_id)?.nameAr ?? item.governorate_id}
                                                            </Badge>
                                                        )}
                                                        {item.official_entity_id && (
                                                            <Badge variant="outline" className="text-[11px] font-normal">
                                                                {entityById.get(item.official_entity_id)?.name_ar ||
                                                                    entityById.get(item.official_entity_id)?.name ||
                                                                    item.official_entity_id}
                                                            </Badge>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="font-mono font-extrabold text-sm text-foreground">
                                            {item.number}
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className="text-xs font-normal">
                                                {categories.find(c => c.id === item.category_id)?.label_ar || item.category_id}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex gap-1.5 items-center">
                                                {item.is_whatsapp && (
                                                    <Badge variant="success" className="text-[10px]">
                                                        واتساب
                                                    </Badge>
                                                )}
                                                {item.source_url && (
                                                    <a href={item.source_url} target="_blank" rel="noopener noreferrer" aria-label={`المصدر: ${item.name_ar}`} title="رابط المصدر" className="text-muted-foreground hover:text-primary">
                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                    </a>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-end">
                                            <div className="flex items-center justify-end gap-1">
                                                {canEdit && (
                                                    <Button aria-label="تعديل"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => openEditEntry(item)}
                                                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                        title="تعديل"
                                                    >
                                                        <Edit className="h-4 w-4" />
                                                    </Button>
                                                )}
                                                {canDelete && (
                                                    <Button aria-label="حذف"
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => handleDeleteEntry(item.id)}
                                                        className="h-8 w-8 text-destructive hover:text-destructive/80"
                                                        title="حذف"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                        </TabsContent>

                        <TabsContent value="sorting" className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <Card className="border-border">
                                    <CardHeader>
                                        <CardTitle className="text-lg">ترتيب الفئات</CardTitle>
                                        <CardDescription>تحديد ترتيب ظهور الفئات في دليل الهاتف</CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <SortableList
                                            items={categories.map((c) => ({ id: c.id, label: c.label_ar, subtitle: c.label_en ?? c.id }))}
                                            endpoint={phonebookAdminApi.reorderCategoriesEndpoint()}
                                            capability="phonebook.reorder"
                                            canReorder={canReorder}
                                            onSaved={() => router.reload()}
                                        />
                                    </CardContent>
                                </Card>

                                <Card className="border-border">
                                    <CardHeader>
                                        <CardTitle className="text-lg">ترتيب أرقام فئة محددة</CardTitle>
                                        <CardDescription>اختر فئة لإعادة ترتيب الأرقام التابعة لها</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <Select
                                            value={selectedCategory === 'all' ? (categories[0]?.id ?? undefined) : selectedCategory}
                                            onValueChange={(value) => directory.setFilters({ ...directory.filters, category: [value] })}
                                        >
                                            <SelectTrigger aria-label="اختر فئة للترتيب" className="h-9 w-full bg-card">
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
                                            key={selectedCategory === 'all' ? (categories[0]?.id ?? 'all') : selectedCategory}
                                            items={entries
                                                .filter((e) => e.category_id === (selectedCategory === 'all' ? categories[0]?.id : selectedCategory))
                                                .map((e) => ({ id: e.id, label: e.name_ar, subtitle: e.number }))}
                                            endpoint={phonebookAdminApi.reorderEntriesEndpoint()}
                                            capability="phonebook.reorder"
                                            canReorder={canReorder}
                                            onSaved={() => router.reload()}
                                        />
                                    </CardContent>
                                </Card>
                            </div>
                        </TabsContent>

                        <TabsContent value="suggestions" className="space-y-4">
                            <SuggestionsReviewPanel
                                module="phonebook"
                                canReview={can('phonebook.edit')}
                                onPendingCountChange={setPendingSuggestionsCount}
                                onEditTarget={handleEditTarget}
                            />
                        </TabsContent>
                    </Tabs>

                    <Dialog open={entryModalOpen} onOpenChange={setEntryModalOpen}>
                        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto" dir="rtl">
                            <DialogHeader>
                                <DialogTitle>{editingEntry ? 'تعديل بيانات الرقم' : 'إضافة رقم هاتف جديد'}</DialogTitle>
                                <DialogDescription>الرقم وجهته وفئته كما تظهر في دليل الهاتف العام.</DialogDescription>
                            </DialogHeader>
                            <form ref={entryFormRef} onSubmit={handleSaveEntry} className="space-y-4 py-2">
                                <div className="space-y-1">
                                    <Label htmlFor="entry-name-ar">اسم الجهة / الهيئة (بالعربية)</Label>
                                    <Input id="entry-name-ar"
                                        {...fieldA11y('entry-name-ar-error', entryErrors.name_ar)}
                                        required
                                        value={entryForm.name_ar}
                                        onChange={(e) => setEntryForm({ ...entryForm, name_ar: e.target.value })}
                                        placeholder="مثال: الهلال الأحمر العربي السوري"
                                    />
                                    <FieldError id="entry-name-ar-error" message={entryErrors.name_ar} />
                                </div>

                                <div className="space-y-1">
                                    <Label htmlFor="entry-name-en">الاسم (بالإنكليزية - اختياري)</Label>
                                    <Input id="entry-name-en"
                                        {...fieldA11y('entry-name-en-error', entryErrors.name_en)}
                                        value={entryForm.name_en}
                                        onChange={(e) => setEntryForm({ ...entryForm, name_en: e.target.value })}
                                        placeholder="Example: Syrian Arab Red Crescent"
                                    />
                                    <FieldError id="entry-name-en-error" message={entryErrors.name_en} />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-1">
                                        <Label htmlFor="entry-number">رقم الهاتف</Label>
                                        <Input id="entry-number"
                                            {...fieldA11y('entry-number-error', entryErrors.number)}
                                            type="tel"
                                            dir="ltr"
                                            autoComplete="off"
                                            required
                                            value={entryForm.number}
                                            onChange={(e) => setEntryForm({ ...entryForm, number: e.target.value })}
                                            placeholder="133 أو 011-2223334"
                                            className="font-mono"
                                        />
                                        <FieldError id="entry-number-error" message={entryErrors.number} />
                                    </div>

                                    <div className="space-y-1">
                                        <Label htmlFor="entry-category">الفئة</Label>
                                        <Select
                                            value={entryForm.category_id || undefined}
                                            onValueChange={(value) => setEntryForm({ ...entryForm, category_id: value })}
                                        >
                                            <SelectTrigger
                                                id="entry-category"
                                                {...fieldA11y('entry-category-error', entryErrors.category_id)}
                                                className="h-10 w-full bg-background"
                                            >
                                                <SelectValue placeholder="اختر الفئة" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {categories.map((c) => (
                                                    <SelectItem key={c.id} value={c.id}>{c.label_ar}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                        <FieldError id="entry-category-error" message={entryErrors.category_id} />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <Label htmlFor="entry-governorate">المحافظة (اختياري)</Label>
                                    <Select
                                        value={entryForm.governorate_id || '__none__'}
                                        onValueChange={(value) => setEntryForm({ ...entryForm, governorate_id: value === '__none__' ? '' : value })}
                                    >
                                        <SelectTrigger
                                            id="entry-governorate"
                                            {...fieldA11y('entry-governorate-error', entryErrors.governorate_id)}
                                            className="h-10 w-full bg-background"
                                        >
                                            <SelectValue placeholder="عام / على مستوى سوريا" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__none__">عام / على مستوى سوريا</SelectItem>
                                            {governorateChoices.map((opt) => (
                                                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FieldError id="entry-governorate-error" message={entryErrors.governorate_id} />
                                </div>

                                <div className="space-y-1">
                                    <Label htmlFor="entry-official-entity">الجهة الرسمية المرتبطة (اختياري)</Label>
                                    <OfficialEntitySelect
                                        id="entry-official-entity"
                                        entities={officialEntities}
                                        value={entryForm.official_entity_id}
                                        onChange={(value) => setEntryForm({ ...entryForm, official_entity_id: value })}
                                        emptyLabel="بدون جهة رسمية"
                                        invalid={Boolean(entryErrors.official_entity_id)}
                                        describedBy={entryErrors.official_entity_id ? 'entry-official-entity-error' : undefined}
                                    />
                                    <FieldError id="entry-official-entity-error" message={entryErrors.official_entity_id} />
                                </div>

                                <div className="space-y-1">
                                    <Label htmlFor="entry-source-url">رابط المصدر الرسمي (اختياري)</Label>
                                    <Input id="entry-source-url"
                                        {...fieldA11y('entry-source-url-error', entryErrors.source_url)}
                                        type="url"
                                        value={entryForm.source_url}
                                        onChange={(e) => setEntryForm({ ...entryForm, source_url: e.target.value })}
                                        placeholder="https://..."
                                    />
                                    <FieldError id="entry-source-url-error" message={entryErrors.source_url} />
                                </div>

                                <div className="flex justify-between items-center pt-2 border-t border-border">
                                    <div className="flex items-center gap-2">
                                        <Switch
                                            id="entry-is-whatsapp"
                                            checked={entryForm.is_whatsapp}
                                            onCheckedChange={(val) => setEntryForm({ ...entryForm, is_whatsapp: val })}
                                        />
                                        <Label htmlFor="entry-is-whatsapp" className="cursor-pointer text-sm">يتوفر خط واتساب</Label>
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <Switch
                                            id="entry-is-active"
                                            checked={entryForm.is_active}
                                            onCheckedChange={(val) => setEntryForm({ ...entryForm, is_active: val })}
                                        />
                                        <Label htmlFor="entry-is-active" className="cursor-pointer text-sm">ظاهر في الواجهة</Label>
                                    </div>
                                </div>

                                <DialogFooter className="gap-2 pt-4">
                                    <Button type="button" variant="outline" onClick={() => setEntryModalOpen(false)}>
                                        إلغاء
                                    </Button>
                                    <Button type="submit" disabled={entrySaving}>
                                        {entrySaving ? 'جارٍ الحفظ...' : 'حفظ البيانات'}
                                    </Button>
                                </DialogFooter>
                            </form>
                        </DialogContent>
                    </Dialog>

                    <CategoryDialog
                        open={categoryModalOpen}
                        onOpenChange={setCategoryModalOpen}
                        category={editingCategory}
                        endpoint={phonebookAdminApi.categoriesEndpoint()}
                        title={{ create: 'إضافة فئة جديدة', edit: 'تعديل بيانات الفئة' }}
                        submit={{ create: 'حفظ الفئة', edit: 'حفظ الفئة' }}
                        slug={{ label: 'معرف الفئة (Slug)', placeholder: 'emergency, governorates, hospitals...', maxLength: 64 }}
                        activeLabel="الفئة مفعّلة في الواجهة العامة"
                        onDelete={canDelete && editingCategory ? () => handleDeleteCategory(editingCategory.id) : undefined}
                    />
        </AdminLayout>
    );
}
