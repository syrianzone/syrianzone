import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Loader2,
  MessageSquare,
  Trash2,
  X,
} from 'lucide-react';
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
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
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
import { recipesApi } from '@/Domain/recipes/api';
import {
  REPORT_STATUS_META,
  REPORT_TYPE_LABELS,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type {
  PaginatedList,
  RecipeReport,
  RecipeReportStatus,
  RecipeReportType,
} from '@/Domain/recipes/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';

type StatusFilter = 'all' | RecipeReportStatus;
type TypeFilter = 'all' | RecipeReportType;

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'كل الحالات' },
  { value: 'pending', label: 'قيد المراجعة' },
  { value: 'fixed', label: 'تمت المعالجة' },
  { value: 'rejected', label: 'مرفوض' },
];

const TYPE_OPTIONS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'كل الأنواع' },
  { value: 'content_issue', label: REPORT_TYPE_LABELS.content_issue },
  { value: 'feedback', label: REPORT_TYPE_LABELS.feedback },
];

export interface ReportsTabProps {
  initialPendingCount?: number;
  onDataChanged: () => void;
}

export function ReportsTab({
  initialPendingCount = 0,
  onDataChanged,
}: ReportsTabProps) {
  const can = useCan();
  const canApprove = can('recipes.approve');
  const canDelete = can('recipes.delete');

  const [status, setStatus] = useState<StatusFilter>(
    initialPendingCount > 0 ? 'pending' : 'all',
  );
  const [type, setType] = useState<TypeFilter>('all');
  const [page, setPage] = useState(1);

  const [reports, setReports] = useState<PaginatedList<RecipeReport> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Triage dialog state
  const [triageReport, setTriageReport] = useState<RecipeReport | null>(null);
  const [triageStatus, setTriageStatus] = useState<RecipeReportStatus>('fixed');
  const [triageNote, setTriageNote] = useState('');
  const [triageReply, setTriageReply] = useState('');
  const [triageSaving, setTriageSaving] = useState(false);
  const [triageErrors, setTriageErrors] = useState<Record<string, string>>({});

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await recipesApi.adminListReports({ status, type, page });
      if (res.data.length === 0 && res.current_page > res.last_page && res.last_page > 0) {
        setPage(res.last_page);
        return;
      }
      setReports(res);
      setSelectedIds([]);
    } catch (e) {
      setError(apiErrorMessage(e, 'تعذّر تحميل البلاغات.'));
    } finally {
      setLoading(false);
    }
  }, [status, type, page]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const items = reports?.data ?? [];
  const allOnPageSelected = items.length > 0 && items.every((r) => selectedIds.includes(r.id));

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((r) => r.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const openTriage = (report: RecipeReport) => {
    setTriageReport(report);
    setTriageStatus(report.status === 'pending' ? 'fixed' : report.status);
    setTriageNote(report.admin_note ?? '');
    setTriageReply(report.admin_reply ?? '');
    setTriageErrors({});
  };

  const handleTriageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!triageReport) return;

    setTriageSaving(true);
    setTriageErrors({});
    try {
      await recipesApi.adminUpdateReport(triageReport.id, {
        status: triageStatus,
        admin_note: triageNote.trim() || null,
        admin_reply: triageReply.trim() || null,
      });
      notify.success('تم تحديث البلاغ بنجاح.');
      setTriageReport(null);
      await fetchReports();
      onDataChanged();
    } catch (err) {
      const fields = apiFieldErrors(err, { arabicOnly: true });
      if (Object.keys(fields).length > 0) {
        setTriageErrors(fields);
      }
      notify.error(apiErrorMessage(err, 'تعذّر تحديث البلاغ.'));
    } finally {
      setTriageSaving(false);
    }
  };

  const handleDelete = async (report: RecipeReport) => {
    const ok = await confirmDialog({
      title: 'حذف البلاغ نهائياً؟',
      description: 'سيُحذف هذا البلاغ من السجل ولا يمكن التراجع عن ذلك.',
      destructive: true,
      confirmText: 'حذف',
    });
    if (!ok) return;

    setBusyKey(`delete-${report.id}`);
    try {
      await recipesApi.adminDeleteReport(report.id);
      notify.success('تم حذف البلاغ بنجاح.');
      await fetchReports();
      onDataChanged();
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف البلاغ.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkAction = async (action: 'mark_fixed' | 'mark_rejected' | 'delete') => {
    if (selectedIds.length === 0) return;

    if (action === 'delete') {
      const ok = await confirmDialog({
        title: `حذف ${toWesternDigits(selectedIds.length)} بلاغات نهائياً؟`,
        description: 'سيتم حذف جميع البلاغات المحددة ولا يمكن التراجع عن ذلك.',
        destructive: true,
        confirmText: 'حذف المحدد',
      });
      if (!ok) return;
    }

    setBusyKey(`bulk-${action}`);
    try {
      const res = await recipesApi.adminBulkReports({ ids: selectedIds, action });
      const msgMap = {
        mark_fixed: `تم وضع علامة «تمت المعالجة» على ${toWesternDigits(res.affected)} بلاغ.`,
        mark_rejected: `تم رفض ${toWesternDigits(res.affected)} بلاغ.`,
        delete: `تم حذف ${toWesternDigits(res.affected)} بلاغ.`,
      };
      notify.success(msgMap[action]);
      await fetchReports();
      onDataChanged();
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر تنفيذ الإجراء الجماعي على البلاغات.'));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as StatusFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="تصفية حسب حالة البلاغ">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={type}
            onValueChange={(v) => {
              setType(v as TypeFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-48" aria-label="تصفية حسب نوع البلاغ">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {reports && (
            <span>
              النتائج: <strong className="text-foreground tabular-nums">{toWesternDigits(reports.total)}</strong>
            </span>
          )}
          {items.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-2 md:hidden">
              <input
                type="checkbox"
                checked={allOnPageSelected}
                onChange={toggleSelectAll}
                className="size-4 rounded border-input accent-primary"
              />
              <span>تحديد الكل</span>
            </label>
          )}
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div
          role="region"
          aria-label="إجراءات جماعية على البلاغات المحددة"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-2.5"
        >
          <span className="text-sm font-medium text-foreground">
            تم تحديد <span className="tabular-nums">{toWesternDigits(selectedIds.length)}</span> بلاغ
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {canApprove && (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={busyKey !== null}
                  onClick={() => handleBulkAction('mark_fixed')}
                >
                  <Check className="me-1 h-4 w-4" aria-hidden="true" />
                  تمت المعالجة
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={() => handleBulkAction('mark_rejected')}
                >
                  <X className="me-1 h-4 w-4 text-destructive" aria-hidden="true" />
                  رفض البلاغات
                </Button>
              </>
            )}
            {canDelete && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busyKey !== null}
                onClick={() => handleBulkAction('delete')}
              >
                <Trash2 className="me-1 h-4 w-4" aria-hidden="true" />
                حذف
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
              إلغاء التحديد
            </Button>
          </div>
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          جارٍ تحميل البلاغات...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-sm text-muted-foreground">
          لا توجد بلاغات مطابقة للتصفية الحالية.
        </div>
      ) : (
        <ResponsiveTable
          items={items}
          getKey={(r) => r.id}
          mobileLabel="قائمة البلاغات"
          desktopHeader={
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  aria-label="تحديد جميع البلاغات في هذه الصفحة"
                  checked={allOnPageSelected}
                  onChange={toggleSelectAll}
                  className="size-4 rounded border-input accent-primary"
                />
              </TableHead>
              <TableHead>العنصر المُبلّغ عنه</TableHead>
              <TableHead>النوع والحالة</TableHead>
              <TableHead>نص البلاغ</TableHead>
              <TableHead className="text-end">الإجراءات</TableHead>
            </TableRow>
          }
          renderDesktopRow={(report) => {
            const statusMeta = REPORT_STATUS_META[report.status] ?? REPORT_STATUS_META.pending;
            const selected = selectedIds.includes(report.id);

            return (
              <TableRow key={report.id} data-state={selected ? 'selected' : undefined}>
                <TableCell>
                  <input
                    type="checkbox"
                    aria-label={`تحديد البلاغ رقم ${toWesternDigits(report.id)}`}
                    checked={selected}
                    onChange={() => toggleSelectOne(report.id)}
                    className="size-4 rounded border-input accent-primary"
                  />
                </TableCell>
                <TableCell className="max-w-xs">
                  <div className="space-y-1">
                    {report.target_url ? (
                      <a
                        href={report.target_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        <span className="truncate">{report.target_name ?? `#${toWesternDigits(report.reportable_id)}`}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="font-semibold text-foreground">
                        {report.target_name ?? `#${toWesternDigits(report.reportable_id)}`}
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {report.reportable_type === 'recipe' ? 'وصفة' : 'قائمة'} · المُبلّغ: {report.reporter_name}
                      {report.created_at ? ` · ${formatGregorianSyrianShort(report.created_at)}` : ''}
                    </p>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    <Badge variant="outline">{REPORT_TYPE_LABELS[report.type] ?? report.type}</Badge>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </div>
                </TableCell>
                <TableCell className="max-w-md">
                  <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                    {report.message}
                  </p>
                  {report.admin_reply && (
                    <p className="mt-1 rounded bg-muted/60 px-2 py-1 text-xs text-muted-foreground">
                      الرد العام: {report.admin_reply}
                    </p>
                  )}
                  {report.admin_note && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      ملاحظة داخلية: {report.admin_note}
                    </p>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    {canApprove && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openTriage(report)}
                      >
                        <MessageSquare className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        معالجة
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`حذف البلاغ رقم ${toWesternDigits(report.id)}`}
                        disabled={busyKey === `delete-${report.id}`}
                        onClick={() => handleDelete(report)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          }}
          renderMobileItem={(report) => {
            const statusMeta = REPORT_STATUS_META[report.status] ?? REPORT_STATUS_META.pending;
            const selected = selectedIds.includes(report.id);

            return (
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`تحديد البلاغ رقم ${toWesternDigits(report.id)}`}
                      checked={selected}
                      onChange={() => toggleSelectOne(report.id)}
                      className="mt-1 size-4 shrink-0 rounded border-input accent-primary"
                    />
                    <div className="min-w-0 space-y-0.5">
                      {report.target_url ? (
                        <a
                          href={report.target_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary hover:underline"
                        >
                          <span className="truncate">{report.target_name ?? `#${toWesternDigits(report.reportable_id)}`}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="font-semibold text-foreground">
                          {report.target_name ?? `#${toWesternDigits(report.reportable_id)}`}
                        </span>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {report.reporter_name}
                        {report.created_at ? ` · ${formatGregorianSyrianShort(report.created_at)}` : ''}
                      </p>
                    </div>
                  </div>
                  <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                </div>

                <p className="whitespace-pre-wrap break-words text-sm text-foreground">{report.message}</p>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{REPORT_TYPE_LABELS[report.type] ?? report.type}</Badge>
                  {canApprove && (
                    <Button type="button" size="sm" variant="outline" onClick={() => openTriage(report)}>
                      <MessageSquare className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                      معالجة
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`حذف البلاغ رقم ${toWesternDigits(report.id)}`}
                      disabled={busyKey === `delete-${report.id}`}
                      onClick={() => handleDelete(report)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            );
          }}
        />
      )}

      {reports && reports.last_page > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            السابق
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums" dir="ltr">
            {toWesternDigits(reports.current_page)} / {toWesternDigits(reports.last_page)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= reports.last_page || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            التالي
          </Button>
        </div>
      )}

      {/* Triage Dialog */}
      <Dialog
        open={triageReport !== null}
        onOpenChange={(open) => {
          if (!open) setTriageReport(null);
        }}
      >
        <DialogContent dir="rtl">
          <form onSubmit={handleTriageSubmit} className="space-y-4">
            <DialogHeader className="text-start">
              <DialogTitle>معالجة البلاغ</DialogTitle>
              <DialogDescription>
                حدّث حالة البلاغ وأضف ملاحظة داخلية أو رداً عاماً يظهر لصاحب البلاغ.
              </DialogDescription>
            </DialogHeader>

            {triageReport && (
              <div className="space-y-3">
                <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
                  <p className="font-medium text-foreground">
                    {triageReport.target_name ?? `#${toWesternDigits(triageReport.reportable_id)}`}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                    {triageReport.message}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="report-triage-status">الحالة الجديدة</Label>
                  <Select
                    value={triageStatus}
                    onValueChange={(v) => setTriageStatus(v as RecipeReportStatus)}
                  >
                    <SelectTrigger id="report-triage-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">قيد المراجعة</SelectItem>
                      <SelectItem value="fixed">تمت المعالجة</SelectItem>
                      <SelectItem value="rejected">مرفوض</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="report-triage-reply">رد عام للمبلّغ (اختياري)</Label>
                  <Textarea
                    id="report-triage-reply"
                    rows={3}
                    maxLength={2000}
                    value={triageReply}
                    onChange={(e) => setTriageReply(e.target.value)}
                    placeholder="رسالة موجزة توضح الإجراء المتخذ..."
                    {...fieldA11y('report-triage-reply-error', triageErrors.admin_reply)}
                  />
                  <FieldError id="report-triage-reply-error" message={triageErrors.admin_reply} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="report-triage-note">ملاحظة إدارية داخلية (اختياري)</Label>
                  <Textarea
                    id="report-triage-note"
                    rows={2}
                    maxLength={2000}
                    value={triageNote}
                    onChange={(e) => setTriageNote(e.target.value)}
                    placeholder="تبقى ظاهرة لطاقم الإدارة فقط..."
                    {...fieldA11y('report-triage-note-error', triageErrors.admin_note)}
                  />
                  <FieldError id="report-triage-note-error" message={triageErrors.admin_note} />
                </div>
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={triageSaving}
                onClick={() => setTriageReport(null)}
              >
                إلغاء
              </Button>
              <Button type="submit" disabled={triageSaving}>
                {triageSaving ? 'جارٍ الحفظ...' : 'حفظ التحديث'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
