import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  ExternalLink,
  Loader2,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Undo2,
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
import {
  formatIngredientLine,
  formatTimeNeeded,
  getDifficultyMeta,
  RECIPE_STATUS_META,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type {
  AdminRecipeDetail,
  AdminRecipeSummary,
  PaginatedList,
  RecipeCity,
  RecipeStatus,
  RecipeTag,
} from '@/Domain/recipes/types';
import { apiErrorMessage } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { useCan } from '@/Lib/useCan';
import { RejectRecipeDialog } from './RejectRecipeDialog';

type StatusFilter = 'all' | 'needs_reapproval' | RecipeStatus;

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'كل الحالات' },
  { value: 'pending', label: 'قيد المراجعة' },
  { value: 'needs_reapproval', label: 'تحتاج إعادة موافقة' },
  { value: 'approved', label: 'منشورة' },
  { value: 'rejected', label: 'مرفوضة' },
  { value: 'draft', label: 'مسودة' },
  { value: 'unpublished', label: 'غير منشورة' },
];

export interface RecipesModerationTabProps {
  cities: readonly RecipeCity[];
  tags: readonly RecipeTag[];
  onDataChanged: () => void;
}

export function RecipesModerationTab({
  cities,
  tags,
  onDataChanged,
}: RecipesModerationTabProps) {
  const can = useCan();
  const canApprove = can('recipes.approve');
  const canDelete = can('recipes.delete');
  const canAi = can('recipes.ai');
  const canEdit = can('recipes.edit');

  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [cityId, setCityId] = useState<string>('all');
  const [tagId, setTagId] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [recipes, setRecipes] = useState<PaginatedList<AdminRecipeSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Reject modal state: single recipe or bulk
  const [rejectTarget, setRejectTarget] = useState<
    { mode: 'single'; recipe: AdminRecipeSummary } | { mode: 'bulk'; ids: number[] } | null
  >(null);
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const [rejectServerError, setRejectServerError] = useState<string | null>(null);

  // Preview detail modal state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRecipe, setPreviewRecipe] = useState<AdminRecipeDetail | null>(null);

  const fetchRecipes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await recipesApi.adminListRecipes({
        q: query.trim() || undefined,
        status,
        city_id: cityId !== 'all' ? Number(cityId) : undefined,
        tag_id: tagId !== 'all' ? Number(tagId) : undefined,
        page,
      });
      if (res.data.length === 0 && res.current_page > res.last_page && res.last_page > 0) {
        setPage(res.last_page);
        return;
      }
      setRecipes(res);
      setSelectedIds([]);
    } catch (e) {
      setError(apiErrorMessage(e, 'تعذّر تحميل قائمة الوصفات.'));
    } finally {
      setLoading(false);
    }
  }, [query, status, cityId, tagId, page]);

  useEffect(() => {
    fetchRecipes();
  }, [fetchRecipes]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setQuery(searchInput.trim());
  };

  const resetFilters = () => {
    setSearchInput('');
    setQuery('');
    setStatus('all');
    setCityId('all');
    setTagId('all');
    setPage(1);
  };

  const items = recipes?.data ?? [];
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

  const openPreview = async (id: number) => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewRecipe(null);
    try {
      const detail = await recipesApi.adminGetRecipe(id);
      setPreviewRecipe(detail);
    } catch (e) {
      setPreviewError(apiErrorMessage(e, 'تعذّر تحميل تفاصيل الوصفة.'));
    } finally {
      setPreviewLoading(false);
    }
  };

  const runRowAction = async (
    key: string,
    fn: () => Promise<unknown>,
    successMsg: string,
  ): Promise<boolean> => {
    setBusyKey(key);
    try {
      await fn();
      notify.success(successMsg);
      await fetchRecipes();
      onDataChanged();
      return true;
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر تنفيذ الإجراء.'));
      await fetchRecipes();
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const handleApprove = (recipe: Pick<AdminRecipeSummary, 'id' | 'updated_at'>) =>
    runRowAction(
      `approve-${recipe.id}`,
      () => recipesApi.adminApproveRecipe(recipe.id, recipe.updated_at),
      'تمت الموافقة على الوصفة ونشرها.',
    );

  const handleUnpublish = (recipe: AdminRecipeSummary) =>
    runRowAction(`unpublish-${recipe.id}`, () => recipesApi.adminUnpublishRecipe(recipe.id), 'تم إلغاء نشر الوصفة.');

  const handleDelete = async (recipe: AdminRecipeSummary) => {
    const ok = await confirmDialog({
      title: `حذف «${recipe.name}» نهائياً؟`,
      description: 'سيتم حذف الوصفة ومكوناتها وسجل تعديلاتها نهائياً ولا يمكن التراجع عن ذلك.',
      destructive: true,
      confirmText: 'حذف نهائي',
    });
    if (!ok) return;
    await runRowAction(`delete-${recipe.id}`, () => recipesApi.adminDeleteRecipe(recipe.id), 'تم حذف الوصفة نهائياً.');
    if (previewRecipe?.id === recipe.id) {
      setPreviewOpen(false);
    }
  };

  const handleBulkAction = async (action: 'approve' | 'unpublish' | 'delete') => {
    if (selectedIds.length === 0) return;

    if (action === 'delete') {
      const ok = await confirmDialog({
        title: `حذف ${toWesternDigits(selectedIds.length)} وصفات نهائياً؟`,
        description: 'سيتم حذف جميع الوصفات المحددة نهائياً ولا يمكن التراجع عن هذا الإجراء.',
        destructive: true,
        confirmText: 'حذف المحدد',
      });
      if (!ok) return;
    }

    setBusyKey(`bulk-${action}`);
    try {
      const expectedVersions =
        action === 'approve'
          ? items
              .filter((r) => selectedIds.includes(r.id) && r.updated_at)
              .map((r) => ({ id: r.id, updated_at: r.updated_at as string }))
          : undefined;
      const res = await recipesApi.adminBulkRecipes({
        ids: selectedIds,
        action,
        ...(expectedVersions && expectedVersions.length > 0
          ? { expected_versions: expectedVersions }
          : {}),
      });
      const labelMap = {
        approve: `تمت الموافقة على ${toWesternDigits(res.affected)} وصفة.`,
        unpublish: `تم إلغاء نشر ${toWesternDigits(res.affected)} وصفة.`,
        delete: `تم حذف ${toWesternDigits(res.affected)} وصفة.`,
      };
      notify.success(labelMap[action]);
      await fetchRecipes();
      onDataChanged();
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر تنفيذ الإجراء الجماعي.'));
      await fetchRecipes();
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkAiTag = async () => {
    if (selectedIds.length === 0) return;
    if (selectedIds.length > 20) {
      notify.warning('الحد الأقصى للوسم التلقائي هو 20 وصفة في الطلب الواحد.');
      return;
    }

    setBusyKey('bulk-ai-tag');
    try {
      const res = await recipesApi.adminAiBulkTag(selectedIds);
      if (res.errors.length > 0) {
        notify.warning(
          `تم تحديث وسوم ${toWesternDigits(res.updated)} من أصل ${toWesternDigits(res.total)} وصفة (${res.errors[0]}).`,
        );
      } else {
        notify.success(
          `تم تحديث وسوم ${toWesternDigits(res.updated)} من أصل ${toWesternDigits(res.total)} وصفة بالذكاء الاصطناعي.`,
        );
      }
      await fetchRecipes();
    } catch (e) {
      notify.error(apiErrorMessage(e, 'تعذّر تشغيل الوسم التلقائي بالذكاء الاصطناعي.'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectConfirm = async (reason: string) => {
    if (!rejectTarget) return;
    setRejectSubmitting(true);
    setRejectServerError(null);
    try {
      if (rejectTarget.mode === 'single') {
        await recipesApi.adminRejectRecipe(rejectTarget.recipe.id, reason);
        notify.success('تم رفض الوصفة.');
      } else {
        const res = await recipesApi.adminBulkRecipes({
          ids: rejectTarget.ids,
          action: 'reject',
          reason,
        });
        notify.success(`تم رفض ${toWesternDigits(res.affected)} وصفة.`);
      }
      setRejectTarget(null);
      await fetchRecipes();
      onDataChanged();
    } catch (e) {
      const msg = apiErrorMessage(e, 'تعذّر رفض الوصفة.');
      setRejectServerError(msg);
      notify.error(msg);
    } finally {
      setRejectSubmitting(false);
    }
  };

  const hasFilters = query !== '' || status !== 'all' || cityId !== 'all' || tagId !== 'all';

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:p-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث بالاسم أو الوصف أو المعرّف..."
              aria-label="بحث في الوصفات"
              className="ps-9"
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">
            بحث
          </Button>
          {hasFilters && (
            <Button type="button" size="sm" variant="ghost" onClick={resetFilters}>
              إعادة ضبط
            </Button>
          )}
        </form>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v as StatusFilter);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="تصفية حسب الحالة">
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
            value={cityId}
            onValueChange={(v) => {
              setCityId(v);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="تصفية حسب المدينة">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المدن</SelectItem>
              {cities.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={tagId}
            onValueChange={(v) => {
              setTagId(v);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="تصفية حسب الوسم">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الوسوم</SelectItem>
              {tags.map((t) => (
                <SelectItem key={t.id} value={String(t.id)}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {recipes && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              إجمالي النتائج: <strong className="text-foreground tabular-nums">{toWesternDigits(recipes.total)}</strong>
            </span>
            {items.length > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-2 md:hidden">
                <input
                  type="checkbox"
                  checked={allOnPageSelected}
                  onChange={toggleSelectAll}
                  className="size-4 rounded border-input accent-primary"
                />
                <span>تحديد كل الصفحة</span>
              </label>
            )}
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div
          role="region"
          aria-label="إجراءات جماعية على الوصفات المحددة"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-2.5"
        >
          <span className="text-sm font-medium text-foreground">
            تم تحديد <span className="tabular-nums">{toWesternDigits(selectedIds.length)}</span> وصفة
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
                  موافقة
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={() => {
                    setRejectServerError(null);
                    setRejectTarget({ mode: 'bulk', ids: selectedIds });
                  }}
                >
                  <X className="me-1 h-4 w-4 text-destructive" aria-hidden="true" />
                  رفض
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={() => handleBulkAction('unpublish')}
                >
                  <Undo2 className="me-1 h-4 w-4" aria-hidden="true" />
                  إلغاء النشر
                </Button>
              </>
            )}
            {canAi && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busyKey !== null || selectedIds.length > 20}
                title={selectedIds.length > 20 ? 'الحد الأقصى 20 وصفة للوسم التلقائي' : undefined}
                onClick={handleBulkAiTag}
              >
                <Sparkles className="me-1 h-4 w-4" aria-hidden="true" />
                وسم تلقائي بالذكاء الاصطناعي ({toWesternDigits(selectedIds.length)}/20)
              </Button>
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
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSelectedIds([])}
            >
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
          جارٍ تحميل الوصفات...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-sm text-muted-foreground">
          لا توجد وصفات مطابقة لمعايير التصفية الحالية.
        </div>
      ) : (
        <ResponsiveTable
          items={items}
          getKey={(r) => r.id}
          mobileLabel="قائمة الوصفات للمراجعة"
          desktopHeader={
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  aria-label="تحديد جميع الوصفات في هذه الصفحة"
                  checked={allOnPageSelected}
                  onChange={toggleSelectAll}
                  className="size-4 rounded border-input accent-primary"
                />
              </TableHead>
              <TableHead>الوصفة</TableHead>
              <TableHead>الحالة</TableHead>
              <TableHead>المدينة والصعوبة</TableHead>
              <TableHead>المتابعة</TableHead>
              <TableHead className="text-end">الإجراءات</TableHead>
            </TableRow>
          }
          renderDesktopRow={(recipe) => {
            const statusMeta = RECIPE_STATUS_META[recipe.status] ?? RECIPE_STATUS_META.draft;
            const difficultyMeta = getDifficultyMeta(recipe.difficulty);
            const selected = selectedIds.includes(recipe.id);

            return (
              <TableRow key={recipe.id} data-state={selected ? 'selected' : undefined}>
                <TableCell>
                  <input
                    type="checkbox"
                    aria-label={`تحديد ${recipe.name}`}
                    checked={selected}
                    onChange={() => toggleSelectOne(recipe.id)}
                    className="size-4 rounded border-input accent-primary"
                  />
                </TableCell>
                <TableCell className="max-w-xs">
                  <div className="flex items-start gap-3">
                    {recipe.image_thumb_url && (
                      <img
                        src={recipe.image_thumb_url}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-md border border-border object-cover"
                      />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => openPreview(recipe.id)}
                        className="block truncate text-start font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {recipe.name}
                      </button>
                      <p className="truncate text-xs text-muted-foreground">
                        بواسطة {recipe.author_name}
                        {recipe.created_at ? ` · ${formatGregorianSyrianShort(recipe.created_at)}` : ''}
                      </p>
                      {recipe.rejection_reason && recipe.status === 'rejected' && (
                        <p className="line-clamp-1 text-xs text-destructive">
                          سبب الرفض: {recipe.rejection_reason}
                        </p>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    {recipe.needs_reapproval && (
                      <Badge variant="warning">إعادة مراجعة</Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="space-y-1 text-xs">
                    <div className="text-foreground">{recipe.city?.name ?? 'غير محدد'}</div>
                    <Badge variant={difficultyMeta.variant}>{difficultyMeta.label}</Badge>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="space-y-0.5 text-xs text-muted-foreground tabular-nums">
                    <div>التعديلات: {toWesternDigits(recipe.revisions_count)}</div>
                    <div className={recipe.reports_count > 0 ? 'font-semibold text-destructive' : undefined}>
                      البلاغات: {toWesternDigits(recipe.reports_count)}
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`معاينة ${recipe.name}`}
                      onClick={() => openPreview(recipe.id)}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {canApprove && (recipe.status !== 'approved' || recipe.needs_reapproval) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `approve-${recipe.id}`}
                        onClick={() => handleApprove(recipe)}
                      >
                        <Check className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        موافقة
                      </Button>
                    )}
                    {canApprove && recipe.status !== 'rejected' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setRejectServerError(null);
                          setRejectTarget({ mode: 'single', recipe });
                        }}
                      >
                        <X className="me-1 h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                        رفض
                      </Button>
                    )}
                    {canApprove && recipe.status === 'approved' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busyKey === `unpublish-${recipe.id}`}
                        onClick={() => handleUnpublish(recipe)}
                      >
                        <Undo2 className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        إلغاء النشر
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`حذف ${recipe.name}`}
                        disabled={busyKey === `delete-${recipe.id}`}
                        onClick={() => handleDelete(recipe)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          }}
          renderMobileItem={(recipe) => {
            const statusMeta = RECIPE_STATUS_META[recipe.status] ?? RECIPE_STATUS_META.draft;
            const selected = selectedIds.includes(recipe.id);

            return (
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`تحديد ${recipe.name}`}
                      checked={selected}
                      onChange={() => toggleSelectOne(recipe.id)}
                      className="mt-1 size-4 shrink-0 rounded border-input accent-primary"
                    />
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => openPreview(recipe.id)}
                        className="block truncate text-start font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {recipe.name}
                      </button>
                      <p className="text-xs text-muted-foreground">
                        {recipe.author_name} · {recipe.city?.name ?? 'غير محدد'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    {recipe.needs_reapproval && (
                      <Badge variant="warning">إعادة مراجعة</Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button type="button" size="sm" variant="outline" onClick={() => openPreview(recipe.id)}>
                    <Eye className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                    معاينة
                  </Button>
                  {canApprove && (recipe.status !== 'approved' || recipe.needs_reapproval) && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyKey === `approve-${recipe.id}`}
                      onClick={() => handleApprove(recipe)}
                    >
                      موافقة
                    </Button>
                  )}
                  {canApprove && recipe.status !== 'rejected' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setRejectServerError(null);
                        setRejectTarget({ mode: 'single', recipe });
                      }}
                    >
                      رفض
                    </Button>
                  )}
                  {canApprove && recipe.status === 'approved' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyKey === `unpublish-${recipe.id}`}
                      onClick={() => handleUnpublish(recipe)}
                    >
                      إلغاء النشر
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`حذف ${recipe.name}`}
                      disabled={busyKey === `delete-${recipe.id}`}
                      onClick={() => handleDelete(recipe)}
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

      {/* Pagination */}
      {recipes && recipes.last_page > 1 && (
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
            {toWesternDigits(recipes.current_page)} / {toWesternDigits(recipes.last_page)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= recipes.last_page || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            التالي
          </Button>
        </div>
      )}

      {/* Reject Dialog */}
      <RejectRecipeDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null);
            setRejectServerError(null);
          }
        }}
        count={rejectTarget?.mode === 'bulk' ? rejectTarget.ids.length : 1}
        recipeName={rejectTarget?.mode === 'single' ? rejectTarget.recipe.name : undefined}
        submitting={rejectSubmitting}
        serverError={rejectServerError}
        onConfirm={handleRejectConfirm}
      />

      {/* Preview Detail Dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent dir="rtl" className="max-w-2xl">
          <DialogHeader className="text-start">
            <DialogTitle>{previewRecipe?.name ?? 'معاينة الوصفة'}</DialogTitle>
            <DialogDescription>
              مراجعة تفاصيل الوصفة والمكونات وخطوات التحضير قبل اتخاذ قرار النشر.
            </DialogDescription>
          </DialogHeader>

          {previewLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              جارٍ تحميل تفاصيل الوصفة...
            </div>
          ) : previewError ? (
            <Alert variant="destructive">
              <AlertDescription>{previewError}</AlertDescription>
            </Alert>
          ) : previewRecipe ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={(RECIPE_STATUS_META[previewRecipe.status] ?? RECIPE_STATUS_META.draft).variant}>
                  {(RECIPE_STATUS_META[previewRecipe.status] ?? RECIPE_STATUS_META.draft).label}
                </Badge>
                {previewRecipe.needs_reapproval && (
                  <Badge variant="warning">تحتاج إعادة موافقة</Badge>
                )}
                {previewRecipe.city && (
                  <Badge variant="outline">{previewRecipe.city.name}</Badge>
                )}
                <Badge variant={getDifficultyMeta(previewRecipe.difficulty).variant}>
                  {getDifficultyMeta(previewRecipe.difficulty).label}
                </Badge>
                {previewRecipe.servings && (
                  <Badge variant="secondary">الحصص: {toWesternDigits(previewRecipe.servings)}</Badge>
                )}
                {formatTimeNeeded(previewRecipe.time_needed) && (
                  <Badge variant="secondary">الوقت: {formatTimeNeeded(previewRecipe.time_needed)}</Badge>
                )}
              </div>

              {previewRecipe.image_url && (
                <img
                  src={previewRecipe.image_url}
                  alt={previewRecipe.name}
                  className="max-h-56 w-full rounded-lg border border-border object-cover"
                />
              )}

              {previewRecipe.description && (
                <p className="rounded-md bg-muted/50 p-3 text-sm text-foreground">
                  {previewRecipe.description}
                </p>
              )}

              {previewRecipe.rejection_reason && (
                <Alert variant="destructive">
                  <AlertDescription>
                    سبب الرفض المسجل: {previewRecipe.rejection_reason}
                  </AlertDescription>
                </Alert>
              )}

              {previewRecipe.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {previewRecipe.tags.map((tag) => (
                    <Badge key={tag.id} variant="outline">
                      #{tag.name}
                    </Badge>
                  ))}
                </div>
              )}

              {previewRecipe.ingredient_groups.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">المكونات</h3>
                  <div className="space-y-2 rounded-lg border border-border p-3">
                    {previewRecipe.ingredient_groups.map((group, idx) => (
                      <div key={idx} className="space-y-1">
                        {group.name && (
                          <p className="text-xs font-semibold text-primary">{group.name}</p>
                        )}
                        <ul className="list-disc space-y-0.5 ps-5 text-sm text-foreground">
                          {group.items.map((item, itemIdx) => (
                            <li key={`${item.id}-${itemIdx}`}>{formatIngredientLine(item)}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {previewRecipe.step_groups.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">خطوات التحضير</h3>
                  <div className="space-y-2 rounded-lg border border-border p-3">
                    {previewRecipe.step_groups.map((group, idx) => (
                      <div key={idx} className="space-y-1">
                        {group.name && (
                          <p className="text-xs font-semibold text-primary">{group.name}</p>
                        )}
                        <ol className="list-decimal space-y-1 ps-5 text-sm text-foreground">
                          {group.items.map((step, stepIdx) => (
                            <li key={stepIdx}>{toWesternDigits(step)}</li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <Button asChild size="sm" variant="outline">
                  <a href={`/recipes/${previewRecipe.slug}`} target="_blank" rel="noreferrer">
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    عرض صفحة الوصفة
                  </a>
                </Button>
                {canEdit && (
                  <Button asChild size="sm" variant="outline">
                    <a href={`/recipes/${previewRecipe.slug}/edit`} target="_blank" rel="noreferrer">
                      <Pencil className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      تعديل الوصفة
                    </a>
                  </Button>
                )}
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2">
            {previewRecipe && canApprove && (previewRecipe.status !== 'approved' || previewRecipe.needs_reapproval) && (
              <Button
                type="button"
                disabled={busyKey === `approve-${previewRecipe.id}`}
                onClick={async () => {
                  const ok = await handleApprove(previewRecipe);
                  if (ok) {
                    setPreviewOpen(false);
                  }
                }}
              >
                <Check className="me-1.5 h-4 w-4" aria-hidden="true" />
                موافقة ونشر
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setPreviewOpen(false)}>
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
