import React, { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/Components/ui/card';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/Components/ui/select';
import { Switch } from '@/Components/ui/switch';
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { RECIPE_DIFFICULTIES, toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  RecipeAnonymousAuthor,
  RecipeCitySummary,
  RecipeDetail,
  RecipeDifficulty,
  RecipeFormPayload,
  RecipeIngredientGroupInput,
  RecipeStepGroup,
  RecipeTagRef,
  RecipeTimeEntry,
} from '@/Domain/recipes/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { useCan } from '@/Lib/useCan';
import { cn } from '@/Lib/utils';
import IngredientGroupEditor from './IngredientGroupEditor';
import StepGroupEditor from './StepGroupEditor';

export interface RecipeFormProps {
  mode: 'create' | 'edit';
  initialRecipe?: RecipeDetail;
  cities: readonly RecipeCitySummary[];
  tags: readonly RecipeTagRef[];
  anonymousAuthors?: readonly RecipeAnonymousAuthor[];
  difficulties?: readonly RecipeDifficulty[];
  defaultCityId?: number | null;
  onSuccess?: (recipe: RecipeDetail) => void;
  onCancel?: () => void;
  className?: string;
}

const NONE_OPTION = '__none__';

function initialIngredientGroups(recipe?: RecipeDetail): RecipeIngredientGroupInput[] {
  if (!recipe || recipe.ingredient_groups.length === 0) {
    return [{ name: null, items: [{ name: '', amount: '', unit: '', descriptor: '' }] }];
  }

  return recipe.ingredient_groups.map((group) => ({
    name: group.name,
    items: group.items.map((item) => ({
      name: item.name,
      amount: item.amount ?? '',
      unit: item.unit ?? '',
      descriptor: item.descriptor ?? '',
    })),
  }));
}

function initialStepGroups(recipe?: RecipeDetail): RecipeStepGroup[] {
  if (!recipe || recipe.step_groups.length === 0) {
    return [{ name: null, items: [''] }];
  }

  return recipe.step_groups.map((group) => ({
    name: group.name,
    items: group.items.length > 0 ? [...group.items] : [''],
  }));
}

export default function RecipeForm({
  mode,
  initialRecipe,
  cities,
  tags,
  anonymousAuthors = [],
  difficulties = RECIPE_DIFFICULTIES,
  defaultCityId = null,
  onSuccess,
  onCancel,
  className,
}: RecipeFormProps) {
  const formId = useId();
  const can = useCan();
  const canAi = can('recipes.ai');
  const canManageAnon = can('recipes.edit') || can('recipes.approve');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(initialRecipe?.name ?? '');
  const [description, setDescription] = useState(initialRecipe?.description ?? '');
  const [servings, setServings] = useState(initialRecipe?.servings ?? '');
  const [difficulty, setDifficulty] = useState<RecipeDifficulty>(
    (initialRecipe?.difficulty as RecipeDifficulty) || 'متوسطة',
  );
  const [cityId, setCityId] = useState<string>(
    initialRecipe?.city?.id
      ? String(initialRecipe.city.id)
      : defaultCityId
        ? String(defaultCityId)
        : NONE_OPTION,
  );
  const [timeNeeded, setTimeNeeded] = useState<RecipeTimeEntry[]>(
    initialRecipe?.time_needed?.length ? initialRecipe.time_needed : [],
  );
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(
    initialRecipe?.tags.map((t) => t.id) ?? [],
  );
  const [ingredientGroups, setIngredientGroups] = useState<RecipeIngredientGroupInput[]>(() =>
    initialIngredientGroups(initialRecipe),
  );
  const [stepGroups, setStepGroups] = useState<RecipeStepGroup[]>(() =>
    initialStepGroups(initialRecipe),
  );
  const [isAnonymous, setIsAnonymous] = useState(initialRecipe?.is_anonymous ?? false);
  const [anonymousAuthorId, setAnonymousAuthorId] = useState<string>(
    initialRecipe?.anonymous_author_id ? String(initialRecipe.anonymous_author_id) : NONE_OPTION,
  );
  const [changeSummary, setChangeSummary] = useState('');

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submittingStatus, setSubmittingStatus] = useState<'draft' | 'pending' | null>(null);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiRawIngredients, setAiRawIngredients] = useState('');
  const [aiRawSteps, setAiRawSteps] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [imageFile]);

  const displayedImageUrl = previewUrl ?? (!removeImage ? initialRecipe?.image_url ?? null : null);

  const toggleTag = (tagId: number) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const addTimeRow = () => {
    setTimeNeeded((prev) => [...prev, { label: 'التحضير', value: '' }]);
  };

  const updateTimeRow = (idx: number, field: 'label' | 'value', val: string) => {
    setTimeNeeded((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)),
    );
  };

  const removeTimeRow = (idx: number) => {
    setTimeNeeded((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    setImageFile(file);
    setRemoveImage(false);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.image;
      return next;
    });
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setRemoveImage(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAiProcess = async () => {
    if (!aiRawIngredients.trim() && !aiRawSteps.trim()) {
      notify.warning('أدخل نص المكونات أو خطوات التحضير أولاً للمعالجة.');
      return;
    }

    setAiLoading(true);
    try {
      const result = await recipesApi.adminAiProcess({
        ingredients: aiRawIngredients.trim() || null,
        steps: aiRawSteps.trim() || null,
        locale: 'ar',
      });

      if (result.ingredient_groups.length > 0) {
        setIngredientGroups(result.ingredient_groups);
      }
      if (result.step_groups.length > 0) {
        setStepGroups(result.step_groups);
      }
      if (result.suggested_tags.length > 0) {
        setSelectedTagIds((prev) => {
          const merged = new Set(prev);
          result.suggested_tags.forEach((t) => merged.add(t.id));
          return Array.from(merged);
        });
      }

      notify.success('تم تنظيم المكونات والخطوات بنجاح.');
      setAiOpen(false);
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّرت معالجة النص بالذكاء الاصطناعي'));
    } finally {
      setAiLoading(false);
    }
  };

  const buildCleanedPayload = (targetStatus?: 'draft' | 'pending'): RecipeFormPayload => {
    const cleanedSteps: RecipeStepGroup[] = stepGroups
      .map((group) => ({
        name: group.name?.trim() || null,
        items: group.items.map((s) => s.trim()).filter(Boolean),
      }))
      .filter((group) => group.items.length > 0);

    const cleanedIngredients: RecipeIngredientGroupInput[] = ingredientGroups
      .map((group) => ({
        name: group.name?.trim() || null,
        items: group.items
          .map((item) => ({
            name: item.name.trim(),
            amount: item.amount?.trim() || null,
            unit: item.unit?.trim() || null,
            descriptor: item.descriptor?.trim() || null,
          }))
          .filter((item) => item.name !== ''),
      }))
      .filter((group) => group.items.length > 0);

    const cleanedTime: RecipeTimeEntry[] = timeNeeded
      .map((entry) => ({
        label: entry.label.trim() || 'الوقت الكلي',
        value: toWesternDigits(entry.value.trim()),
      }))
      .filter((entry) => entry.value !== '');

    const payload: RecipeFormPayload = {
      name: name.trim(),
      description: description.trim() || null,
      servings: servings.trim() ? toWesternDigits(servings.trim()) : null,
      difficulty,
      recipe_city_id: cityId !== NONE_OPTION ? Number(cityId) : null,
      is_anonymous: isAnonymous,
      time_needed: cleanedTime,
      steps: cleanedSteps,
      ingredients: cleanedIngredients,
      tag_ids: selectedTagIds,
      ...(imageFile ? { image: imageFile } : {}),
      ...(mode === 'edit' && removeImage ? { remove_image: true } : {}),
      ...(targetStatus ? { status: targetStatus } : {}),
      ...(mode === 'edit' && changeSummary.trim()
        ? { change_summary: changeSummary.trim() }
        : {}),
    };

    if (canManageAnon) {
      payload.anonymous_author_id =
        anonymousAuthorId !== NONE_OPTION ? Number(anonymousAuthorId) : null;
    }

    return payload;
  };

  const submitForm = async (targetStatus: 'draft' | 'pending') => {
    const payload = buildCleanedPayload(targetStatus);
    const localErrors: Record<string, string> = {};

    if (!payload.name) {
      localErrors.name = 'يرجى إدخال اسم الوصفة.';
    }
    if (payload.steps.length === 0) {
      localErrors.steps = 'يرجى إضافة خطوة واحدة على الأقل للوصفة.';
    }
    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors);
      notify.error(Object.values(localErrors)[0]);
      return;
    }

    setErrors({});
    setSubmittingStatus(targetStatus);

    try {
      const saved =
        mode === 'edit' && initialRecipe
          ? await recipesApi.update(initialRecipe.id, payload)
          : await recipesApi.create(payload);

      notify.success(
        targetStatus === 'draft'
          ? 'تم حفظ الوصفة كمسودة.'
          : mode === 'edit'
            ? 'تم تحديث الوصفة بنجاح.'
            : 'تم إرسال الوصفة بنجاح.',
      );
      onSuccess?.(saved);
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      }
      notify.error(apiErrorMessage(err, 'تعذّر حفظ الوصفة'));
    } finally {
      setSubmittingStatus(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitForm('pending');
  };

  return (
    <form onSubmit={handleSubmit} className={cn('space-y-6', className)} noValidate>
      {canAi && (
        <Card className="border-primary/25 bg-primary/[0.03]">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>مساعد الذكاء الاصطناعي لتنظيم الوصفة</span>
                  <Badge variant="secondary" className="text-xs font-medium">
                    للمشرفين فقط
                  </Badge>
                </CardTitle>
                <CardDescription>
                  الصق المكونات وخطوات التحضير كنص حر ليتم تحويلها تلقائياً إلى حقول منظمة واقتراح وسوم مناسبة.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAiOpen((prev) => !prev)}
              >
                {aiOpen ? 'إخفاء المساعد' : 'فتح المساعد'}
              </Button>
            </div>
          </CardHeader>

          {aiOpen && (
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`${formId}-ai-ingredients`}>نص المكونات</Label>
                  <Textarea
                    id={`${formId}-ai-ingredients`}
                    value={aiRawIngredients}
                    onChange={(e) => setAiRawIngredients(e.target.value)}
                    rows={5}
                    placeholder="مثال: 2 كوب برغل ناعم، نصف كيلو لحم مفروم..."
                    className="bg-background"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${formId}-ai-steps`}>نص خطوات التحضير</Label>
                  <Textarea
                    id={`${formId}-ai-steps`}
                    value={aiRawSteps}
                    onChange={(e) => setAiRawSteps(e.target.value)}
                    rows={5}
                    placeholder="اكتب خطوات التحضير كما هي..."
                    className="bg-background"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={handleAiProcess}
                  disabled={aiLoading}
                  className="gap-2"
                >
                  {aiLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  تنظيم تلقائي الآن
                </Button>
              </div>
            </CardContent>
          )}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">البيانات الأساسية</CardTitle>
          <CardDescription>أدخل اسم الوصفة ووصفاً مختصراً وتفاصيل المدينة ومستوى الصعوبة.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-name`}>اسم الوصفة *</Label>
            <Input
              id={`${formId}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: كبة مقلية حلبية"
              required
              {...fieldA11y(`${formId}-name-error`, errors.name)}
            />
            <FieldError id={`${formId}-name-error`} message={errors.name} />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`${formId}-description`}>وصف مختصر</Label>
              <span className="text-xs text-muted-foreground">
                {toWesternDigits(description.length)} / 280
              </span>
            </div>
            <Textarea
              id={`${formId}-description`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={280}
              rows={3}
              placeholder="نبذة قصيرة عن الوصفة ونكهتها أو مناسبتها..."
              {...fieldA11y(`${formId}-description-error`, errors.description)}
            />
            <FieldError id={`${formId}-description-error`} message={errors.description} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-city`}>المدينة / المنطقة</Label>
              <Select value={cityId} onValueChange={setCityId}>
                <SelectTrigger id={`${formId}-city`}>
                  <SelectValue placeholder="اختر المدينة" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_OPTION}>غير محدد</SelectItem>
                  {cities.map((city) => (
                    <SelectItem key={city.id} value={String(city.id)}>
                      {city.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id={`${formId}-city-error`} message={errors.recipe_city_id} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-difficulty`}>مستوى الصعوبة *</Label>
              <Select
                value={difficulty}
                onValueChange={(val) => setDifficulty(val as RecipeDifficulty)}
              >
                <SelectTrigger id={`${formId}-difficulty`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {difficulties.map((level) => (
                    <SelectItem key={level} value={level}>
                      {level}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError id={`${formId}-difficulty-error`} message={errors.difficulty} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-servings`}>عدد الحصص</Label>
              <Input
                id={`${formId}-servings`}
                value={servings}
                onChange={(e) => setServings(e.target.value)}
                placeholder="مثال: 4 أشخاص"
                {...fieldA11y(`${formId}-servings-error`, errors.servings)}
              />
              <FieldError id={`${formId}-servings-error`} message={errors.servings} />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>الوقت اللازم</Label>
              <Button type="button" variant="outline" size="sm" onClick={addTimeRow} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                إضافة مدة
              </Button>
            </div>

            {timeNeeded.length > 0 && (
              <div className="space-y-2">
                {timeNeeded.map((entry, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      value={entry.label}
                      onChange={(e) => updateTimeRow(idx, 'label', e.target.value)}
                      placeholder="المرحلة (مثلاً: التحضير)"
                      aria-label={`تسمية الوقت ${toWesternDigits(idx + 1)}`}
                      className="flex-1"
                    />
                    <Input
                      value={entry.value}
                      onChange={(e) => updateTimeRow(idx, 'value', e.target.value)}
                      placeholder="المدة (مثلاً: 30 دقيقة)"
                      aria-label={`قيمة الوقت ${toWesternDigits(idx + 1)}`}
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeTimeRow(idx)}
                      aria-label={`حذف الوقت ${toWesternDigits(idx + 1)}`}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">الصورة والوسوم</CardTitle>
          <CardDescription>أرفق صورة واضحة للطبق واختر الوسوم التي تصف الوصفة.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor={`${formId}-image`}>صورة الوصفة</Label>
            <input
              ref={fileInputRef}
              id={`${formId}-image`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageChange}
              className="sr-only"
            />

            {displayedImageUrl ? (
              <div className="relative w-full max-w-sm overflow-hidden rounded-xl border border-border bg-muted">
                <img
                  src={displayedImageUrl}
                  alt="معاينة صورة الوصفة"
                  className="aspect-[16/10] w-full object-cover"
                />
                <div className="flex items-center justify-between gap-2 border-t border-border bg-card px-3 py-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    تغيير الصورة
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRemoveImage}
                    className="gap-1 text-destructive hover:text-destructive"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    إزالة الصورة
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="h-24 w-full max-w-sm flex-col gap-2 border-dashed"
              >
                <ImagePlus className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                <span className="text-xs text-muted-foreground">
                  اختر صورة (JPG, PNG, WebP — بحد أقصى 8 ميغابايت)
                </span>
              </Button>
            )}
            <FieldError id={`${formId}-image-error`} message={errors.image} />
          </div>

          {tags.length > 0 && (
            <div className="space-y-2">
              <span className="block text-sm font-medium text-foreground">الوسوم</span>
              <div role="group" aria-label="اختيار وسوم الوصفة" className="flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <FilterChip
                    key={tag.id}
                    active={selectedTagIds.includes(tag.id)}
                    onClick={() => toggleTag(tag.id)}
                    className="h-8 rounded-full px-3 text-xs font-medium"
                  >
                    {tag.name}
                  </FilterChip>
                ))}
              </div>
              <FieldError id={`${formId}-tags-error`} message={errors.tag_ids} />
            </div>
          )}

          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor={`${formId}-anon`}>النشر كمجهول</Label>
                <p className="text-xs text-muted-foreground">
                  إخفاء اسم حسابك الشخصي في صفحة الوصفة العامة.
                </p>
              </div>
              <Switch
                id={`${formId}-anon`}
                checked={isAnonymous}
                onCheckedChange={setIsAnonymous}
              />
            </div>

            {canManageAnon && anonymousAuthors.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor={`${formId}-anon-author`}>نسب الوصفة إلى مؤلف مجهول (للإدارة)</Label>
                <Select
                  value={anonymousAuthorId}
                  onValueChange={(val) => {
                    setAnonymousAuthorId(val);
                    if (val !== NONE_OPTION) setIsAnonymous(true);
                  }}
                >
                  <SelectTrigger id={`${formId}-anon-author`}>
                    <SelectValue placeholder="اختياري" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_OPTION}>بدون مؤلف مخصص</SelectItem>
                    {anonymousAuthors.map((author) => (
                      <SelectItem key={author.id} value={String(author.id)}>
                        {author.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <IngredientGroupEditor
        groups={ingredientGroups}
        onChange={setIngredientGroups}
        error={errors.ingredients}
      />

      <StepGroupEditor
        groups={stepGroups}
        onChange={setStepGroups}
        error={errors.steps}
      />

      {mode === 'edit' && (
        <Card>
          <CardContent className="space-y-1.5 pt-6">
            <Label htmlFor={`${formId}-change-summary`}>ملخص التعديل (اختياري)</Label>
            <Input
              id={`${formId}-change-summary`}
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              maxLength={255}
              placeholder="مثال: تصحيح كمية السمن وإضافة خطوة التحمير"
            />
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            disabled={submittingStatus !== null}
            aria-busy={submittingStatus === 'pending'}
            className="gap-2"
          >
            {submittingStatus === 'pending' && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {mode === 'edit' ? 'حفظ التعديلات' : 'إرسال للمراجعة والنشر'}
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={submittingStatus !== null}
            aria-busy={submittingStatus === 'draft'}
            onClick={() => void submitForm('draft')}
            className="gap-2"
          >
            {submittingStatus === 'draft' && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            حفظ كمسودة
          </Button>
        </div>

        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={submittingStatus !== null}>
            إلغاء
          </Button>
        )}
      </div>
    </form>
  );
}
