import React, { useId, useState } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { EyeOff, Flag, Globe, Loader2, Pencil, Trash2, User, X } from 'lucide-react';
import { PageHeader } from '@/Components/layout/PageHeader';
import { PageBody } from '@/Components/layout/PageShell';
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
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { formatRecipeCount, LIST_STATUS_META } from '@/Domain/recipes/formatters';
import type { RecipeList, RecipeSummary } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import RecipeGrid from '../_components/RecipeGrid';
import ReportRecipeDialog from '../_components/ReportRecipeDialog';

interface ListsShowProps {
  list: RecipeList;
  recipes: RecipeSummary[];
  isOwner: boolean;
}

export default function ListsShow({ list, recipes, isOwner }: ListsShowProps) {
  const { auth } = usePage<{ auth?: { user?: { id: number } | null } }>().props;
  const isSignedIn = Boolean(auth?.user);

  const [localList, setLocalList] = useState<RecipeList>(list);
  const [localRecipes, setLocalRecipes] = useState<RecipeSummary[]>(recipes);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(list.name);
  const [editDescription, setEditDescription] = useState(list.description ?? '');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [busyAction, setBusyAction] = useState<'publish' | 'unpublish' | 'delete' | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const formId = useId();
  const statusMeta = LIST_STATUS_META[localList.status];

  const openEditDialog = () => {
    setEditName(localList.name);
    setEditDescription(localList.description ?? '');
    setEditErrors({});
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditErrors({ name: 'اسم القائمة مطلوب.' });
      return;
    }

    setSavingEdit(true);
    setEditErrors({});
    try {
      const updated = await recipesApi.updateList(localList.id, {
        name: trimmedName,
        description: editDescription.trim() || null,
      });
      setLocalList(updated);
      setEditOpen(false);
      notify.success('تم تحديث بيانات القائمة.');
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setEditErrors(fieldErrors);
      }
      notify.error(apiErrorMessage(err, 'تعذّر تحديث القائمة.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRequestPublish = async () => {
    setBusyAction('publish');
    try {
      const updated = await recipesApi.requestPublishList(localList.id);
      setLocalList(updated);
      notify.success('تم إرسال طلب نشر القائمة للمراجعة.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر إرسال طلب النشر.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnpublish = async () => {
    setBusyAction('unpublish');
    try {
      const updated = await recipesApi.unpublishList(localList.id);
      setLocalList(updated);
      notify.success('تم إلغاء نشر القائمة وإعادتها إلى خاصة.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر إلغاء نشر القائمة.'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteList = async () => {
    const confirmed = await confirmDialog({
      title: 'حذف قائمة الوصفات؟',
      description: `سيتم حذف قائمة «${localList.name}» نهائياً ولن تتأثر الوصفات الأصلية.`,
      destructive: true,
      confirmText: 'حذف القائمة',
    });
    if (!confirmed) return;

    setBusyAction('delete');
    try {
      await recipesApi.deleteList(localList.id);
      notify.success('تم حذف القائمة.');
      router.visit('/dashboard?tab=saved');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف القائمة.'));
      setBusyAction(null);
    }
  };

  const handleRemoveRecipe = async (recipeId: number) => {
    setRemovingId(recipeId);
    try {
      const res = await recipesApi.toggleRecipeInList(localList.id, recipeId);
      if (!res.attached) {
        setLocalRecipes((prev) => prev.filter((item) => item.id !== recipeId));
      }
      setLocalList(res.list);
      notify.success('تمت إزالة الوصفة من القائمة.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر إزالة الوصفة من القائمة.'));
    } finally {
      setRemovingId(null);
    }
  };

  const canRequestPublish =
    isOwner && !localList.is_default && (localList.status === 'draft' || localList.status === 'rejected');
  const canUnpublish =
    isOwner && !localList.is_default && (localList.status === 'approved' || localList.status === 'review');

  return (
    <MainLayout>
      <Head title={`${localList.name} — قوائم الوصفات`} />
      <div className="min-h-screen bg-background font-sans text-foreground antialiased" dir="rtl">
        <PageHeader
          width="default"
          divider
          title={localList.name}
          description={localList.description ?? undefined}
          breadcrumbs={[
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'قوائم الوصفات', href: '/recipes/lists' },
            { label: localList.name },
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {isOwner && (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={openEditDialog} className="gap-1.5">
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    تعديل القائمة
                  </Button>
                  {canRequestPublish && (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={handleRequestPublish}
                      className="gap-1.5"
                    >
                      {busyAction === 'publish' ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Globe className="h-4 w-4" aria-hidden="true" />
                      )}
                      طلب النشر للعامة
                    </Button>
                  )}
                  {canUnpublish && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={handleUnpublish}
                      className="gap-1.5"
                    >
                      {busyAction === 'unpublish' ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      )}
                      إلغاء النشر
                    </Button>
                  )}
                  {!localList.is_default && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={handleDeleteList}
                      className="gap-1.5 border-destructive/40 text-destructive hover:text-destructive"
                    >
                      {busyAction === 'delete' ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      حذف
                    </Button>
                  )}
                </>
              )}

              {!isOwner && isSignedIn && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReportOpen(true)}
                  className="gap-1.5"
                >
                  <Flag className="h-4 w-4 text-warning" aria-hidden="true" />
                  إبلاغ
                </Button>
              )}
            </div>
          }
        />

        <PageBody width="default" className="space-y-6 py-6">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <User className="h-4 w-4 text-primary" aria-hidden="true" />
              {localList.author_name}
            </span>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            <Badge variant="secondary">{formatRecipeCount(localRecipes.length)}</Badge>
          </div>

          <h2 className="sr-only">وصفات القائمة</h2>

          <RecipeGrid
            recipes={localRecipes}
            emptyTitle="القائمة فارغة حالياً"
            emptyDescription={
              isOwner
                ? 'يمكنك إضافة وصفات إلى هذه القائمة من صفحة أي وصفة عبر زر الحفظ.'
                : 'لم تُضف أي وصفات إلى هذه القائمة بعد.'
            }
            renderAction={
              isOwner
                ? (recipe) => (
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label={`إزالة ${recipe.name} من القائمة`}
                      title="إزالة من القائمة"
                      disabled={removingId === recipe.id}
                      onClick={(e) => {
                        e.preventDefault();
                        handleRemoveRecipe(recipe.id);
                      }}
                      className="h-8 w-8 rounded-full bg-background/90 text-foreground shadow-sm hover:bg-destructive hover:text-destructive-foreground"
                    >
                      {removingId === recipe.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <X className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  )
                : undefined
            }
          />
        </PageBody>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>تعديل قائمة الوصفات</DialogTitle>
            <DialogDescription>حدّث اسم القائمة أو وصفها التعريفي.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-name`}>اسم القائمة *</Label>
              <Input
                id={`${formId}-name`}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={120}
                required
                {...fieldA11y(`${formId}-name-error`, editErrors.name)}
              />
              <FieldError id={`${formId}-name-error`} message={editErrors.name} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-description`}>الوصف (اختياري)</Label>
              <Textarea
                id={`${formId}-description`}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows={3}
                maxLength={500}
                {...fieldA11y(`${formId}-description-error`, editErrors.description)}
              />
              <FieldError id={`${formId}-description-error`} message={editErrors.description} />
            </div>
            <DialogFooter className="gap-2 sm:justify-start">
              <Button type="submit" disabled={savingEdit} className="gap-2">
                {savingEdit && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                حفظ التعديلات
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)} disabled={savingEdit}>
                إلغاء
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {!isOwner && isSignedIn && (
        <ReportRecipeDialog
          targetType="recipe_list"
          targetId={localList.id}
          targetName={localList.name}
          open={reportOpen}
          onOpenChange={setReportOpen}
        />
      )}
    </MainLayout>
  );
}
