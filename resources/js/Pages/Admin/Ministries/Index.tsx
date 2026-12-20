import React, { useMemo, useRef, useState } from 'react';
import { Building2, Edit, ExternalLink, Plus, Trash2, Users } from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { Textarea } from '@/Components/ui/textarea';
import {
    ministriesAdminApi,
    type MinistryHierarchyPayload,
    type MinistryOption,
    type MinistrySubordinateBody,
    type MinistrySubordinateBodyKind,
    type SaveMinistryBodyPayload,
} from '@/Domain/ministries/api';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';

interface MinistriesAdminIndexProps {
    ministries: MinistryOption[];
    kinds: MinistrySubordinateBodyKind[];
    initialMinistrySlug: string;
    initialHierarchy: MinistryHierarchyPayload | null;
}

const KIND_LABELS: Record<MinistrySubordinateBodyKind, string> = {
    directorate: 'مديرية / إدارة عامة',
    agency: 'وكالة',
    authority: 'هيئة',
    commission: 'مفوضية / لجنة عليا',
    company: 'مؤسسة / شركة عامة',
    committee: 'لجنة',
    institute: 'معهد / مركز',
    other: 'جهة تابعة أخرى',
};

interface BodyFormState {
    slug: string;
    name_ar: string;
    name_en: string;
    kind: MinistrySubordinateBodyKind;
    description_ar: string;
    official_entity_id: string;
    head_name_ar: string;
    head_title_ar: string;
    source_url: string;
    sort_order: string;
    is_active: boolean;
}

const EMPTY_FORM: BodyFormState = {
    slug: '',
    name_ar: '',
    name_en: '',
    kind: 'directorate',
    description_ar: '',
    official_entity_id: '',
    head_name_ar: '',
    head_title_ar: '',
    source_url: '',
    sort_order: '0',
    is_active: true,
};

