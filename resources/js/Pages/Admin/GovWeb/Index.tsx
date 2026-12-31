import React, { useMemo, useState } from 'react';
import {
    ClipboardCheck,
    Edit,
    ExternalLink,
    Globe,
    Plus,
    RefreshCw,
    RotateCcw,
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
    govWebAdminApi,
    type GovWebAdminSiteDetail,
    type GovWebManualCheckInput,
    type GovWebManualCheckStatus,
    type GovWebUpsertPayload,
} from '@/Domain/govweb/api';
import {
    GOVWEB_CATEGORY_LABELS,
    GOVWEB_HEALTH_META,
} from '@/Domain/govweb/constants';
import type {
    GovWebCategory,
    GovWebHealthStatus,
    GovWebRulesPayload,
    GovWebSiteSummary,
} from '@/Domain/govweb/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';

interface GovWebAdminIndexProps {
    sites: GovWebSiteSummary[];
    rulesCatalog: GovWebRulesPayload;
    categories: GovWebCategory[];
    healthStatuses: GovWebHealthStatus[];
}

interface SiteFormState {
    slug: string;
    name_ar: string;
    name_en: string;
    url: string;
    category: GovWebCategory;
    ministry_slug: string;
    is_active: boolean;
    notes_ar: string;
}

const EMPTY_FORM: SiteFormState = {
    slug: '',
    name_ar: '',
    name_en: '',
    url: '',
    category: 'ministry',
    ministry_slug: '',
    is_active: true,
    notes_ar: '',
};

const HEALTH_VARIANTS: Record<GovWebHealthStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
    up: 'success',
    degraded: 'warning',
    down: 'destructive',
    geo_blocked: 'warning',
    soft_404: 'destructive',
    unchecked: 'secondary',
};

