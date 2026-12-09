import React, { useEffect, useId, useState } from 'react';
import { Check, Loader2, Search, UtensilsCrossed } from 'lucide-react';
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
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { MEAL_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type { MealPlanEntry, MealPlanEntryType, RecipeSummary } from '@/Domain/recipes/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';

export interface AddEntryDialogProps {
  planId: number;
  date: string | null;
  mealTypes?: readonly MealPlanEntryType[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (entry: MealPlanEntry) => void;
}

const DEFAULT_MEAL_TYPES: readonly MealPlanEntryType[] = [
  'breakfast',
  'lunch',
  'dinner',
  'suhoor',
  'iftar',
  'main',
  'dessert',
  'snack',
];

export default function AddEntryDialog({
  planId,
  date,
  mealTypes = DEFAULT_MEAL_TYPES,
  open,
  onOpenChange,
  onAdded,
}: AddEntryDialogProps) {
  const formId = useId();
  const [mealType, setMealType] = useState<MealPlanEntryType>(mealTypes[0] ?? 'main');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<RecipeSummary[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeSummary | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSelectedRecipe(null);
    setCustomTitle('');
    setNotes('');
    setQuery('');
  }, [open, date]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const page = await recipesApi.list({ q: query.trim() || undefined, per_page: 8 });
        if (active) setResults(page.data);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) return;

    const trimmedCustom = customTitle.trim();
    if (!selectedRecipe && !trimmedCustom) {
      setErrors({ custom_title: 'اختر وصفة من القائمة أو اكتب عنوان وجبة مخصصاً.' });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const entry = await recipesApi.addMealPlanEntry(planId, {
        date,
        meal_type: mealType,
        recipe_id: selectedRecipe ? selectedRecipe.id : null,
        custom_title: selectedRecipe ? null : trimmedCustom,
        notes: notes.trim() || null,
      });
      notify.success('تمت إضافة الوجبة إلى الخطة.');
      onAdded(entry);
      onOpenChange(false);
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      }
      notify.error(apiErrorMessage(err, 'تعذّر إضافة الوجبة.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>إضافة وجبة إلى الخطة</DialogTitle>
          <DialogDescription>
            {date
              ? `اختر وصفة جاهزة أو أدخل وجبة مخصصة ليوم ${toWesternDigits(date)}.`
              : 'اختر وصفة جاهزة أو أدخل وجبة مخصصة.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-meal-type`}>نوع الوجبة</Label>
            <Select value={mealType} onValueChange={(v) => setMealType(v as MealPlanEntryType)}>
              <SelectTrigger id={`${formId}-meal-type`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent dir="rtl">
                {mealTypes.map((type) => (
                  <SelectItem key={type} value={type}>
                    {MEAL_TYPE_LABELS[type] ?? type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${formId}-search`}>اختيار وصفة من وصفاتنا</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                id={`${formId}-search`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث باسم الوصفة..."
                className="ps-9"
              />
            </div>

            <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-border p-1.5">
              {searching ? (
                <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
                  <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  جارٍ البحث...
                </div>
              ) : results.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  لا توجد وصفات مطابقة.
                </p>
              ) : (
                results.map((recipe) => {
                  const isSelected = selectedRecipe?.id === recipe.id;
                  return (
                    <button
                      key={recipe.id}
                      type="button"
                      onClick={() => {
                        setSelectedRecipe(isSelected ? null : recipe);
                        if (!isSelected) setErrors({});
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-start text-sm transition-colors',
                        isSelected
                          ? 'bg-primary/10 text-primary font-semibold'
                          : 'hover:bg-muted text-foreground',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <UtensilsCrossed className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate">{recipe.name}</span>
                      </span>
                      {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {!selectedRecipe && (
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-custom-title`}>أو اكتب وجبة مخصصة</Label>
              <Input
                id={`${formId}-custom-title`}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                maxLength={150}
                placeholder="مثال: فطور خفيف، سلطة موسمية..."
                {...fieldA11y(`${formId}-custom-title-error`, errors.custom_title)}
              />
              <FieldError id={`${formId}-custom-title-error`} message={errors.custom_title} />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-notes`}>ملاحظات (اختياري)</Label>
            <Textarea
              id={`${formId}-notes`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="ملاحظات التحضير أو المكونات..."
            />
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={submitting} className="gap-2">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              إضافة الوجبة
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              إلغاء
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
