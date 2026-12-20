import React, { useMemo, useState } from 'react';
import {
    ArrowUpDown,
    CheckCircle2,
    Edit,
    EyeOff,
    FileX2,
    PawPrint,
    Plus,
    RotateCcw,
    Trash2,
} from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { Label } from '@/Components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { Textarea } from '@/Components/ui/textarea';
import {
    wildlifeAdminApi,
    type WildlifeDetail,
    type WildlifeOptions,
    type WildlifeRecord,
    type WildlifeState,
    type WildlifeSummary,
} from '@/Domain/wildlife/api';
import { apiErrorMessage } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';

interface WildlifeAdminIndexProps {
    species: WildlifeSummary[];
    options: WildlifeOptions;
}

const GROUP_LABELS: Record<string, string> = {
    mammal: 'ثدييات',
    bird: 'طيور',
    reptile: 'زواحف',
    amphibian: 'برمائيات',
    fish: 'أسماك',
    invertebrate: 'لافقاريات',
};

const STATE_LABELS: Record<WildlifeState, string> = {
    published: 'منشور',
    draft: 'مسودّة جديدة',
    hidden: 'مخفي',
};

const STATE_VARIANTS: Record<WildlifeState, 'success' | 'warning' | 'secondary'> = {
    published: 'success',
    draft: 'warning',
    hidden: 'secondary',
};

function sortSpecies(items: WildlifeSummary[]): WildlifeSummary[] {
    return [...items].sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug));
}

