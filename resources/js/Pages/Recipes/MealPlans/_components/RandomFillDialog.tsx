import React, { useId, useState } from 'react';
import { Dices, Loader2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/Components/ui/dialog';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Label } from '@/Components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import { recipesApi } from '@/Domain/recipes/api';
import { MEAL_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  MealPlanEntry,
  MealPlanEntryType,
  RecipeCity,
  RecipeTag,
} from '@/Domain/recipes/types';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';

export interface RandomFillDialogProps {
  planId: number;
  cities: RecipeCity[];
  tags: RecipeTag[];
  mealTypes?: readonly MealPlanEntryType[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFilled: (entries: MealPlanEntry[]) => void;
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

export default function RandomFillDialog({
  planId,
  cities,
  tags,
  mealTypes = DEFAULT_MEAL_TYPES,
  open,
  onOpenChange,
  onFilled,
}: RandomFillDialogProps) {
  const formId = useId();
  const [mealType, setMealType] = useState<MealPlanEntryType>('main');
  const [citySlug, setCitySlug] = useState<string>('all');
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await recipesApi.randomFillMealPlan(planId, {
        meal_type: mealType,
        city_slug: citySlug === 'all' ? null : citySlug,
        tag_ids: selectedTagIds.length > 0 ? selectedTagIds : undefined,
        overwrite_existing: overwriteExisting,
      });
      notify.success(`تمت تعبئة ${toWesternDigits(res.added)} وجبة في الخطة.`);
      onFilled(res.entries);
      onOpenChange(false);
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر التعبئة العشوائية للخطة.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Dices className="h-5 w-5 text-primary" aria-hidden="true" />
            تعبئة عشوائية للخطة
          </DialogTitle>
          <DialogDescription>
            املأ أيام خطتك تلقائياً بوصفات معتمدة من وصفاتنا حسب التفضيلات المختارة.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-city`}>المدينة (اختياري)</Label>
              <Select value={citySlug} onValueChange={setCitySlug}>
                <SelectTrigger id={`${formId}-city`}>
                  <SelectValue placeholder="كل المدن" />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  <SelectItem value="all">كل المدن</SelectItem>
                  {cities.map((city) => (
                    <SelectItem key={city.id} value={city.slug}>
                      {city.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {tags.length > 0 && (
            <div className="space-y-2">
              <span className="block text-sm font-medium text-foreground">وسوم مفضلة (اختياري)</span>
              <div role="group" aria-label="وسوم التعبئة العشوائية" className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                {tags.map((tag) => (
                  <FilterChip
                    key={tag.id}
                    active={selectedTagIds.includes(tag.id)}
                    onClick={() => toggleTag(tag.id)}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    {tag.name}
                  </FilterChip>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
            <div className="space-y-0.5">
              <Label htmlFor={`${formId}-overwrite`} className="text-sm font-medium">
                استبدال الوجبات الحالية
              </Label>
              <p className="text-xs text-muted-foreground">
                عند التفعيل، سيتم استبدال وجبات هذا النوع الموجودة مسبقاً.
              </p>
            </div>
            <Switch
              id={`${formId}-overwrite`}
              checked={overwriteExisting}
              onCheckedChange={setOverwriteExisting}
            />
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={submitting} className="gap-2">
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Dices className="h-4 w-4" aria-hidden="true" />
              )}
              تعبئة الخطة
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
