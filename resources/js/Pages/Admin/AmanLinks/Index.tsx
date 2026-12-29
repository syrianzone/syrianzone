import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
    AlertTriangle,
    ChevronDown,
    ChevronUp,
    Globe,
    Layers,
    Link2,
    Loader2,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    ShieldAlert,
    ShieldCheck,
    ShieldOff,
    Trash2,
} from 'lucide-react';
import { AdminLayout } from '@/Components/admin/AdminLayout';
import { Node } from '@/Components/brand/Node';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Alert, AlertDescription } from '@/Components/ui/alert';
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
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { Textarea } from '@/Components/ui/textarea';
import {
    deleteAmanLinkCase, listAmanLinkCases, publishAmanWarning, reviewAmanLink, warningLabels,
    type AmanLinkCase, type LinkCaseStatus, type LinkScope, type WarningCategory,
} from '@/Domain/aman/links';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';

const STATUS_TABS: readonly { id: LinkCaseStatus; label: string; emptyTitle: string; emptyDescription: string }[] = [
    {
        id: 'pending',
        label: 'بانتظار المراجعة',
        emptyTitle: 'لا توجد بلاغات معلّقة',
        emptyDescription: 'كل بلاغات الزوار تمت مراجعتها. ستظهر البلاغات الجديدة هنا مكدّسة حسب النطاق فور ورودها.',
    },
    {
        id: 'published',
        label: 'تحذيرات منشورة',
        emptyTitle: 'لا توجد تحذيرات منشورة',
        emptyDescription: 'يمكنك إضافة تحذير جديد من زر «إضافة تحذير» في أعلى الصفحة.',
    },
    {
        id: 'dismissed',
        label: 'مستبعدة ومسحوبة',
        emptyTitle: 'لا توجد سجلات مستبعدة',
        emptyDescription: 'البلاغات التي تُستبعد أو التحذيرات المسحوبة تظهر هنا ويمكن إعادة مراجعتها أو حذفها نهائياً.',
    },
];

const STATUS_IDS: readonly LinkCaseStatus[] = STATUS_TABS.map(tab => tab.id);

const SCOPE_LABELS: Record<LinkScope, string> = {
    url: 'رابط محدد',
    host: 'نطاق كامل',
};

interface DomainStack {
    host: string;
    items: AmanLinkCase[];
    totalPending: number;
    totalReports: number;
    latestDate: string;
}

function categoryBadgeVariant(category: WarningCategory | null): 'destructive' | 'warning' | 'secondary' {
    if (!category) return 'secondary';
    return category === 'suspicious' ? 'warning' : 'destructive';
}

function formatCount(count: number, singular: string, dual: string, plural: string, accusative: string): string {
    const formatted = count.toLocaleString('ar-SY-u-nu-latn');
    if (count === 1) return singular;
    if (count === 2) return dual;
    if (count >= 3 && count <= 10) return `${formatted} ${plural}`;
    return `${formatted} ${accusative}`;
}