export default function MinistriesAdminIndex({
    ministries: initialMinistries,
    kinds,
    initialMinistrySlug,
    initialHierarchy,
}: MinistriesAdminIndexProps) {
    const can = useCan();
    const canManage = can('govtcvs.slots');

    const [ministries, setMinistries] = useState<MinistryOption[]>(initialMinistries);
    const [selectedSlug, setSelectedSlug] = useState<string>(initialMinistrySlug);
    const [hierarchy, setHierarchy] = useState<MinistryHierarchyPayload | null>(initialHierarchy);
    const [loading, setLoading] = useState(false);
    const [switchFailed, setSwitchFailed] = useState(false);
    const switchRequestId = useRef(0);

    const loadedSlug = hierarchy?.ministry.slug ?? '';
    const canEditLoaded = canManage && !loading && !switchFailed && loadedSlug !== '' && selectedSlug === loadedSlug;

    // Body create / edit dialog
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingBody, setEditingBody] = useState<MinistrySubordinateBody | null>(null);
    const [form, setForm] = useState<BodyFormState>(EMPTY_FORM);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const activeMinistries = useMemo(
        () => ministries.filter((m) => m.status === 'current'),
        [ministries],
    );
    const defunctMinistries = useMemo(
        () => ministries.filter((m) => m.status !== 'current'),
        [ministries],
    );

    const selectMinistry = async (slug: string) => {
        const requestId = ++switchRequestId.current;
        setLoading(true);
        setSwitchFailed(false);
        try {
            const data = await ministriesAdminApi.getHierarchy(slug, true);
            if (requestId !== switchRequestId.current) return;
            setSelectedSlug(data.ministry.slug);
            setHierarchy(data);
        } catch (err) {
            if (requestId !== switchRequestId.current) return;
            setSwitchFailed(true);
            notify.error(apiErrorMessage(err));
        } finally {
            if (requestId === switchRequestId.current) {
                setLoading(false);
            }
        }
    };

    const openCreateDialog = () => {
        if (!canEditLoaded) return;
        setEditingBody(null);
        setForm(EMPTY_FORM);
        setErrors({});
        setDialogOpen(true);
    };

    const openEditDialog = (body: MinistrySubordinateBody) => {
        if (!canEditLoaded) return;
        setEditingBody(body);
        setForm({
            slug: body.slug,
            name_ar: body.name_ar,
            name_en: body.name_en ?? '',
            kind: body.kind,
            description_ar: body.description_ar ?? '',
            official_entity_id: body.official_entity_id ?? '',
            head_name_ar: body.head_name_ar ?? '',
            head_title_ar: body.head_title_ar ?? '',
            source_url: body.source_url ?? '',
            sort_order: String(body.sort_order),
            is_active: body.is_active,
        });
        setErrors({});
        setDialogOpen(true);
    };

    const handleSaveBody = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canEditLoaded || !loadedSlug) return;

        setSaving(true);
        setErrors({});

        const targetMinistrySlug = editingBody ? editingBody.ministry_slug : loadedSlug;

        const payload: SaveMinistryBodyPayload = {
            body_id: editingBody?.id ?? undefined,
            ministry_slug: targetMinistrySlug,
            slug: form.slug.trim() || undefined,
            name_ar: form.name_ar.trim(),
            name_en: form.name_en.trim() || null,
            kind: form.kind,
            description_ar: form.description_ar.trim() || null,
            official_entity_id: form.official_entity_id.trim() || null,
            head_name_ar: form.head_name_ar.trim() || null,
            head_title_ar: form.head_title_ar.trim() || null,
            source_url: form.source_url.trim() || null,
            sort_order: form.sort_order.trim() !== '' ? Number(form.sort_order) : 0,
            is_active: form.is_active,
        };

        try {
            await ministriesAdminApi.saveBody(payload);
            const refreshed = await ministriesAdminApi.getHierarchy(targetMinistrySlug, true);
            setHierarchy(refreshed);
            setSelectedSlug(refreshed.ministry.slug);
            setMinistries((prev) =>
                prev.map((m) =>
                    m.slug === targetMinistrySlug
                        ? { ...m, subordinate_bodies_count: refreshed.stats.subordinate_bodies_count }
                        : m,
                ),
            );
            setDialogOpen(false);
            notify.success(editingBody ? 'تم تحديث الجهة التابعة.' : 'تمت إضافة الجهة التابعة.');
        } catch (err) {
            setErrors(apiFieldErrors(err));
            notify.error(apiErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteBody = async (body: MinistrySubordinateBody) => {
        if (!canEditLoaded || !loadedSlug) return;
        const ok = await confirmDialog({
            title: 'حذف الجهة التابعة نهائياً؟',
            description: `سيتم حذف «${body.name_ar}» نهائياً من هيكلة الوزارة. لإخفائها مؤقتاً يمكنك تعطيل خيار النشاط بدلاً من الحذف.`,
            confirmText: 'حذف نهائياً',
            destructive: true,
        });
        if (!ok) return;

        setDeletingId(body.id);
        try {
            await ministriesAdminApi.deleteBody(body.id);
            const refreshed = await ministriesAdminApi.getHierarchy(loadedSlug, true);
            setHierarchy(refreshed);
            setSelectedSlug(refreshed.ministry.slug);
            setMinistries((prev) =>
                prev.map((m) =>
                    m.slug === loadedSlug
                        ? { ...m, subordinate_bodies_count: refreshed.stats.subordinate_bodies_count }
                        : m,
                ),
            );
            notify.success('تم حذف الجهة التابعة.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <AdminLayout
            title="إدارة هيكلة الوزارات"
            subtitle="استعراض مستويات القيادة وإدارة الهيئات والمديريات والمؤسسات التابعة لكل وزارة."
            activeSection="ministries"
            publicHref={loadedSlug ? `/ministries/${loadedSlug}` : '/ministries'}
            publicLabel="عرض صفحة الوزارة"
            actions={
                canManage && loadedSlug ? (
                    <Button type="button" size="sm" disabled={!canEditLoaded} onClick={openCreateDialog}>
                        <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                        إضافة جهة تابعة
                    </Button>
                ) : undefined
            }
        >
            <section className="space-y-6">
                <div className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end">
                        <div className="space-y-1.5 md:col-span-2">
                            <Label htmlFor="ministry-selector">اختر الوزارة أو الهيئة السيادية</Label>
                            <Select value={selectedSlug} onValueChange={selectMinistry} disabled={loading}>
                                <SelectTrigger id="ministry-selector">
                                    <SelectValue placeholder="اختر وزارة…" />
                                </SelectTrigger>
                                <SelectContent>
                                    {activeMinistries.map((m) => (
                                        <SelectItem key={m.slug} value={m.slug}>
                                            {m.name_ar} ({m.subordinate_bodies_count.toLocaleString('ar-SY-u-nu-latn')})
                                        </SelectItem>
                                    ))}
                                    {defunctMinistries.map((m) => (
                                        <SelectItem key={m.slug} value={m.slug}>
                                            [سابقة] {m.name_ar} ({m.subordinate_bodies_count.toLocaleString('ar-SY-u-nu-latn')})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {hierarchy && (
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                <Badge variant="secondary" className="tabular-nums">
                                    القيادات: {hierarchy.stats.leadership_count.toLocaleString('ar-SY-u-nu-latn')}
                                </Badge>
                                <Badge variant="secondary" className="tabular-nums">
                                    الجهات التابعة: {hierarchy.stats.subordinate_bodies_count.toLocaleString('ar-SY-u-nu-latn')}
                                </Badge>
                            </div>
                        )}
                    </div>
                </div>

                {hierarchy && (
                    <>
                        {/* Leadership tiers (read-only view derived from GovtCVs + ministries.json) */}
                        <Card>
                            <CardHeader className="pb-3">
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                                    مستويات القيادة ({hierarchy.ministry.name_ar})
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                {hierarchy.leadership_tiers.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">
                                        لا توجد قيادات مسجّلة حالياً لهذه الوزارة في السير الذاتية للمسؤولين.
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                        {hierarchy.leadership_tiers.map((tier) => (
                                            <div
                                                key={tier.tier}
                                                className="rounded-lg border border-border bg-muted/20 p-3"
                                            >
                                                <div className="text-xs font-semibold text-muted-foreground">
                                                    {tier.tier_label_ar}
                                                </div>
                                                <ul className="mt-2 space-y-1.5 text-sm">
                                                    {tier.members.map((member, idx) => (
                                                        <li
                                                            key={`${tier.tier}-${idx}`}
                                                            className="flex items-center justify-between gap-2"
                                                        >
                                                            <span className="font-medium text-foreground">
                                                                {String(member.name_ar ?? '—')}
                                                            </span>
                                                            {member.role_title_ar && (
                                                                <span className="text-xs text-muted-foreground">
                                                                    {String(member.role_title_ar)}
                                                                </span>
                                                            )}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        {/* Subordinate bodies */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                                    <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                                    الهيئات والمديريات التابعة
                                </h2>
                            </div>

                            {hierarchy.subordinate_bodies.length === 0 ? (
                                <DirectoryEmptyState
                                    icon={Building2}
                                    title="لا توجد جهات تابعة مسجّلة"
                                    description="أضف المديريات والهيئات والمؤسسات التابعة لهذه الوزارة."
                                />
                            ) : (
                                <ResponsiveTable
                                    items={hierarchy.subordinate_bodies}
                                    getKey={(body) => body.id}
                                    mobileLabel="الهيئات والمديريات التابعة"
                                    desktopHeader={
                                        <TableRow>
                                            <TableHead>الجهة التابعة</TableHead>
                                            <TableHead>النوع</TableHead>
                                            <TableHead>المسؤول</TableHead>
                                            <TableHead>الحالة</TableHead>
                                            <TableHead className="text-end">الإجراءات</TableHead>
                                        </TableRow>
                                    }
                                    renderMobileItem={(body) => (
                                        <div className={!body.is_active ? 'rounded-md bg-muted/35 p-2' : undefined}>
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="font-semibold text-foreground">{body.name_ar}</div>
                                                    <div className="text-xs text-muted-foreground">
                                                        {KIND_LABELS[body.kind] ?? body.kind}
                                                    </div>
                                                </div>
                                                <Badge variant={body.is_active ? 'success' : 'secondary'}>
                                                    {body.is_active ? 'نشط' : 'مخفي'}
                                                </Badge>
                                            </div>
                                            {canManage && (
                                                <div className="mt-2 flex items-center justify-end gap-1.5">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={!canEditLoaded}
                                                        onClick={() => openEditDialog(body)}
                                                    >
                                                        <Edit className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                        تعديل
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={!canEditLoaded || deletingId === body.id}
                                                        onClick={() => handleDeleteBody(body)}
                                                        aria-label={`حذف ${body.name_ar}`}
                                                        className="text-destructive hover:text-destructive"
                                                    >
                                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    renderDesktopRow={(body) => (
                                        <TableRow
                                            key={body.id}
                                            className={!body.is_active ? 'bg-muted/35' : undefined}
                                        >
                                            <TableCell>
                                                <div className="font-semibold text-foreground">
                                                    {body.name_ar}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                                    <span dir="ltr">{body.slug}</span>
                                                    {body.website && (
                                                        <a
                                                            href={body.website}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="inline-flex items-center gap-0.5 text-primary hover:underline"
                                                        >
                                                            الموقع
                                                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                                        </a>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {KIND_LABELS[body.kind] ?? body.kind}
                                            </TableCell>
                                            <TableCell className="text-xs">
                                                {body.head_name_ar ? (
                                                    <div>
                                                        <div className="font-medium text-foreground">
                                                            {body.head_name_ar}
                                                        </div>
                                                        {body.head_title_ar && (
                                                            <div className="text-muted-foreground">
                                                                {body.head_title_ar}
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground">—</span>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={body.is_active ? 'success' : 'secondary'}>
                                                    {body.is_active ? 'نشط' : 'مخفي'}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {canManage && (
                                                        <>
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={!canEditLoaded}
                                                                onClick={() => openEditDialog(body)}
                                                            >
                                                                <Edit className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                                تعديل
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                disabled={!canEditLoaded || deletingId === body.id}
                                                                onClick={() => handleDeleteBody(body)}
                                                                aria-label={`حذف ${body.name_ar}`}
                                                                className="text-destructive hover:text-destructive"
                                                            >
                                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )}
                                />
                            )}
                        </div>
                    </>
                )}
            </section>

            {/* Save Subordinate Body Dialog */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent dir="rtl" className="max-h-[90vh] max-w-lg overflow-y-auto">
                    <DialogHeader className="text-start">
                        <DialogTitle>
                            {editingBody ? `تعديل الجهة: ${editingBody.name_ar}` : 'إضافة جهة تابعة جديدة'}
                        </DialogTitle>
                        <DialogDescription>
                            أدخل تفاصيل المديرية أو الهيئة أو المؤسسة التابعة للوزارة المختارة.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSaveBody} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="mb-name-ar">الاسم بالعربية</Label>
                            <Input
                                id="mb-name-ar"
                                value={form.name_ar}
                                onChange={(e) => setForm((f) => ({ ...f, name_ar: e.target.value }))}
                                required
                                {...fieldA11y('mb-name-ar', errors.name_ar)}
                            />
                            <FieldError id="mb-name-ar-error" message={errors.name_ar} />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="mb-kind">نوع الجهة</Label>
                                <Select
                                    value={form.kind}
                                    onValueChange={(v) => setForm((f) => ({ ...f, kind: v as MinistrySubordinateBodyKind }))}
                                >
                                    <SelectTrigger id="mb-kind">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {kinds.map((kind) => (
                                            <SelectItem key={kind} value={kind}>
                                                {KIND_LABELS[kind] ?? kind}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="mb-slug">المعرّف (اختياري)</Label>
                                <Input
                                    id="mb-slug"
                                    dir="ltr"
                                    value={form.slug}
                                    onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                                    placeholder="auto-generated"
                                    {...fieldA11y('mb-slug', errors.slug)}
                                />
                                <FieldError id="mb-slug-error" message={errors.slug} />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="mb-head-name">اسم المسؤول (اختياري)</Label>
                                <Input
                                    id="mb-head-name"
                                    value={form.head_name_ar}
                                    onChange={(e) => setForm((f) => ({ ...f, head_name_ar: e.target.value }))}
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="mb-head-title">الصفة الوظيفية (اختياري)</Label>
                                <Input
                                    id="mb-head-title"
                                    value={form.head_title_ar}
                                    onChange={(e) => setForm((f) => ({ ...f, head_title_ar: e.target.value }))}
                                    placeholder="المدير العام"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="mb-official-entity">معرّف الجهة في الحسابات الرسمية (اختياري)</Label>
                                <Input
                                    id="mb-official-entity"
                                    dir="ltr"
                                    value={form.official_entity_id}
                                    onChange={(e) => setForm((f) => ({ ...f, official_entity_id: e.target.value }))}
                                    {...fieldA11y('mb-official-entity', errors.official_entity_id)}
                                />
                                <FieldError id="mb-official-entity-error" message={errors.official_entity_id} />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="mb-sort-order">ترتيب العرض</Label>
                                <Input
                                    id="mb-sort-order"
                                    type="number"
                                    min={0}
                                    value={form.sort_order}
                                    onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="mb-source-url">رابط المصدر (اختياري)</Label>
                            <Input
                                id="mb-source-url"
                                type="url"
                                dir="ltr"
                                value={form.source_url}
                                onChange={(e) => setForm((f) => ({ ...f, source_url: e.target.value }))}
                                placeholder="https://…"
                                {...fieldA11y('mb-source-url', errors.source_url)}
                            />
                            <FieldError id="mb-source-url-error" message={errors.source_url} />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="mb-description">وصف المهام (اختياري)</Label>
                            <Textarea
                                id="mb-description"
                                rows={3}
                                value={form.description_ar}
                                onChange={(e) => setForm((f) => ({ ...f, description_ar: e.target.value }))}
                            />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <Label htmlFor="mb-active" className="cursor-pointer">
                                نشط ويظهر للجمهور
                            </Label>
                            <Switch
                                id="mb-active"
                                checked={form.is_active}
                                onCheckedChange={(checked) => setForm((f) => ({ ...f, is_active: checked }))}
                            />
                        </div>

                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setDialogOpen(false)}
                                disabled={saving}
                            >
                                إلغاء
                            </Button>
                            <Button type="submit" disabled={saving}>
                                {saving ? 'جارٍ الحفظ…' : 'حفظ'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AdminLayout>
    );
}
