import React, { useId, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Copy, Dices, Globe, Loader2, Lock, Pencil, Trash2 } from 'lucide-react';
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
import { Switch } from '@/Components/ui/switch';
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { PRESET_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  MealPlan,
  MealPlanEntry,
  MealPlanEntryType,
  MealPlanPreset,
  RecipeCity,
  RecipeTag,
} from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import AddEntryDialog from './_components/AddEntryDialog';
import MealPlanCalendar from './_components/MealPlanCalendar';
import RandomFillDialog from './_components/RandomFillDialog';

interface MealPlansShowProps {
  plan: MealPlan;
  entries: MealPlanEntry[];
  preset: MealPlanPreset | null;
  cities: RecipeCity[];
  tags: RecipeTag[];
  mealTypes: MealPlanEntryType[];
}

export default function MealPlansShow({
  plan,
  entries,
  preset,
  cities,
  tags,
  mealTypes,
}: MealPlansShowProps) {
  const [localPlan, setLocalPlan] = useState<MealPlan>(plan);
  const [localEntries, setLocalEntries] = useState<MealPlanEntry[]>(entries);

  const [addDate, setAddDate] = useState<string | null>(null);
  const [randomOpen, setRandomOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const [editName, setEditName] = useState(plan.name);
  const [editDescription, setEditDescription] = useState(plan.description ?? '');
  const [editStart, setEditStart] = useState(plan.start_date.slice(0, 10));
  const [editEnd, setEditEnd] = useState(plan.end_date.slice(0, 10));
  const [pruneOutOfRange, setPruneOutOfRange] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [togglingPublic, setTogglingPublic] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState(false);
  const [togglingEntryId, setTogglingEntryId] = useState<number | null>(null);
  const [deletingEntryId, setDeletingEntryId] = useState<number | null>(null);

  const formId = useId();

  const outOfRangeCount = localEntries.filter((entry) => {
    const d = entry.date.slice(0, 10);
    return (editStart && d < editStart) || (editEnd && d > editEnd);
  }).length;

  const openEditDialog = () => {
    setEditName(localPlan.name);
    setEditDescription(localPlan.description ?? '');
    setEditStart(localPlan.start_date.slice(0, 10));
    setEditEnd(localPlan.end_date.slice(0, 10));
    setPruneOutOfRange(false);
    setEditErrors({});
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) {
      setEditErrors({ name: 'اسم الخطة مطلوب.' });
      return;
    }

    setSavingEdit(true);
    setEditErrors({});
    try {
      const updated = await recipesApi.updateMealPlan(localPlan.id, {
        name: editName.trim(),
        description: editDescription.trim() || null,
        start_date: editStart,
        end_date: editEnd,
        prune_out_of_range: pruneOutOfRange,
      });
      setLocalPlan(updated);
      if (pruneOutOfRange) {
        setLocalEntries((prev) =>
          prev.filter((entry) => {
            const d = entry.date.slice(0, 10);
            return d >= editStart && d <= editEnd;
          }),
        );
      }
      setEditOpen(false);
      notify.success('تم تحديث بيانات الخطة.');
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setEditErrors(fieldErrors);
      }
      notify.error(apiErrorMessage(err, 'تعذّر تحديث الخطة.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRandomFilled = async (addedEntries: MealPlanEntry[]) => {
    try {
      const fresh = await recipesApi.getMealPlan(localPlan.id);
      setLocalPlan(fresh.plan);
      setLocalEntries(fresh.entries);
    } catch {
      // Fallback: merge newly added entries without erasing kept ones.
      setLocalEntries((prev) => {
        const byId = new Map<number, MealPlanEntry>(prev.map((entry) => [entry.id, entry]));
        for (const entry of addedEntries) {
          byId.set(entry.id, entry);
        }
        return Array.from(byId.values());
      });
    }
  };

  const handleTogglePublic = async () => {
    setTogglingPublic(true);
    try {
      const updated = await recipesApi.toggleMealPlanPublic(localPlan.id);
      setLocalPlan(updated);
      notify.success(updated.is_public ? 'أصبحت الخطة عامة وقابلة للمشاركة.' : 'أصبحت الخطة خاصة.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر تغيير خصوصية الخطة.'));
    } finally {
      setTogglingPublic(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!localPlan.share_token || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/recipes/meal-plans/shared/${localPlan.share_token}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      notify.success('تم نسخ رابط المشاركة.');
    } catch {
      notify.error('تعذّر نسخ الرابط.');
    }
  };

  const handleDeletePlan = async () => {
    const confirmed = await confirmDialog({
      title: 'حذف خطة الوجبات؟',
      description: `سيتم حذف خطة «${localPlan.name}» وجميع الوجبات المرتبطة بها نهائياً.`,
      destructive: true,
      confirmText: 'حذف الخطة',
    });
    if (!confirmed) return;

    setDeletingPlan(true);
    try {
      await recipesApi.deleteMealPlan(localPlan.id);
      notify.success('تم حذف خطة الوجبات.');
      router.visit('/dashboard?tab=saved');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف خطة الوجبات.'));
      setDeletingPlan(false);
    }
  };

  const handleToggleEntry = async (entry: MealPlanEntry) => {
    setTogglingEntryId(entry.id);
    try {
      const updated = await recipesApi.toggleMealPlanEntry(localPlan.id, entry.id);
      setLocalEntries((prev) => prev.map((item) => (item.id === entry.id ? updated : item)));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر تحديث حالة الوجبة.'));
    } finally {
      setTogglingEntryId(null);
    }
  };

  const handleDeleteEntry = async (entry: MealPlanEntry) => {
    setDeletingEntryId(entry.id);
    try {
      await recipesApi.deleteMealPlanEntry(localPlan.id, entry.id);
      setLocalEntries((prev) => prev.filter((item) => item.id !== entry.id));
      notify.success('تمت إزالة الوجبة.');
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر حذف الوجبة.'));
    } finally {
      setDeletingEntryId(null);
    }
  };

  return (
    <MainLayout>
      <Head title={`${localPlan.name} — خطط الوجبات`} />
      <div className="bg-background font-sans text-foreground antialiased" dir="rtl">
        <PageHeader
          width="default"
          divider
          title={localPlan.name}
          description={localPlan.description ?? undefined}
          breadcrumbs={[
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'خطط الوجبات', href: '/recipes/meal-plans' },
            { label: localPlan.name },
          ]}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="default" size="sm" onClick={() => setRandomOpen(true)} className="gap-1.5">
                <Dices className="h-4 w-4" aria-hidden="true" />
                تعبئة عشوائية
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={togglingPublic}
                onClick={handleTogglePublic}
                className="gap-1.5"
              >
                {togglingPublic ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : localPlan.is_public ? (
                  <Globe className="h-4 w-4 text-success" aria-hidden="true" />
                ) : (
                  <Lock className="h-4 w-4" aria-hidden="true" />
                )}
                {localPlan.is_public ? 'عامة' : 'خاصة'}
              </Button>
              {localPlan.is_public && localPlan.share_token && (
                <Button type="button" variant="outline" size="sm" onClick={handleCopyShareUrl} className="gap-1.5">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  نسخ رابط المشاركة
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={openEditDialog} className="gap-1.5">
                <Pencil className="h-4 w-4" aria-hidden="true" />
                تعديل
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deletingPlan}
                onClick={handleDeletePlan}
                className="gap-1.5 border-destructive/40 text-destructive hover:text-destructive"
              >
                {deletingPlan ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                )}
                حذف
              </Button>
            </div>
          }
        />

        <PageBody width="default" className="space-y-6 py-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={localPlan.is_public ? 'success' : 'outline'}>
              {localPlan.is_public ? 'خطة عامة' : 'خطة خاصة'}
            </Badge>
            {preset && (
              <Badge variant="secondary">
                {preset.name} ({PRESET_TYPE_LABELS[preset.type] ?? preset.type})
              </Badge>
            )}
          </div>

          <MealPlanCalendar
            plan={localPlan}
            entries={localEntries}
            onAddEntry={(date) => setAddDate(date)}
            onToggleDone={handleToggleEntry}
            onDeleteEntry={handleDeleteEntry}
            togglingEntryId={togglingEntryId}
            deletingEntryId={deletingEntryId}
          />
        </PageBody>
      </div>

      <AddEntryDialog
        planId={localPlan.id}
        date={addDate}
        mealTypes={mealTypes}
        open={addDate !== null}
        onOpenChange={(open) => {
          if (!open) setAddDate(null);
        }}
        onAdded={(entry) => setLocalEntries((prev) => [...prev, entry])}
      />

      <RandomFillDialog
        planId={localPlan.id}
        cities={cities}
        tags={tags}
        mealTypes={mealTypes}
        open={randomOpen}
        onOpenChange={setRandomOpen}
        onFilled={(addedEntries) => void handleRandomFilled(addedEntries)}
      />

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>تعديل بيانات الخطة</DialogTitle>
            <DialogDescription>حدّث اسم خطة الوجبات أو وصفها أو نطاقها الزمني.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-name`}>اسم الخطة *</Label>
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${formId}-start`}>تاريخ البداية *</Label>
                <Input
                  id={`${formId}-start`}
                  type="date"
                  dir="ltr"
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  required
                  {...fieldA11y(`${formId}-start-error`, editErrors.start_date)}
                />
                <FieldError id={`${formId}-start-error`} message={editErrors.start_date} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`${formId}-end`}>تاريخ النهاية *</Label>
                <Input
                  id={`${formId}-end`}
                  type="date"
                  dir="ltr"
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  required
                  {...fieldA11y(`${formId}-end-error`, editErrors.end_date)}
                />
                <FieldError id={`${formId}-end-error`} message={editErrors.end_date} />
              </div>
            </div>

            {outOfRangeCount > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
                <div className="space-y-0.5">
                  <Label htmlFor={`${formId}-prune`} className="text-sm font-medium text-foreground">
                    {outOfRangeCount === 1
                      ? 'حذف وجبة واحدة خارج النطاق الجديد'
                      : outOfRangeCount === 2
                        ? 'حذف وجبتين خارج النطاق الجديد'
                        : outOfRangeCount <= 10
                          ? `حذف ${toWesternDigits(outOfRangeCount)} وجبات خارج النطاق الجديد`
                          : `حذف ${toWesternDigits(outOfRangeCount)} وجبة خارج النطاق الجديد`}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    توجد وجبات مسجّلة في أيام خارج النطاق الجديد. فعّل هذا الخيار لحذفها عند الحفظ.
                  </p>
                </div>
                <Switch
                  id={`${formId}-prune`}
                  checked={pruneOutOfRange}
                  onCheckedChange={setPruneOutOfRange}
                />
              </div>
            )}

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
    </MainLayout>
  );
}