export default function WildlifeAdminIndex({
    species: initialSpecies,
    options,
}: WildlifeAdminIndexProps) {
    const can = useCan();
    const canEdit = can('wildlife.edit');
    const canPublish = can('wildlife.publish');
    const canDelete = can('wildlife.delete');

    const [species, setSpecies] = useState<WildlifeSummary[]>(() => sortSpecies(initialSpecies));
    const [query, setQuery] = useState('');
    const [groupFilter, setGroupFilter] = useState('all');
    const [stateFilter, setStateFilter] = useState<'all' | WildlifeState>('all');
    const [pendingOnly, setPendingOnly] = useState(false);

    // Create / Edit draft dialog
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingDetail, setEditingDetail] = useState<WildlifeDetail | null>(null);
    const [jsonText, setJsonText] = useState('');
    const [jsonError, setJsonError] = useState<string | null>(null);
    const [afterSlug, setAfterSlug] = useState<string>('__end__');
    const [saving, setSaving] = useState(false);
    const [loadingSlug, setLoadingSlug] = useState<string | null>(null);

    // Move dialog
    const [moveTarget, setMoveTarget] = useState<WildlifeSummary | null>(null);
    const [moveAfterSlug, setMoveAfterSlug] = useState<string>('__first__');
    const [moving, setMoving] = useState(false);

    const [busySlug, setBusySlug] = useState<string | null>(null);

    const isFiltered = query.trim() !== '' || groupFilter !== 'all' || stateFilter !== 'all' || pendingOnly;

    const filteredSpecies = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return species.filter((item) => {
            if (groupFilter !== 'all' && item.group !== groupFilter) return false;
            if (stateFilter !== 'all' && item.state !== stateFilter) return false;
            if (pendingOnly && !item.has_draft) return false;
            if (!needle) return true;
            return [item.slug, item.name_ar, item.name_en, item.scientific]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(needle);
        });
    }, [species, query, groupFilter, stateFilter, pendingOnly]);

    const refreshList = async () => {
        try {
            const latest = await wildlifeAdminApi.list();
            setSpecies(sortSpecies(latest));
        } catch (err) {
            notify.error(apiErrorMessage(err));
        }
    };

    const clearFilters = () => {
        setQuery('');
        setGroupFilter('all');
        setStateFilter('all');
        setPendingOnly(false);
    };

    const openCreateDialog = () => {
        setEditingDetail(null);
        setJsonError(null);
        setAfterSlug('__end__');
        setJsonText(JSON.stringify(options.template, null, 2));
        setEditorOpen(true);
    };

    const openEditDialog = async (item: WildlifeSummary) => {
        setLoadingSlug(item.slug);
        try {
            const detail = await wildlifeAdminApi.show(item.slug);
            const editable = detail.draft ?? detail.record ?? options.template;
            setEditingDetail(detail);
            setJsonError(null);
            setJsonText(JSON.stringify(editable, null, 2));
            setEditorOpen(true);
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setLoadingSlug(null);
        }
    };

    const handleSaveEditor = async (e: React.FormEvent) => {
        e.preventDefault();
        setJsonError(null);

        let parsed: WildlifeRecord;
        try {
            parsed = JSON.parse(jsonText) as WildlifeRecord;
        } catch {
            setJsonError('صيغة JSON غير صالحة. يرجى التحقق من الأقواس والفواصل.');
            return;
        }

        setSaving(true);
        try {
            if (editingDetail) {
                const updated = await wildlifeAdminApi.updateDraft(
                    editingDetail.slug,
                    parsed,
                    editingDetail.version,
                );
                setSpecies((prev) =>
                    sortSpecies(prev.map((row) => (row.slug === updated.slug ? updated : row))),
                );
                notify.success('تم حفظ مسودّة التعديل بنجاح.');
            } else {
                const created = await wildlifeAdminApi.create(
                    parsed,
                    afterSlug === '__end__' ? null : afterSlug,
                );
                setSpecies((prev) => sortSpecies([...prev, created]));
                notify.success('تم إنشاء النوع الجديد كمسودّة بانتظار المراجعة والنشر.');
            }
            setEditorOpen(false);
        } catch (err) {
            const msg = apiErrorMessage(err);
            setJsonError(msg);
            notify.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const handleDiscardDraft = async (item: WildlifeSummary) => {
        const ok = await confirmDialog({
            title: 'تجاهل المسودّة؟',
            description: `سيتم حذف المسودّة المعلّقة للنوع «${item.name_ar ?? item.slug}» مع الإبقاء على النسخة المنشورة دون تغيير.`,
            confirmText: 'تجاهل المسودّة',
            destructive: true,
        });
        if (!ok) return;

        setBusySlug(item.slug);
        try {
            const updated = await wildlifeAdminApi.discardDraft(item.slug, item.version);
            setSpecies((prev) =>
                sortSpecies(prev.map((row) => (row.slug === updated.slug ? updated : row))),
            );
            notify.success('تم تجاهل المسودّة.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setBusySlug(null);
        }
    };

    const handlePublish = async (item: WildlifeSummary) => {
        const ok = await confirmDialog({
            title: 'نشر النوع في الدليل العام؟',
            description: `سيظهر «${item.name_ar ?? item.slug}» للجمهور على صفحة الحياة البرية (/wild/${item.slug}).`,
            confirmText: 'نشر الآن',
        });
        if (!ok) return;

        setBusySlug(item.slug);
        try {
            const updated = await wildlifeAdminApi.publish(item.slug, item.version);
            setSpecies((prev) =>
                sortSpecies(prev.map((row) => (row.slug === updated.slug ? updated : row))),
            );
            notify.success('تم نشر النوع بنجاح.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setBusySlug(null);
        }
    };

    const handleUnpublish = async (item: WildlifeSummary) => {
        const ok = await confirmDialog({
            title: 'إخفاء النوع من الدليل العام؟',
            description: `سيُخفى «${item.name_ar ?? item.slug}» عن الزوار مع الاحتفاظ بسجلّه وأي مسودّة قائمة.`,
            confirmText: 'إخفاء',
            destructive: true,
        });
        if (!ok) return;

        setBusySlug(item.slug);
        try {
            const updated = await wildlifeAdminApi.unpublish(item.slug, item.version);
            setSpecies((prev) =>
                sortSpecies(prev.map((row) => (row.slug === updated.slug ? updated : row))),
            );
            notify.success('تم إخفاء النوع من الدليل العام.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setBusySlug(null);
        }
    };

    const handleMoveSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!moveTarget) return;

        setMoving(true);
        try {
            await wildlifeAdminApi.move(
                moveTarget.slug,
                moveAfterSlug === '__first__' ? null : moveAfterSlug,
                moveTarget.version,
            );
            await refreshList();
            setMoveTarget(null);
            notify.success('تم تحديث ترتيب النوع.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setMoving(false);
        }
    };

    const handleDelete = async (item: WildlifeSummary) => {
        const ok = await confirmDialog({
            title: 'حذف النوع نهائياً؟',
            description: `سيتم حذف «${item.name_ar ?? item.slug}» وسجلّه ومسودّاته نهائياً. لا يمكن التراجع عن هذا الإجراء.`,
            confirmText: 'حذف نهائياً',
            destructive: true,
        });
        if (!ok) return;

        setBusySlug(item.slug);
        try {
            await wildlifeAdminApi.remove(item.slug, item.version);
            setSpecies((prev) => prev.filter((row) => row.slug !== item.slug));
            notify.success('تم حذف النوع.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setBusySlug(null);
        }
    };

    const pendingCount = useMemo(() => species.filter((s) => s.has_draft).length, [species]);

    return (
        <AdminLayout
            title="إدارة الحياة البرية"
            subtitle="إدارة دليل حيوانات سوريا وطيورها وزواحفها: المسودّات والمراجعة والنشر والترتيب."
            activeSection="wildlife"
            publicHref="/wild"
            publicLabel="دليل الحياة البرية"
            actions={
                canEdit ? (
                    <Button type="button" size="sm" onClick={openCreateDialog}>
                        <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                        إضافة نوع جديد
                    </Button>
                ) : undefined
            }
        >
            <section className="space-y-4">
                <div className="flex flex-col gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                        <div className="md:col-span-2">
                            <DirectorySearch
                                value={query}
                                onChange={setQuery}
                                ariaLabel="البحث في أنواع الحياة البرية"
                                placeholder="ابحث بالاسم العربي أو الإنكليزي أو العلمي أو المعرّف…"
                            />
                        </div>

                        <div>
                            <Label htmlFor="wildlife-group-filter" className="sr-only">
                                تصفية حسب المجموعة
                            </Label>
                            <Select value={groupFilter} onValueChange={setGroupFilter}>
                                <SelectTrigger id="wildlife-group-filter">
                                    <SelectValue placeholder="كل المجموعات" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">كل المجموعات</SelectItem>
                                    {options.groups.map((group) => (
                                        <SelectItem key={group} value={group}>
                                            {GROUP_LABELS[group] ?? group}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div>
                            <Label htmlFor="wildlife-state-filter" className="sr-only">
                                تصفية حسب الحالة
                            </Label>
                            <Select
                                value={stateFilter}
                                onValueChange={(v) => setStateFilter(v as 'all' | WildlifeState)}
                            >
                                <SelectTrigger id="wildlife-state-filter">
                                    <SelectValue placeholder="كل الحالات" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">كل الحالات</SelectItem>
                                    <SelectItem value="published">منشور</SelectItem>
                                    <SelectItem value="draft">مسودّة جديدة</SelectItem>
                                    <SelectItem value="hidden">مخفي</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                        <DirectoryResultCount>
                            عرض {filteredSpecies.length.toLocaleString('ar-SY-u-nu-latn')} من أصل{' '}
                            {species.length.toLocaleString('ar-SY-u-nu-latn')} نوع
                        </DirectoryResultCount>
                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                variant={pendingOnly ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => setPendingOnly((v) => !v)}
                                aria-pressed={pendingOnly}
                            >
                                بانتظار المراجعة ({pendingCount.toLocaleString('ar-SY-u-nu-latn')})
                            </Button>
                            {isFiltered && (
                                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                                    <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                    مسح الفلاتر
                                </Button>
                            )}
                        </div>
                    </div>
                </div>

                {filteredSpecies.length === 0 ? (
                    <DirectoryEmptyState
                        icon={PawPrint}
                        title="لا توجد أنواع مطابقة"
                        description="جرّب تغيير معايير البحث أو إضافة نوع جديد."
                        directory={{ isFiltered, clear: clearFilters }}
                    />
                ) : (
                    <ResponsiveTable
                        items={filteredSpecies}
                        getKey={(item) => item.slug}
                        mobileLabel="قائمة أنواع الحياة البرية"
                        desktopHeader={
                            <TableRow>
                                <TableHead className="w-14">#</TableHead>
                                <TableHead>النوع</TableHead>
                                <TableHead>المجموعة</TableHead>
                                <TableHead>الوضع في سوريا / IUCN</TableHead>
                                <TableHead>الحالة</TableHead>
                                <TableHead className="text-end">الإجراءات</TableHead>
                            </TableRow>
                        }
                        renderMobileItem={(item) => {
                            const isBusy = busySlug === item.slug || loadingSlug === item.slug;
                            return (
                                <div className={item.state === 'hidden' ? 'rounded-md bg-muted/35 p-2' : undefined}>
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="font-semibold text-foreground">
                                                {item.name_ar ?? item.slug}
                                            </div>
                                            <div className="text-xs text-muted-foreground" dir="ltr">
                                                {item.scientific ? <em>{item.scientific}</em> : item.slug}
                                            </div>
                                        </div>
                                        <Badge variant={STATE_VARIANTS[item.state]}>
                                            {STATE_LABELS[item.state]}
                                        </Badge>
                                    </div>
                                    <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                                        {canEdit && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={isBusy}
                                                onClick={() => openEditDialog(item)}
                                            >
                                                <Edit className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                تعديل
                                            </Button>
                                        )}
                                        {canPublish && (item.has_draft || item.state !== 'published') && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                disabled={isBusy}
                                                onClick={() => handlePublish(item)}
                                            >
                                                نشر
                                            </Button>
                                        )}
                                        {canDelete && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                disabled={isBusy}
                                                onClick={() => handleDelete(item)}
                                                aria-label={`حذف ${item.name_ar ?? item.slug}`}
                                                className="text-destructive hover:text-destructive"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        }}
                        renderDesktopRow={(item) => {
                            const isBusy = busySlug === item.slug || loadingSlug === item.slug;
                            return (
                                <TableRow
                                    key={item.slug}
                                    className={item.state === 'hidden' ? 'bg-muted/35' : undefined}
                                >
                                    <TableCell className="tabular-nums text-xs text-muted-foreground">
                                        {item.position.toLocaleString('ar-SY-u-nu-latn')}
                                    </TableCell>
                                    <TableCell>
                                        <div className="font-semibold text-foreground">
                                            {item.name_ar ?? item.slug}
                                        </div>
                                        <div className="text-xs text-muted-foreground" dir="ltr">
                                            {item.scientific ? <em>{item.scientific}</em> : item.slug}
                                            {item.name_en ? ` · ${item.name_en}` : ''}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-sm">
                                        {item.group ? (GROUP_LABELS[item.group] ?? item.group) : '—'}
                                    </TableCell>
                                    <TableCell className="text-xs">
                                        <div>
                                            {item.syria_status
                                                ? (options.syria_statuses[item.syria_status] ?? item.syria_status)
                                                : '—'}
                                        </div>
                                        {item.iucn_category && (
                                            <span className="text-muted-foreground">
                                                IUCN: {item.iucn_category}
                                            </span>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <Badge variant={STATE_VARIANTS[item.state]}>
                                                {STATE_LABELS[item.state]}
                                            </Badge>
                                            {item.has_draft && item.state !== 'draft' && (
                                                <Badge variant="warning">تعديل معلّق</Badge>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                                            {canEdit && (
                                                <>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={isBusy}
                                                        onClick={() => openEditDialog(item)}
                                                        aria-label={`تعديل مسودّة ${item.name_ar ?? item.slug}`}
                                                    >
                                                        <Edit className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                        تعديل
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={isBusy}
                                                        onClick={() => {
                                                            setMoveTarget(item);
                                                            setMoveAfterSlug('__first__');
                                                        }}
                                                        aria-label={`تغيير ترتيب ${item.name_ar ?? item.slug}`}
                                                    >
                                                        <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                                                    </Button>
                                                    {item.has_draft && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={isBusy}
                                                            onClick={() => handleDiscardDraft(item)}
                                                            aria-label={`تجاهل مسودّة ${item.name_ar ?? item.slug}`}
                                                        >
                                                            <FileX2 className="h-4 w-4" aria-hidden="true" />
                                                        </Button>
                                                    )}
                                                </>
                                            )}

                                            {canPublish && (item.has_draft || item.state !== 'published') && (
                                                <Button
                                                    type="button"
                                                    variant="default"
                                                    size="sm"
                                                    disabled={isBusy}
                                                    onClick={() => handlePublish(item)}
                                                >
                                                    <CheckCircle2 className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                    نشر
                                                </Button>
                                            )}

                                            {canPublish && item.state === 'published' && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    disabled={isBusy}
                                                    onClick={() => handleUnpublish(item)}
                                                    aria-label={`إخفاء ${item.name_ar ?? item.slug}`}
                                                >
                                                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            )}

                                            {canDelete && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    disabled={isBusy}
                                                    onClick={() => handleDelete(item)}
                                                    aria-label={`حذف ${item.name_ar ?? item.slug}`}
                                                    className="text-destructive hover:text-destructive"
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            )}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            );
                        }}
                    />
                )}
            </section>

            {/* Create / Edit Draft Dialog */}
            <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
                <DialogContent dir="rtl" className="max-h-[90vh] max-w-3xl overflow-y-auto">
                    <DialogHeader className="text-start">
                        <DialogTitle>
                            {editingDetail
                                ? `تعديل مسودّة: ${editingDetail.name_ar ?? editingDetail.slug}`
                                : 'إضافة نوع جديد إلى دليل الحياة البرية'}
                        </DialogTitle>
                        <DialogDescription>
                            تُحفظ التغييرات كمسودّة موثّقة بالمصادر ولا تظهر للجمهور حتى يتم نشرها.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSaveEditor} className="space-y-4">
                        {!editingDetail && (
                            <div className="space-y-1.5">
                                <Label htmlFor="wildlife-after-slug">موضع الإدراج</Label>
                                <Select value={afterSlug} onValueChange={setAfterSlug}>
                                    <SelectTrigger id="wildlife-after-slug">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__end__">في نهاية القائمة</SelectItem>
                                        {species.map((s) => (
                                            <SelectItem key={s.slug} value={s.slug}>
                                                بعد: {s.name_ar ?? s.slug}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="wildlife-record-json">سجل النوع (JSON)</Label>
                            <Textarea
                                id="wildlife-record-json"
                                dir="ltr"
                                rows={18}
                                value={jsonText}
                                onChange={(e) => setJsonText(e.target.value)}
                                className="font-mono text-xs"
                                aria-invalid={jsonError ? 'true' : undefined}
                            />
                            {jsonError && (
                                <p role="alert" className="text-xs font-medium text-destructive">
                                    {jsonError}
                                </p>
                            )}
                        </div>

                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEditorOpen(false)}
                                disabled={saving}
                            >
                                إلغاء
                            </Button>
                            <Button type="submit" disabled={saving}>
                                {saving ? 'جارٍ الحفظ…' : editingDetail ? 'حفظ المسودّة' : 'إنشاء المسودّة'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Move Species Dialog */}
            <Dialog open={moveTarget !== null} onOpenChange={(open) => !open && setMoveTarget(null)}>
                <DialogContent dir="rtl" className="max-w-md">
                    <DialogHeader className="text-start">
                        <DialogTitle>تغيير ترتيب النوع</DialogTitle>
                        <DialogDescription>
                            اختر الموضع الجديد للنوع «{moveTarget?.name_ar ?? moveTarget?.slug}» في دليل الحياة البرية.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleMoveSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="wildlife-move-after">وضع النوع</Label>
                            <Select value={moveAfterSlug} onValueChange={setMoveAfterSlug}>
                                <SelectTrigger id="wildlife-move-after">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__first__">في بداية القائمة (الأول)</SelectItem>
                                    {species
                                        .filter((s) => s.slug !== moveTarget?.slug)
                                        .map((s) => (
                                            <SelectItem key={s.slug} value={s.slug}>
                                                بعد: {s.name_ar ?? s.slug}
                                            </SelectItem>
                                        ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setMoveTarget(null)}
                                disabled={moving}
                            >
                                إلغاء
                            </Button>
                            <Button type="submit" disabled={moving}>
                                {moving ? 'جارٍ النقل…' : 'حفظ الترتيب'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AdminLayout>
    );
}