export default function GovWebAdminIndex({
    sites: initialSites,
    rulesCatalog,
    categories,
    healthStatuses,
}: GovWebAdminIndexProps) {
    const can = useCan();
    const canEdit = can('govweb.edit');
    const canScan = can('govweb.scan');

    const [sites, setSites] = useState<GovWebSiteSummary[]>(initialSites);
    const [query, setQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState<'all' | GovWebCategory>('all');
    const [healthFilter, setHealthFilter] = useState<'all' | GovWebHealthStatus>('all');
    const [syncing, setSyncing] = useState(false);

    // Upsert site dialog
    const [upsertOpen, setUpsertOpen] = useState(false);
    const [editingSite, setEditingSite] = useState<GovWebSiteSummary | null>(null);
    const [form, setForm] = useState<SiteFormState>(EMPTY_FORM);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    // Manual checks dialog
    const [checksOpen, setChecksOpen] = useState(false);
    const [checksDetail, setChecksDetail] = useState<GovWebAdminSiteDetail | null>(null);
    const [checksDraft, setChecksDraft] = useState<Record<string, { status: GovWebManualCheckStatus | ''; note_ar: string }>>({});
    const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
    const [savingChecks, setSavingChecks] = useState(false);

    const manualRules = useMemo(
        () => rulesCatalog.rules.filter((r) => r.check_mode === 'manual'),
        [rulesCatalog.rules],
    );

    const isFiltered = query.trim() !== '' || categoryFilter !== 'all' || healthFilter !== 'all';

    const filteredSites = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return sites.filter((site) => {
            if (categoryFilter !== 'all' && site.category !== categoryFilter) return false;
            if (healthFilter !== 'all' && site.latest_health_status !== healthFilter) return false;
            if (!needle) return true;
            return [site.name_ar, site.name_en, site.slug, site.canonical_host, site.ministry_slug]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(needle);
        });
    }, [sites, query, categoryFilter, healthFilter]);

    const clearFilters = () => {
        setQuery('');
        setCategoryFilter('all');
        setHealthFilter('all');
    };

    const openCreateDialog = () => {
        setEditingSite(null);
        setForm(EMPTY_FORM);
        setErrors({});
        setUpsertOpen(true);
    };

    const openEditDialog = (site: GovWebSiteSummary) => {
        setEditingSite(site);
        setForm({
            slug: site.slug,
            name_ar: site.name_ar,
            name_en: site.name_en ?? '',
            url: site.url,
            category: site.category,
            ministry_slug: site.ministry_slug ?? '',
            is_active: site.is_active,
            notes_ar: site.notes_ar ?? '',
        });
        setErrors({});
        setUpsertOpen(true);
    };

    const handleSaveSite = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setErrors({});

        const payload: GovWebUpsertPayload = {
            slug: form.slug.trim() || undefined,
            name_ar: form.name_ar.trim(),
            name_en: form.name_en.trim() || null,
            url: form.url.trim(),
            category: form.category,
            ministry_slug: form.ministry_slug.trim() || null,
            is_active: form.is_active,
            notes_ar: form.notes_ar.trim() || null,
        };

        try {
            const saved = await govWebAdminApi.upsert(payload);
            setSites((prev) => {
                const exists = prev.some((s) => s.id === saved.id);
                return exists
                    ? prev.map((s) => (s.id === saved.id ? saved : s))
                    : [saved, ...prev];
            });
            setUpsertOpen(false);
            notify.success(editingSite ? 'تم تحديث بيانات الموقع.' : 'تمت إضافة الموقع إلى المرصد.');
        } catch (err) {
            setErrors(apiFieldErrors(err));
            notify.error(apiErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const openManualChecks = async (site: GovWebSiteSummary) => {
        setLoadingSlug(site.slug);
        try {
            const detail = await govWebAdminApi.show(site.slug);
            const initial: Record<string, { status: GovWebManualCheckStatus | ''; note_ar: string }> = {};
            for (const rule of manualRules) {
                const existing = detail.manual_checks[rule.id];
                initial[rule.id] = {
                    status: existing?.status ?? '',
                    note_ar: existing?.note_ar ?? '',
                };
            }
            setChecksDetail(detail);
            setChecksDraft(initial);
            setChecksOpen(true);
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setLoadingSlug(null);
        }
    };

    const handleSaveManualChecks = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!checksDetail) return;

        const checks: GovWebManualCheckInput[] = Object.entries(checksDraft)
            .filter(([, entry]) => entry.status !== '')
            .map(([ruleId, entry]) => ({
                rule_id: ruleId,
                status: entry.status as GovWebManualCheckStatus,
                note_ar: entry.note_ar.trim() || null,
            }));

        if (checks.length === 0) {
            notify.error('اختر حالة واحدة على الأقل قبل الحفظ.');
            return;
        }

        setSavingChecks(true);
        try {
            const updated = await govWebAdminApi.updateManualChecks(
                checksDetail.site.slug,
                checks,
                checksDetail.site.url,
            );
            setSites((prev) =>
                prev.map((row) => (row.id === updated.site.id ? updated.site : row)),
            );
            setChecksOpen(false);
            notify.success('تم حفظ التحقق اليدوي وإعادة احتساب النتيجة.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setSavingChecks(false);
        }
    };

    const handleSync = async () => {
        const ok = await confirmDialog({
            title: 'مزامنة المواقع من الأدلة؟',
            description: 'سيتم جلب المواقع الجديدة من الحسابات الرسمية والتطبيقات الحكومية ودليل المواقع دون المساس بسجلّ الفحوصات أو التحقق اليدوي.',
            confirmText: 'بدء المزامنة',
        });
        if (!ok) return;

        setSyncing(true);
        try {
            const stats = await govWebAdminApi.sync();
            const refreshed = await govWebAdminApi.list();
            setSites(refreshed);
            notify.success(
                `اكتملت المزامنة: أُضيف ${stats.created.toLocaleString('ar-SY-u-nu-latn')}، حُدّث ${stats.updated.toLocaleString('ar-SY-u-nu-latn')}، الإجمالي ${stats.total.toLocaleString('ar-SY-u-nu-latn')}.`,
            );
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setSyncing(false);
        }
    };

    return (
        <AdminLayout
            title="إدارة مرصد المواقع الحكومية"
            subtitle="متابعة المواقع الحكومية السورية ونتائج مطابقتها لدليل الهيئة (NAITS) والتحقق اليدوي والمزامنة."
            activeSection="gov_web"
            publicHref="/gov-web"
            publicLabel="صفحة المرصد"
            actions={
                <>
                    {canScan && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={syncing}
                            onClick={handleSync}
                        >
                            <RefreshCw
                                className={`me-1.5 h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                            />
                            {syncing ? 'جارٍ المزامنة…' : 'مزامنة الأدلة'}
                        </Button>
                    )}
                    {canEdit && (
                        <Button type="button" size="sm" onClick={openCreateDialog}>
                            <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                            إضافة موقع
                        </Button>
                    )}
                </>
            }
        >
            <section className="space-y-4">
                <div className="flex flex-col gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                        <div className="md:col-span-2">
                            <DirectorySearch
                                value={query}
                                onChange={setQuery}
                                ariaLabel="البحث في المواقع الحكومية"
                                placeholder="ابحث بالاسم أو النطاق أو المعرّف…"
                            />
                        </div>

                        <div>
                            <Label htmlFor="govweb-category-filter" className="sr-only">
                                تصفية حسب التصنيف
                            </Label>
                            <Select
                                value={categoryFilter}
                                onValueChange={(v) => setCategoryFilter(v as 'all' | GovWebCategory)}
                            >
                                <SelectTrigger id="govweb-category-filter">
                                    <SelectValue placeholder="كل التصنيفات" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">كل التصنيفات</SelectItem>
                                    {categories.map((cat) => (
                                        <SelectItem key={cat} value={cat}>
                                            {GOVWEB_CATEGORY_LABELS[cat] ?? cat}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div>
                            <Label htmlFor="govweb-health-filter" className="sr-only">
                                تصفية حسب التوفّر
                            </Label>
                            <Select
                                value={healthFilter}
                                onValueChange={(v) => setHealthFilter(v as 'all' | GovWebHealthStatus)}
                            >
                                <SelectTrigger id="govweb-health-filter">
                                    <SelectValue placeholder="كل حالات التوفّر" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">كل حالات التوفّر</SelectItem>
                                    {healthStatuses.map((status) => (
                                        <SelectItem key={status} value={status}>
                                            {GOVWEB_HEALTH_META[status]?.labelAr ?? status}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                        <DirectoryResultCount>
                            عرض {filteredSites.length.toLocaleString('ar-SY-u-nu-latn')} من أصل{' '}
                            {sites.length.toLocaleString('ar-SY-u-nu-latn')} موقع
                        </DirectoryResultCount>
                        {isFiltered && (
                            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                                <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                مسح الفلاتر
                            </Button>
                        )}
                    </div>
                </div>

                {filteredSites.length === 0 ? (
                    <DirectoryEmptyState
                        icon={Globe}
                        title="لا توجد مواقع مطابقة"
                        description="جرّب تغيير معايير البحث أو مزامنة المواقع من الأدلة."
                        directory={{ isFiltered, clear: clearFilters }}
                    />
                ) : (
                    <ResponsiveTable
                        items={filteredSites}
                        getKey={(site) => site.id}
                        mobileLabel="قائمة المواقع الحكومية"
                        desktopHeader={
                            <TableRow>
                                <TableHead>الموقع</TableHead>
                                <TableHead>التصنيف</TableHead>
                                <TableHead>التوفّر</TableHead>
                                <TableHead>النتيجة (NAITS)</TableHead>
                                <TableHead>التحقق اليدوي</TableHead>
                                <TableHead className="text-end">الإجراءات</TableHead>
                            </TableRow>
                        }
                        renderMobileItem={(site) => (
                            <div className={!site.is_active ? 'rounded-md bg-muted/35 p-2' : undefined}>
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="font-semibold text-foreground">{site.name_ar}</div>
                                        <div className="text-xs text-muted-foreground" dir="ltr">
                                            {site.canonical_host}
                                        </div>
                                    </div>
                                    <Badge variant={HEALTH_VARIANTS[site.latest_health_status]}>
                                        {GOVWEB_HEALTH_META[site.latest_health_status]?.labelAr ?? site.latest_health_status}
                                    </Badge>
                                </div>
                                {canEdit && (
                                    <div className="mt-2 flex items-center justify-end gap-1.5">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={loadingSlug === site.slug}
                                            onClick={() => openManualChecks(site)}
                                        >
                                            <ClipboardCheck className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                            التحقق اليدوي
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => openEditDialog(site)}
                                            aria-label={`تعديل ${site.name_ar}`}
                                        >
                                            <Edit className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    </div>
                                )}
                            </div>
                        )}
                        renderDesktopRow={(site) => (
                            <TableRow
                                key={site.id}
                                className={!site.is_active ? 'bg-muted/35' : undefined}
                            >
                                <TableCell>
                                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                                        <span>{site.name_ar}</span>
                                        {!site.is_active && (
                                            <Badge variant="secondary">غير نشط</Badge>
                                        )}
                                    </div>
                                    <a
                                        href={site.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        dir="ltr"
                                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                                    >
                                        <span>{site.canonical_host}</span>
                                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                    </a>
                                </TableCell>
                                <TableCell className="text-sm">
                                    {GOVWEB_CATEGORY_LABELS[site.category] ?? site.category}
                                </TableCell>
                                <TableCell>
                                    <Badge variant={HEALTH_VARIANTS[site.latest_health_status]}>
                                        {GOVWEB_HEALTH_META[site.latest_health_status]?.labelAr ?? site.latest_health_status}
                                    </Badge>
                                </TableCell>
                                <TableCell className="tabular-nums text-sm font-semibold">
                                    {site.latest_score !== null
                                        ? `${site.latest_score.toLocaleString('ar-SY-u-nu-latn')}%`
                                        : '—'}
                                </TableCell>
                                <TableCell className="tabular-nums text-xs text-muted-foreground">
                                    {site.manual_checks_count.toLocaleString('ar-SY-u-nu-latn')} بند
                                </TableCell>
                                <TableCell>
                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                        {canEdit && (
                                            <>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={loadingSlug === site.slug}
                                                    onClick={() => openManualChecks(site)}
                                                >
                                                    <ClipboardCheck className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                    التحقق اليدوي
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => openEditDialog(site)}
                                                    aria-label={`تعديل ${site.name_ar}`}
                                                >
                                                    <Edit className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                </TableCell>
                            </TableRow>
                        )}
                    />
                )}
            </section>

            {/* Upsert Site Dialog */}
            <Dialog open={upsertOpen} onOpenChange={setUpsertOpen}>
                <DialogContent dir="rtl" className="max-h-[90vh] max-w-lg overflow-y-auto">
                    <DialogHeader className="text-start">
                        <DialogTitle>
                            {editingSite ? `تعديل الموقع: ${editingSite.name_ar}` : 'إضافة موقع حكومي جديد'}
                        </DialogTitle>
                        <DialogDescription>
                            أدخل بيانات الموقع الحكومي لمتابعته في مرصد المواقع الحكومية.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSaveSite} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="gw-name-ar">الاسم بالعربية</Label>
                            <Input
                                id="gw-name-ar"
                                value={form.name_ar}
                                onChange={(e) => setForm((f) => ({ ...f, name_ar: e.target.value }))}
                                required
                                {...fieldA11y('gw-name-ar', errors.name_ar)}
                            />
                            <FieldError id="gw-name-ar-error" message={errors.name_ar} />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="gw-slug">المعرّف (slug)</Label>
                                <Input
                                    id="gw-slug"
                                    dir="ltr"
                                    value={form.slug}
                                    onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                                    placeholder="auto-generated"
                                    disabled={editingSite !== null}
                                    {...fieldA11y('gw-slug', errors.slug)}
                                />
                                <FieldError id="gw-slug-error" message={errors.slug} />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="gw-category">التصنيف</Label>
                                <Select
                                    value={form.category}
                                    onValueChange={(v) => setForm((f) => ({ ...f, category: v as GovWebCategory }))}
                                >
                                    <SelectTrigger id="gw-category">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {categories.map((cat) => (
                                            <SelectItem key={cat} value={cat}>
                                                {GOVWEB_CATEGORY_LABELS[cat] ?? cat}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="gw-url">رابط الموقع</Label>
                            <Input
                                id="gw-url"
                                type="url"
                                dir="ltr"
                                value={form.url}
                                onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                                placeholder="https://example.gov.sy"
                                required
                                {...fieldA11y('gw-url', errors.url)}
                            />
                            <FieldError id="gw-url-error" message={errors.url} />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="gw-name-en">الاسم بالإنكليزية (اختياري)</Label>
                                <Input
                                    id="gw-name-en"
                                    dir="ltr"
                                    value={form.name_en}
                                    onChange={(e) => setForm((f) => ({ ...f, name_en: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="gw-ministry-slug">معرّف الوزارة (اختياري)</Label>
                                <Input
                                    id="gw-ministry-slug"
                                    dir="ltr"
                                    value={form.ministry_slug}
                                    onChange={(e) => setForm((f) => ({ ...f, ministry_slug: e.target.value }))}
                                    placeholder="communications"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="gw-notes">ملاحظات تحريرية (اختياري)</Label>
                            <Textarea
                                id="gw-notes"
                                rows={3}
                                value={form.notes_ar}
                                onChange={(e) => setForm((f) => ({ ...f, notes_ar: e.target.value }))}
                            />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                            <Label htmlFor="gw-active" className="cursor-pointer">
                                نشط ويظهر في المرصد العام
                            </Label>
                            <Switch
                                id="gw-active"
                                checked={form.is_active}
                                onCheckedChange={(checked) => setForm((f) => ({ ...f, is_active: checked }))}
                            />
                        </div>

                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setUpsertOpen(false)}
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

            {/* Manual Checks Editor Dialog */}
            <Dialog open={checksOpen} onOpenChange={setChecksOpen}>
                <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto">
                    <DialogHeader className="text-start">
                        <DialogTitle>
                            التحقق اليدوي لبنود الدليل: {checksDetail?.site.name_ar}
                        </DialogTitle>
                        <DialogDescription>
                            قيّم البنود اليدوية (مطابق / غير مطابق / لا ينطبق) ليُعاد احتساب النتيجة الإجمالية فوراً.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSaveManualChecks} className="space-y-3">
                        {manualRules.map((rule) => {
                            const draft = checksDraft[rule.id] ?? { status: '', note_ar: '' };
                            return (
                                <div
                                    key={rule.id}
                                    className="space-y-2 rounded-lg border border-border bg-card p-3"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm font-semibold text-foreground">
                                                {rule.clause} — {rule.title_ar}
                                            </div>
                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                {rule.description_ar}
                                            </p>
                                        </div>
                                        <div className="w-36 shrink-0">
                                            <Label htmlFor={`check-status-${rule.id}`} className="sr-only">
                                                حالة البند {rule.title_ar}
                                            </Label>
                                            <Select
                                                value={draft.status || '__unset__'}
                                                onValueChange={(val) =>
                                                    setChecksDraft((prev) => ({
                                                        ...prev,
                                                        [rule.id]: {
                                                            ...draft,
                                                            status: val === '__unset__' ? '' : (val as GovWebManualCheckStatus),
                                                        },
                                                    }))
                                                }
                                            >
                                                <SelectTrigger id={`check-status-${rule.id}`}>
                                                    <SelectValue placeholder="غير محدد" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="__unset__">غير محدد</SelectItem>
                                                    <SelectItem value="pass">مطابق</SelectItem>
                                                    <SelectItem value="fail">غير مطابق</SelectItem>
                                                    <SelectItem value="na">لا ينطبق</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>

                                    {draft.status !== '' && (
                                        <Input
                                            aria-label={`ملاحظة حول ${rule.title_ar}`}
                                            placeholder="ملاحظة توضيحية (اختياري)…"
                                            value={draft.note_ar}
                                            onChange={(e) =>
                                                setChecksDraft((prev) => ({
                                                    ...prev,
                                                    [rule.id]: { ...draft, note_ar: e.target.value },
                                                }))
                                            }
                                        />
                                    )}
                                </div>
                            );
                        })}

                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setChecksOpen(false)}
                                disabled={savingChecks}
                            >
                                إلغاء
                            </Button>
                            <Button type="submit" disabled={savingChecks}>
                                {savingChecks ? 'جارٍ الحفظ…' : 'حفظ التحقق اليدوي'}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AdminLayout>
    );
}
