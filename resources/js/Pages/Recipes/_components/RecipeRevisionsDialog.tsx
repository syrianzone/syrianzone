import { useEffect, useState } from 'react';
import { History, Loader2, Trash2 } from 'lucide-react';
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
import { recipesApi } from '@/Domain/recipes/api';
import { formatTimeNeeded, toWesternDigits } from '@/Domain/recipes/formatters';
import type { RecipeRevision } from '@/Domain/recipes/types';
import { apiErrorMessage } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';

export interface RecipeRevisionsDialogProps {
  recipeId: number | null;
  recipeName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canClear?: boolean;
  onCleared?: () => void;
}

function formatRevisionDate(iso: string | null): string {
  if (!iso) return 'تاريخ غير معروف';
  try {
    const formatted = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
    return toWesternDigits(formatted);
  } catch {
    return toWesternDigits(iso);
  }
}

export default function RecipeRevisionsDialog({
  recipeId,
  recipeName,
  open,
  onOpenChange,
  canClear = false,
  onCleared,
}: RecipeRevisionsDialogProps) {
  const [revisions, setRevisions] = useState<RecipeRevision[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!open || recipeId === null) return;
    let cancelled = false;
    setLoading(true);
    recipesApi
      .revisions(recipeId)
      .then((items) => {
        if (!cancelled) setRevisions(items);
      })
      .catch((err) => {
        if (!cancelled) notify.error(apiErrorMessage(err, 'تعذّر تحميل سجل التعديلات'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, recipeId]);

  const handleClear = async () => {
    if (recipeId === null) return;
    const confirmed = await confirmDialog({
      title: 'مسح سجل التعديلات؟',
      description: 'سيتم حذف جميع النسخ السابقة المحفوظة لهذه الوصفة نهائياً.',
      confirmText: 'مسح السجل',
      cancelText: 'إلغاء',
      destructive: true,
    });
    if (!confirmed) return;

    setClearing(true);
    try {
      await recipesApi.clearRevisions(recipeId);
      setRevisions([]);
      notify.success('تم مسح سجل التعديلات بنجاح.');
      onCleared?.();
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر مسح سجل التعديلات'));
    } finally {
      setClearing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-primary" aria-hidden="true" />
            سجل تعديلات الوصفة
          </DialogTitle>
          <DialogDescription>
            {recipeName
              ? `النسخ السابقة المحفوظة لوصفة «${recipeName}».`
              : 'استعراض النسخ السابقة المحفوظة قبل كل تعديل.'}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>جارٍ تحميل السجل…</span>
          </div>
        ) : revisions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
            لا توجد تعديلات مسجّلة لهذه الوصفة حتى الآن.
          </div>
        ) : (
          <div className="max-h-[55dvh] space-y-3 overflow-y-auto pe-1">
            {revisions.map((rev, index) => {
              const timeSummary = formatTimeNeeded(rev.content.time_needed);
              const stepsCount = rev.content.step_groups.reduce(
                (acc, group) => acc + group.items.length,
                0,
              );

              return (
                <div
                  key={rev.id}
                  className="space-y-2 rounded-xl border border-border bg-card p-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        النسخة #{toWesternDigits(revisions.length - index)}
                      </Badge>
                      <span className="font-semibold text-foreground">{rev.editor_name}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatRevisionDate(rev.created_at)}
                    </span>
                  </div>

                  {rev.change_summary && (
                    <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-foreground">
                      {rev.change_summary}
                    </p>
                  )}

                  <div className="space-y-1 text-xs text-muted-foreground">
                    {rev.content.name && (
                      <p>
                        <span className="font-medium text-foreground">الاسم:</span>{' '}
                        {rev.content.name}
                      </p>
                    )}
                    {rev.content.description && (
                      <p className="line-clamp-2">{rev.content.description}</p>
                    )}
                    <div className="flex flex-wrap gap-3 pt-1">
                      {rev.content.difficulty && <span>الصعوبة: {rev.content.difficulty}</span>}
                      {rev.content.servings && (
                        <span>الحصص: {toWesternDigits(rev.content.servings)}</span>
                      )}
                      {timeSummary && <span>الوقت: {timeSummary}</span>}
                      <span>الخطوات: {toWesternDigits(stepsCount)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {canClear && revisions.length > 0 ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleClear}
              disabled={clearing}
              className="gap-1.5"
            >
              {clearing ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
              مسح السجل
            </Button>
          ) : (
            <span />
          )}

          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            إغلاق
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