export default function AdminAmanLinks() {
    const [status, setStatus] = useState<LinkCaseStatus>('pending');
    const [page, setPage] = useState(1);
    const [version, setVersion] = useState(0);
    const [cases, setCases] = useState<AmanLinkCase[]>([]);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [query, setQuery] = useState('');
    const [appliedQuery, setAppliedQuery] = useState('');
    const [saving, setSaving] = useState(false);
    const [expandedHosts, setExpandedHosts] = useState<Record<string, boolean>>({});

    // Add / Review dialog state
    const [editing, setEditing] = useState<AmanLinkCase | null>(null);
    const [editingHostCount, setEditingHostCount] = useState(1);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [target, setTarget] = useState('');
    const [scope, setScope] = useState<LinkScope>('host');
    const [category, setCategory] = useState<WarningCategory>('scam');
    const [publicNote, setPublicNote] = useState('');
    const [reference, setReference] = useState('');
    const [formError, setFormError] = useState('');

    useEffect(() => {
        const next = query.trim();
        if (next === appliedQuery) return;
        const timer = window.setTimeout(() => {
            setLoading(true);
            setAppliedQuery(next);
            setPage(1);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [query, appliedQuery]);

    useEffect(() => {
        const controller = new AbortController();
        listAmanLinkCases(status, page, controller.signal, appliedQuery).then((result) => {
            if (controller.signal.aborted) return;
            setLoadError('');
            setCases(result.data);
            setHasMore(result.meta.has_more);
        }).catch((cause) => {
            if (controller.signal.aborted) return;
            const message = apiErrorMessage(cause, 'تعذّر جلب البلاغات والتحذيرات.');
            setLoadError(message);
            notify.error(message);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [status, page, version, appliedQuery]);

    function reload() {
        setLoading(true);
        setLoadError('');
        setVersion(value => value + 1);
    }

    function changeStatus(nextStatus: LinkCaseStatus) {
        if (nextStatus === status) return;
        setStatus(nextStatus);
        setPage(1);
        setQuery('');
        setAppliedQuery('');
        setExpandedHosts({});
        reload();
    }

    const tabs = useTabList<LinkCaseStatus>({
        ids: STATUS_IDS,
        active: status,
        onChange: changeStatus,
        dir: 'rtl',
    });

    // Search runs on the server (before pagination), so the page is already filtered.
    const filteredCases = cases;

    const pendingStacks = useMemo<DomainStack[]>(() => {
        if (status !== 'pending') return [];
        const groups = new Map<string, AmanLinkCase[]>();
        for (const item of filteredCases) {
            const key = item.host || item.target;
            const list = groups.get(key);
            if (list) {
                list.push(item);
            } else {
                groups.set(key, [item]);
            }
        }

        return Array.from(groups.entries()).map(([host, items]) => {
            const totalPending = Math.max(items.length, ...items.map(item => item.host_pending_count || 0));
            const totalReports = Math.max(
                items.reduce((sum, item) => sum + Math.max(1, item.report_count || 1), 0),
                ...items.map(item => item.host_report_total || 0),
            );
            const latestDate = items
                .map(item => item.host_last_reported_at ?? item.last_reported_at ?? item.created_at ?? '')
                .sort()
                .at(-1)?.slice(0, 10) ?? '';

            return { host, items, totalPending, totalReports, latestDate };
        });
    }, [filteredCases, status]);

    const activeTab = STATUS_TABS.find(tab => tab.id === status) ?? STATUS_TABS[0];
    const isFiltered = appliedQuery !== '' || query.trim() !== '';

    function openDialog(item: AmanLinkCase | null, initialScope?: LinkScope, hostPendingCount = 1) {
        const resolvedScope: LinkScope = initialScope ?? (item ? item.scope : 'host');
        setEditing(item);
        setEditingHostCount(hostPendingCount);
        setTarget(item?.target ?? '');
        setScope(resolvedScope);
        setCategory(item?.category ?? 'scam');
        setPublicNote(item?.public_note ?? '');
        setReference(item?.review_reference ?? '');
        setFormError('');
        setDialogOpen(true);
    }

    const canChangeScope = !editing || editing.status === 'pending';
    const effectiveDialogTarget = editing
        ? (scope === 'host' && editing.host ? editing.host : editing.target)
        : target;

    async function publish(event: FormEvent) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        const details = { category, public_note: publicNote.trim(), review_reference: reference.trim() };
        try {
            let resolvedCount = 1;
            if (editing) {
                const res = await reviewAmanLink(editing.id, {
                    status: 'published',
                    scope,
                    apply_to_host: scope === 'host',
                    ...details,
                });
                resolvedCount = res.data.resolved_count;
            } else {
                const res = await publishAmanWarning(target.trim(), scope, details);
                resolvedCount = res.data.resolved_count;
            }

            if (editing?.status === 'published') {
                notify.success('تم تحديث التحذير.');
            } else if (scope === 'host' && resolvedCount > 1) {
                notify.success(`تم نشر تحذير النطاق ومعالجة ${formatCount(resolvedCount, 'بلاغ واحد', 'بلاغين', 'بلاغات', 'بلاغاً')} عليه.`);
            } else {
                notify.success('تم نشر التحذير.');
            }
            setDialogOpen(false);
            setStatus('published');
            setPage(1);
            reload();
        } catch (cause) {
            const fields = apiFieldErrors(cause);
            const message = fields.link_url || fields.public_note || fields.review_reference || apiErrorMessage(cause, 'تعذّر نشر التحذير.');
            setFormError(message);
            notify.error(message);
        } finally {
            setSaving(false);
        }
    }

    async function dismiss(item: AmanLinkCase, applyToHost = false, hostCount = 1) {
        const withdrawing = item.status === 'published';
        const bulkHost = !withdrawing && applyToHost && hostCount > 1;
        const accepted = await confirmDialog({
            title: withdrawing
                ? 'سحب التحذير؟'
                : bulkHost
                    ? `استبعاد جميع بلاغات النطاق (${hostCount.toLocaleString('ar-SY-u-nu-latn')})؟`
                    : 'استبعاد البلاغ؟',
            description: withdrawing
                ? 'سيختفي هذا التحذير من نتائج الفحص العامة، ويمكنك إعادة نشره لاحقاً من قائمة المستبعدة.'
                : bulkHost
                    ? `ستُستبعد جميع البلاغات المعلّقة على النطاق ${item.host} دفعة واحدة وتُمسح ملاحظات المبلّغين تلقائياً لحماية الخصوصية.`
                    : 'سينتقل البلاغ إلى قائمة المستبعدة وتُمسح ملاحظة المبلّغ تلقائياً لحماية الخصوصية.',
            confirmText: withdrawing ? 'سحب التحذير' : bulkHost ? 'استبعاد الكل' : 'استبعاد البلاغ',
            cancelText: 'إلغاء',
            destructive: true,
        });
        if (!accepted) return;
        setSaving(true);
        try {
            const res = await reviewAmanLink(item.id, { status: 'dismissed', apply_to_host: bulkHost });
            if (withdrawing) {
                notify.success('تم سحب التحذير.');
            } else if (bulkHost && res.data.resolved_count > 1) {
                notify.success(`تم استبعاد ${formatCount(res.data.resolved_count, 'بلاغ واحد', 'بلاغين', 'بلاغات', 'بلاغاً')} على النطاق ${item.host}.`);
            } else {
                notify.success('تم استبعاد البلاغ.');
            }
            if (editing?.id === item.id) setDialogOpen(false);
            if (bulkHost) {
                setPage(1);
            } else if (cases.length === 1 && page > 1) {
                setPage(page - 1);
            }
            reload();
        } catch (cause) {
            notify.error(apiErrorMessage(cause, 'تعذّر حفظ المراجعة.'));
        } finally {
            setSaving(false);
        }
    }

    async function remove(item: AmanLinkCase) {
        const accepted = await confirmDialog({
            title: 'حذف السجل نهائياً؟',
            description: 'سيُحذف هذا الرابط وملاحظاته نهائياً من قاعدة البيانات ولن يظهر في نتائج الفحص أو الأرشيف.',
            confirmText: 'حذف نهائي',
            cancelText: 'إلغاء',
            destructive: true,
        });
        if (!accepted) return;
        setSaving(true);
        try {
            await deleteAmanLinkCase(item.id);
            notify.success('تم حذف السجل نهائياً.');
            if (editing?.id === item.id) setDialogOpen(false);
            if (cases.length === 1 && page > 1) setPage(page - 1);
            reload();
        } catch (cause) {
            notify.error(apiErrorMessage(cause, 'تعذّر حذف السجل.'));
        } finally {
            setSaving(false);
        }
    }

    return (
        <AdminLayout
            title="بلاغات الروابط وتحذيراتها"
            subtitle="تتكدّس بلاغات الزوار حسب النطاق ليصبح قرار المراجعة نافذاً على كل البلاغات المرتبطة به دفعة واحدة."
            activeSection="aman_links"
            publicHref="/aman/links"
            publicLabel="صفحة فحص الروابط"
            actions={
                <>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={loading || saving}
                        onClick={reload}
                    >
                        <RefreshCw
                            className={cn('me-1.5 h-4 w-4', loading && 'animate-spin')}
                            aria-hidden="true"
                        />
                        تحديث
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        disabled={saving}
                        onClick={() => openDialog(null, 'host', 1)}
                    >
                        <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                        إضافة تحذير
                    </Button>
                </>
            }
        >
            <section className="space-y-4">
                {/* Syrian Zone Underline Status Tabs */}
                <div className="border-b border-border">
                    <div
                        {...tabs.tabListProps}
                        aria-label="حالة البلاغات والتحذيرات"
                        className="flex items-center gap-6 overflow-x-auto no-scrollbar"
                    >
                        {STATUS_TABS.map(tab => {
                            const isActive = tab.id === status;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    {...tabs.tabProps(tab.id)}
                                    className={cn(
                                        'relative inline-flex min-h-11 shrink-0 items-center gap-1.5 pb-2.5 pt-1 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                        isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {isActive && <Node size="xs" />}
                                    <span>{tab.label}</span>
                                    {isActive && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute inset-x-0 -bottom-px h-0.5 bg-primary"
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Search & Summary Bar */}
                <div className="flex flex-col gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                    <DirectorySearch
                        value={query}
                        onChange={setQuery}
                        ariaLabel="البحث في بلاغات الروابط والتحذيرات"
                        placeholder="ابحث بالرابط أو النطاق أو الملاحظة أو المرجع…"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                        <DirectoryResultCount>
                            {loading
                                ? 'جارٍ تحميل السجلات…'
                                : status === 'pending'
                                    ? `عرض ${formatCount(pendingStacks.length, 'نطاق واحد', 'نطاقين', 'نطاقات', 'نطاقاً')} (${filteredCases.length.toLocaleString('ar-SY-u-nu-latn')} من أصل ${cases.length.toLocaleString('ar-SY-u-nu-latn')} سجل في الصفحة ${page.toLocaleString('ar-SY-u-nu-latn')})`
                                    : `عرض ${filteredCases.length.toLocaleString('ar-SY-u-nu-latn')} من أصل ${cases.length.toLocaleString('ar-SY-u-nu-latn')} سجل في الصفحة ${page.toLocaleString('ar-SY-u-nu-latn')}`}
                        </DirectoryResultCount>
                        {isFiltered && (
                            <Button type="button" variant="ghost" size="sm" onClick={() => setQuery('')}>
                                <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                مسح البحث
                            </Button>
                        )}
                    </div>
                </div>

                {/* Tab Panel Content */}
                <div {...tabs.panelProps(status)} aria-busy={loading} className="space-y-4">
                    {loading ? (
                        <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-16 text-sm text-muted-foreground">
                            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
                            <span role="status">جارٍ جلب السجلات…</span>
                        </div>
                    ) : loadError ? (
                        <Alert variant="destructive">
                            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                            <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
                                <AlertDescription>{loadError}</AlertDescription>
                                <Button type="button" variant="outline" size="sm" onClick={reload}>
                                    إعادة المحاولة
                                </Button>
                            </div>
                        </Alert>
                    ) : filteredCases.length === 0 ? (
                        <DirectoryEmptyState
                            icon={status === 'published' ? ShieldAlert : ShieldCheck}
                            title={isFiltered ? 'لا توجد نتائج مطابقة للبحث' : activeTab.emptyTitle}
                            description={isFiltered ? 'جرّب كلمات بحث أخرى أو امسح التصفية.' : activeTab.emptyDescription}
                            directory={isFiltered ? { isFiltered, clear: () => setQuery('') } : undefined}
                        />
                    ) : status === 'pending' ? (
                        <ul className="space-y-3" aria-label="البلاغات المعلّقة مكدّسة حسب النطاق">
                            {pendingStacks.map((stack) => {
                                const isMulti = stack.totalPending > 1;
                                const isExpanded = Boolean(expandedHosts[stack.host]);
                                const visibleItems = isExpanded ? stack.items : stack.items.slice(0, 3);
                                const hiddenCount = stack.items.length - visibleItems.length;
                                const primaryItem = stack.items[0];

                                return (
                                    <li
                                        key={stack.host}
                                        className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
                                    >
                                        {/* Domain stack header */}
                                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/30 px-4 py-3">
                                            <div className="min-w-0 space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-foreground">
                                                        <Globe className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                                                        <bdi dir="ltr" className="[overflow-wrap:anywhere]">{stack.host}</bdi>
                                                    </span>
                                                    {isMulti && (
                                                        <Badge variant="warning" className="gap-1">
                                                            <Layers className="h-3 w-3" aria-hidden="true" />
                                                            {formatCount(stack.totalPending, 'رابط معلّق', 'رابطان معلّقان', 'روابط معلّقة', 'رابطاً معلّقاً')}
                                                        </Badge>
                                                    )}
                                                    {stack.totalReports > stack.items.length && (
                                                        <Badge variant="secondary">
                                                            {formatCount(stack.totalReports, 'بلاغ واحد', 'بلاغان', 'بلاغات', 'بلاغاً')}
                                                        </Badge>
                                                    )}
                                                </div>
                                                <p className="text-xs text-muted-foreground">
                                                    آخر بلاغ:{' '}
                                                    <bdi dir="ltr" className="font-mono tabular-nums">{stack.latestDate}</bdi>
                                                    {isMulti && ' · قرار المراجعة هنا يسري على كل البلاغات المعلّقة لهذا النطاق.'}
                                                </p>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    disabled={saving}
                                                    onClick={() => openDialog(primaryItem, isMulti ? 'host' : 'url', stack.totalPending)}
                                                >
                                                    <ShieldAlert className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                                    {isMulti ? 'مراجعة النطاق' : 'مراجعة'}
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={saving}
                                                    onClick={() => { void dismiss(primaryItem, isMulti, stack.totalPending); }}
                                                >
                                                    <ShieldOff className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                                    {isMulti ? 'استبعاد الكل' : 'استبعاد'}
                                                </Button>
                                            </div>
                                        </div>

                                        {/* Stacked URL rows under this domain */}
                                        <ul className="divide-y divide-border/70">
                                            {visibleItems.map((item) => (
                                                <li
                                                    key={item.id}
                                                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
                                                >
                                                    <div className="min-w-0 flex-1 space-y-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                                            <bdi dir="ltr" className="break-all text-start font-mono text-xs font-semibold text-foreground">
                                                                {item.target}
                                                            </bdi>
                                                            {item.report_count > 1 && (
                                                                <Badge variant="outline" className="tabular-nums">
                                                                    {formatCount(item.report_count, 'بلاغ', 'بلاغان', 'بلاغات', 'بلاغاً')}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        {item.report_note && (
                                                            <p className="ps-5 whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                                                                {item.report_note}
                                                            </p>
                                                        )}
                                                    </div>

                                                    <div className="flex shrink-0 items-center justify-end gap-1">
                                                        {isMulti && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                disabled={saving}
                                                                onClick={() => openDialog(item, 'url', stack.totalPending)}
                                                            >
                                                                <Pencil className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                                هذا الرابط
                                                            </Button>
                                                        )}
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={saving}
                                                            onClick={() => { void remove(item); }}
                                                            aria-label={`حذف ${item.target} نهائياً`}
                                                            title="حذف نهائي"
                                                            className="text-destructive hover:text-destructive"
                                                        >
                                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                        </Button>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>

                                        {stack.items.length > 3 && (
                                            <div className="border-t border-border/70 bg-muted/20 px-4 py-2">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setExpandedHosts(prev => ({ ...prev, [stack.host]: !prev[stack.host] }))}
                                                >
                                                    {isExpanded ? (
                                                        <>
                                                            <ChevronUp className="me-1.5 h-4 w-4" aria-hidden="true" />
                                                            إخفاء الروابط الإضافية
                                                        </>
                                                    ) : (
                                                        <>
                                                            <ChevronDown className="me-1.5 h-4 w-4" aria-hidden="true" />
                                                            عرض باقي الروابط (+{hiddenCount.toLocaleString('ar-SY-u-nu-latn')})
                                                        </>
                                                    )}
                                                </Button>
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <ResponsiveTable
                            items={filteredCases}
                            getKey={(item) => item.id}
                            mobileLabel={activeTab.label}
                            desktopHeader={
                                <TableRow>
                                    <TableHead>الرابط / النطاق</TableHead>
                                    <TableHead>التصنيف</TableHead>
                                    <TableHead>الملاحظة والمرجع</TableHead>
                                    <TableHead>التاريخ</TableHead>
                                    <TableHead className="text-end">الإجراءات</TableHead>
                                </TableRow>
                            }
                            renderMobileItem={(item) => {
                                const noteText = item.public_note || item.report_note;
                                const dateStr = (item.reviewed_at ?? item.created_at).slice(0, 10);
                                return (
                                    <div className="space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0 space-y-1">
                                                <bdi dir="ltr" className="block break-all text-start font-mono text-xs font-semibold text-foreground">
                                                    {item.target}
                                                </bdi>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <Badge variant={categoryBadgeVariant(item.category)}>
                                                        {item.category ? warningLabels[item.category] : 'بلاغ رابط'}
                                                    </Badge>
                                                    <Badge variant="outline" className="gap-1">
                                                        {item.scope === 'host'
                                                            ? <Globe className="h-3 w-3" aria-hidden="true" />
                                                            : <Link2 className="h-3 w-3" aria-hidden="true" />}
                                                        {SCOPE_LABELS[item.scope]}
                                                    </Badge>
                                                </div>
                                            </div>
                                            <bdi dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                                                {dateStr}
                                            </bdi>
                                        </div>

                                        {noteText && (
                                            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
                                                {noteText}
                                            </p>
                                        )}
                                        {item.review_reference && (
                                            <p className="break-words text-xs text-muted-foreground/80">
                                                المرجع: {item.review_reference}
                                            </p>
                                        )}

                                        <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-border/60 pt-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={saving}
                                                onClick={() => openDialog(item)}
                                            >
                                                <Pencil className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                {item.status === 'published' ? 'تعديل' : 'مراجعة'}
                                            </Button>
                                            {item.status !== 'dismissed' && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    disabled={saving}
                                                    onClick={() => { void dismiss(item); }}
                                                >
                                                    <ShieldOff className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                    سحب
                                                </Button>
                                            )}
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                disabled={saving}
                                                onClick={() => { void remove(item); }}
                                                aria-label={`حذف ${item.target} نهائياً`}
                                                title="حذف نهائي"
                                                className="text-destructive hover:text-destructive"
                                            >
                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </div>
                                );
                            }}
                            renderDesktopRow={(item) => {
                                const noteText = item.public_note || item.report_note;
                                const dateStr = (item.reviewed_at ?? item.created_at).slice(0, 10);
                                return (
                                    <TableRow key={item.id}>
                                        <TableCell className="min-w-[11rem] max-w-[18rem]">
                                            <bdi dir="ltr" className="block [overflow-wrap:anywhere] text-start font-mono text-xs font-semibold text-foreground">
                                                {item.target}
                                            </bdi>
                                            <span className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                                                {item.scope === 'host'
                                                    ? <Globe className="h-3 w-3" aria-hidden="true" />
                                                    : <Link2 className="h-3 w-3" aria-hidden="true" />}
                                                {SCOPE_LABELS[item.scope]}
                                            </span>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <Badge variant={categoryBadgeVariant(item.category)}>
                                                {item.category ? warningLabels[item.category] : 'بلاغ رابط'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="max-w-[20rem]">
                                            {noteText ? (
                                                <p className="line-clamp-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">
                                                    {noteText}
                                                </p>
                                            ) : (
                                                <span className="text-xs text-muted-foreground">—</span>
                                            )}
                                            {item.review_reference && (
                                                <p className="mt-1 line-clamp-1 break-words text-[11px] text-muted-foreground">
                                                    المرجع: <bdi dir="auto">{item.review_reference}</bdi>
                                                </p>
                                            )}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <bdi dir="ltr" className="font-mono text-xs text-muted-foreground tabular-nums">
                                                {dateStr}
                                            </bdi>
                                        </TableCell>
                                        <TableCell className="text-end whitespace-nowrap">
                                            <div className="inline-flex items-center justify-end gap-1">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={saving}
                                                    onClick={() => openDialog(item)}
                                                >
                                                    <Pencil className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                                                    {item.status === 'published' ? 'تعديل' : 'مراجعة'}
                                                </Button>
                                                {item.status !== 'dismissed' && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={saving}
                                                        onClick={() => { void dismiss(item); }}
                                                    >
                                                        سحب
                                                    </Button>
                                                )}
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    disabled={saving}
                                                    onClick={() => { void remove(item); }}
                                                    aria-label={`حذف ${item.target} نهائياً`}
                                                    title="حذف نهائي"
                                                    className="text-destructive hover:text-destructive"
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                );
                            }}
                        />
                    )}

                    {(page > 1 || hasMore) && !loadError && (
                        <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
                            <span className="text-xs text-muted-foreground tabular-nums">
                                الصفحة {page.toLocaleString('ar-SY-u-nu-latn')}
                            </span>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={loading || page === 1}
                                    onClick={() => { setPage(page - 1); reload(); }}
                                >
                                    السابق
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={loading || !hasMore}
                                    onClick={() => { setPage(page + 1); reload(); }}
                                >
                                    التالي
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* Add / Review Warning Dialog */}
            <Dialog open={dialogOpen} onOpenChange={(open) => { if (!saving) setDialogOpen(open); }}>
                <DialogContent className="sm:max-w-lg" dir="rtl">
                    <DialogHeader className="text-start">
                        <DialogTitle>
                            {editing
                                ? editing.status === 'published' ? 'تعديل التحذير المنشور' : 'مراجعة البلاغ ونشر تحذير'
                                : 'إضافة تحذير جديد'}
                        </DialogTitle>
                        <DialogDescription>
                            {editing
                                ? 'يمكنك نشر التحذير على كامل النطاق لمعالجة جميع بلاغاته المعلّقة دفعة واحدة، أو على الرابط المحدد فقط. تُمسح ملاحظة المبلّغ الخام تلقائياً بعد الحفظ.'
                                : 'أدخل الرابط المحدد أو اسم النطاق وحده لتحذير يشمل جميع صفحات الموقع ويعالج أي بلاغات معلّقة عليه.'}
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={publish} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="aman-admin-target">الرابط أو اسم النطاق</Label>
                            <Input
                                id="aman-admin-target"
                                dir="ltr"
                                value={effectiveDialogTarget}
                                onChange={event => setTarget(event.target.value)}
                                readOnly={Boolean(editing) || saving}
                                required
                                maxLength={32768}
                                placeholder={scope === 'host' ? 'example-scam.org' : 'https://example-scam.org/login'}
                                className="font-mono text-sm"
                            />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="aman-admin-scope">نطاق التحذير</Label>
                                <Select
                                    value={scope}
                                    disabled={!canChangeScope || saving}
                                    onValueChange={value => setScope(value as LinkScope)}
                                >
                                    <SelectTrigger id="aman-admin-scope">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="host">جميع صفحات هذا النطاق</SelectItem>
                                        <SelectItem value="url">الرابط المحدد فقط</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="aman-admin-category">نوع التحذير</Label>
                                <Select
                                    value={category}
                                    disabled={saving}
                                    onValueChange={value => setCategory(value as WarningCategory)}
                                >
                                    <SelectTrigger id="aman-admin-category">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(warningLabels).map(([value, label]) => (
                                            <SelectItem key={value} value={value}>{label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {editing && scope === 'host' && editingHostCount > 1 && (
                            <div className="rounded-xl border border-info/30 bg-[color-mix(in_oklab,hsl(var(--info))_8%,hsl(var(--card)))] p-3 text-xs leading-relaxed text-foreground">
                                سيُنشر تحذير واحد على كامل النطاق <bdi dir="ltr" className="font-mono font-semibold">{editing.host}</bdi> وتُعالج تلقائياً جميع البلاغات المعلّقة عليه ({editingHostCount.toLocaleString('ar-SY-u-nu-latn')}) مع مسح ملاحظات المبلّغين.
                            </div>
                        )}

                        {editing?.report_note && (
                            <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed">
                                <p className="mb-1 font-semibold text-foreground">ملاحظة المبلّغ (تُمسح تلقائياً عند الحفظ):</p>
                                <p className="whitespace-pre-wrap break-words text-muted-foreground">{editing.report_note}</p>
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label htmlFor="aman-admin-note">سبب التحذير الظاهر للزوار</Label>
                            <Textarea
                                id="aman-admin-note"
                                maxLength={600}
                                value={publicNote}
                                required
                                disabled={saving}
                                rows={3}
                                placeholder="مثال: ينتحل هذا النطاق اسم تطبيق رسمي لاستدراج المستخدمين إلى إدخال بياناتهم."
                                onChange={event => setPublicNote(event.target.value)}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="aman-admin-reference">مرجع المراجعة (خاص بالإدارة — اختياري)</Label>
                            <Input
                                id="aman-admin-reference"
                                dir="auto"
                                maxLength={600}
                                value={reference}
                                disabled={saving}
                                placeholder="رابط التبليغ أو ملاحظة داخلية للتوثيق…"
                                onChange={event => setReference(event.target.value)}
                            />
                        </div>

                        {formError && (
                            <Alert variant="destructive">
                                <AlertDescription>{formError}</AlertDescription>
                            </Alert>
                        )}

                        <DialogFooter className="gap-2 sm:justify-start">
                            <Button type="submit" disabled={saving}>
                                {saving ? 'جارٍ الحفظ…' : editing?.status === 'published' ? 'حفظ التعديل' : 'نشر التحذير'}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={saving}
                                onClick={() => setDialogOpen(false)}
                            >
                                إلغاء
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AdminLayout>
    );
}
