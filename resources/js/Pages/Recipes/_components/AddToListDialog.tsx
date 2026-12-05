import React, { useEffect, useId, useState } from 'react';
import { BookmarkPlus, Check, Loader2, Plus } from 'lucide-react';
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
import { recipesApi } from '@/Domain/recipes/api';
import { formatRecipeCount } from '@/Domain/recipes/formatters';
import type { RecipeListWithIds } from '@/Domain/recipes/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';

export interface AddToListDialogProps {
  recipeId: number;
  recipeName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function AddToListDialog({
  recipeId,
  recipeName,
  open,
  onOpenChange,
}: AddToListDialogProps) {
  const formId = useId();
  const [lists, setLists] = useState<RecipeListWithIds[]>([]);
  const [loading, setLoading] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [newListName, setNewListName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | undefined>();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    recipesApi
      .myLists()
      .then((items) => {
        if (!cancelled) setLists(items);
      })
      .catch((err) => {
        if (!cancelled) notify.error(apiErrorMessage(err, 'تعذّر تحميل قوائمك'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleToggle = async (list: RecipeListWithIds) => {
    setTogglingId(list.id);
    try {
      const result = await recipesApi.toggleRecipeInList(list.id, recipeId);
      setLists((prev) =>
        prev.map((item) => {
          if (item.id !== list.id) return item;
          const nextIds = result.attached
            ? Array.from(new Set([...item.recipe_ids, recipeId]))
            : item.recipe_ids.filter((id) => id !== recipeId);
          return {
            ...result.list,
            recipe_ids: nextIds,
          };
        }),
      );
      notify.success(
        result.attached ? 'تمت إضافة الوصفة إلى القائمة.' : 'تمت إزالة الوصفة من القائمة.',
      );
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر تحديث القائمة'));
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setCreateError('يرجى إدخال اسم القائمة.');
      return;
    }

    setCreateError(undefined);
    setCreating(true);
    try {
      const created = await recipesApi.createList({ name: trimmed });
      const toggled = await recipesApi.toggleRecipeInList(created.id, recipeId);
      setLists((prev) => [
        {
          ...toggled.list,
          recipe_ids: toggled.attached ? [recipeId] : [],
        },
        ...prev,
      ]);
      setNewListName('');
      notify.success('تم إنشاء القائمة وإضافة الوصفة إليها.');
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (fieldErrors.name) setCreateError(fieldErrors.name);
      notify.error(apiErrorMessage(err, 'تعذّر إنشاء القائمة'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookmarkPlus className="h-5 w-5 text-primary" aria-hidden="true" />
            حفظ في قائمة
          </DialogTitle>
          <DialogDescription>
            {recipeName
              ? `اختر القوائم لحفظ وصفة «${recipeName}» أو أنشئ قائمة جديدة.`
              : 'اختر القوائم التي تود حفظ الوصفة فيها أو أنشئ قائمة جديدة.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>جارٍ تحميل قوائمك…</span>
            </div>
          ) : lists.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-6 text-center text-xs text-muted-foreground">
              ليس لديك قوائم بعد. أنشئ قائمتك الأولى بالأسفل.
            </p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pe-1">
              {lists.map((list) => {
                const isMember = list.recipe_ids.includes(recipeId);
                const isBusy = togglingId === list.id;

                return (
                  <button
                    key={list.id}
                    type="button"
                    disabled={isBusy}
                    aria-pressed={isMember}
                    onClick={() => void handleToggle(list)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors',
                      isMember
                        ? 'border-primary/40 bg-primary/5 text-foreground'
                        : 'border-border bg-card text-foreground hover:bg-accent/50',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{list.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRecipeCount(list.recipes_count)}
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border',
                        isMember
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-input bg-background',
                      )}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isMember ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <form onSubmit={handleCreateList} className="space-y-2 border-t border-border pt-3" noValidate>
            <Label htmlFor={`${formId}-new-list`}>إنشاء قائمة جديدة</Label>
            <div className="flex items-center gap-2">
              <Input
                id={`${formId}-new-list`}
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="مثال: حلويات العيد"
                maxLength={150}
                {...fieldA11y(`${formId}-new-list-error`, createError)}
              />
              <Button type="submit" size="sm" disabled={creating} className="shrink-0 gap-1.5">
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                إنشاء
              </Button>
            </div>
            <FieldError id={`${formId}-new-list-error`} message={createError} />
          </form>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            تم
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
