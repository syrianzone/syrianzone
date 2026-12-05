import { useCallback, useEffect, useState } from 'react';
import { Check, ExternalLink, Loader2, Search, Trash2, X } from 'lucide-react';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Alert, AlertDescription } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Input } from '@/Components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { recipesApi } from '@/Domain/recipes/api';
import { LIST_STATUS_META, toWesternDigits } from '@/Domain/recipes/formatters';
import type { PaginatedList, RecipeList, RecipeListStatus } from '@/Domain/recipes/types';
import { apiErrorMessage } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';

type ListStatusFilter = 'all' | RecipeListStatus;

const LIST_STATUS_OPTIONS: Array<{ value: ListStatusFilter; label: string }> = [
  { value: 'all', label: 'كل الحالات' },
  { value: 'review', label: 'بانتظار الموافقة' },
  { value: 'approved', label: 'منشورة' },
  { value: 'rejected', label: 'مرفوضة' },
  { value: 'draft', label: 'خاصة' },
];

export interface ListsTabProps {
  initialPendingCount?: number;
  onDataChanged: () => void;
}

export function ListsTab({
  initialPendingCount = 0,
  onDataChanged,
}: ListsTabProps) {
  const can = useCan();
  const canApprove = can('recipes.approve');
  const canDelete = can('recipes.delete');

  const [status, setStatus] = useState<ListStatusFilter>(
    initialPendingCount > 0 ? 'review' : 'all',
  );
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const [lists, setLists] = useState<PaginatedList<RecipeList> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const fetchLists = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await recipesApi.adminListLists({
        status,
        q: query.trim() || undefined,
        page,
      });
      if (res.data.length === 0 && res.current_page > res.last_page && res.last_page > 0) {
        setPage(res.last_page);
        return;
      }
      setLists(res);
      setSelectedIds([]);
    } catch (e) {
      setError(apiErrorMessage(e, 'تعذّر تحميل القوائم.'));
    } finally {
      setLoading(false);
    }
  }, [status, query, page]);

  useEffect(() => {
    fetchLists();
  }, [fetchLists]);

  const items = lists?.data ?? [];
  const allOnPageSelected = items.length > 0 && items.every((l) => selectedIds.includes(l.id));

  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((l) => l.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  };

  const handleRowAction = async (
    key: string,
    fn: () => Promise<unknown>,
    successMsg: string,
  ) => {
    setBusyKey(key);
    try {
      await fn();
      notify.success(successMsg);
      await fetchLists();
      onDataChanged();
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر تنفيذ الإجراء.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkAction = async (action: 'approve' | 'reject' | 'delete') => {
    if (selectedIds.length === 0) return;

    if (action === 'delete') {
      const ok = await confirmDialog({
        title: `حذف ${toWesternDigits(selectedIds.length)} قوائم نهائياً؟`,
        description: 'سيتم حذف جميع القوائم المحددة ولا يمكن التراجع عن ذلك.',
        destructive: true,
        confirmText: 'حذف المحدد',
      });
      if (!ok) return;
    }

    setBusyKey(`bulk-${action}`);
    try {
      const res = await recipesApi.adminBulkLists({ ids: selectedIds, action });
      const msgMap = {
        approve: `تمت الموافقة على ${toWesternDigits(res.affected)} قائمة.`,
        reject: `تم رفض ${toWesternDigits(res.affected)} قائمة.`,
        delete: `تم حذف ${toWesternDigits(res.affected)} قائمة.`,
      };
      notify.success(msgMap[action]);
      await fetchLists();
      onDataChanged();
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر تنفيذ الإجراء الجماعي على القوائم.'));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="flex min-w-[220px] flex-1 items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="ابحث باسم القائمة..."
                aria-label="بحث في قوائم الوصفات"
                className="ps-9"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              بحث
            </Button>
          </form>

          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as ListStatusFilter);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="تصفية حسب حالة القائمة">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LIST_STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          {lists && (
            <span>
              النتائج: <strong className="text-foreground tabular-nums">{toWesternDigits(lists.total)}</strong>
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
          aria-label="إجراءات جماعية على القوائم المحددة"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-2.5"
        >
          <span className="text-sm font-medium text-foreground">
            تم تحديد <span className="tabular-nums">{toWesternDigits(selectedIds.length)}</span> قائمة
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {canApprove && (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={busyKey !== null}
                  onClick={() => handleBulkAction('approve')}
                >
                  <Check className="me-1 h-4 w-4" aria-hidden="true" />
                  موافقة ونشر
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={() => handleBulkAction('reject')}
                >
                  <X className="me-1 h-4 w-4 text-destructive" aria-hidden="true" />
                  رفض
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
          جارٍ تحميل القوائم...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-sm text-muted-foreground">
          لا توجد قوائم مطابقة للتصفية الحالية.
        </div>
      ) : (
        <ResponsiveTable
          items={items}
          getKey={(l) => l.id}
          mobileLabel="قائمة مجموعات الوصفات"
          desktopHeader={
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  aria-label="تحديد جميع القوائم في هذه الصفحة"
                  checked={allOnPageSelected}
                  onChange={toggleSelectAll}
                  className="size-4 rounded border-input accent-primary"
                />
              </TableHead>
              <TableHead>القائمة</TableHead>
              <TableHead>الحالة</TableHead>
              <TableHead>الوصفات</TableHead>
              <TableHead className="text-end">الإجراءات</TableHead>
            </TableRow>
          }
          renderDesktopRow={(list) => {
            const statusMeta = LIST_STATUS_META[list.status] ?? LIST_STATUS_META.draft;
            const selected = selectedIds.includes(list.id);

            return (
              <TableRow key={list.id} data-state={selected ? 'selected' : undefined}>
                <TableCell>
                  <input
                    type="checkbox"
                    aria-label={`تحديد قائمة ${list.name}`}
                    checked={selected}
                    onChange={() => toggleSelectOne(list.id)}
                    className="size-4 rounded border-input accent-primary"
                  />
                </TableCell>
                <TableCell className="max-w-md">
                  <div className="space-y-0.5">
                    <a
                      href={`/recipes/lists/${list.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary hover:underline"
                    >
                      <span>{list.name}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                    {list.description && (
                      <p className="line-clamp-1 text-xs text-muted-foreground">{list.description}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      بواسطة {list.author_name}
                      {list.created_at ? ` · ${formatGregorianSyrianShort(list.created_at)}` : ''}
                    </p>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                </TableCell>
                <TableCell className="tabular-nums text-sm">
                  {toWesternDigits(list.recipes_count)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1.5">
                    {canApprove && list.status !== 'approved' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `approve-${list.id}`}
                        onClick={() =>
                          handleRowAction(
                            `approve-${list.id}`,
                            () => recipesApi.adminApproveList(list.id),
                            'تمت الموافقة على القائمة ونشرها.',
                          )
                        }
                      >
                        <Check className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        موافقة
                      </Button>
                    )}
                    {canApprove && list.status !== 'rejected' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busyKey === `reject-${list.id}`}
                        onClick={() =>
                          handleRowAction(
                            `reject-${list.id}`,
                            () => recipesApi.adminRejectList(list.id),
                            'تم رفض القائمة.',
                          )
                        }
                      >
                        <X className="me-1 h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                        رفض
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          }}
          renderMobileItem={(list) => {
            const statusMeta = LIST_STATUS_META[list.status] ?? LIST_STATUS_META.draft;
            const selected = selectedIds.includes(list.id);

            return (
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`تحديد قائمة ${list.name}`}
                      checked={selected}
                      onChange={() => toggleSelectOne(list.id)}
                      className="mt-1 size-4 shrink-0 rounded border-input accent-primary"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <a
                        href={`/recipes/lists/${list.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        <span className="truncate">{list.name}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      <p className="text-xs text-muted-foreground">
                        {list.author_name} · {toWesternDigits(list.recipes_count)} وصفة
                      </p>
                    </div>
                  </div>
                  <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                </div>

                {canApprove && (
                  <div className="flex flex-wrap items-center gap-2">
                    {list.status !== 'approved' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyKey === `approve-${list.id}`}
                        onClick={() =>
                          handleRowAction(
                            `approve-${list.id}`,
                            () => recipesApi.adminApproveList(list.id),
                            'تمت الموافقة على القائمة ونشرها.',
                          )
                        }
                      >
                        موافقة
                      </Button>
                    )}
                    {list.status !== 'rejected' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `reject-${list.id}`}
                        onClick={() =>
                          handleRowAction(
                            `reject-${list.id}`,
                            () => recipesApi.adminRejectList(list.id),
                            'تم رفض القائمة.',
                          )
                        }
                      >
                        رفض
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          }}
        />
      )}

      {lists && lists.last_page > 1 && (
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
            {toWesternDigits(lists.current_page)} / {toWesternDigits(lists.last_page)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= lists.last_page || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            التالي
          </Button>
        </div>
      )}
    </div>
  );
}
