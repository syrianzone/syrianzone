import React, { useId, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { CalendarDays, Loader2, Plus } from 'lucide-react';
import { PageHeader } from '@/Components/layout/PageHeader';
import { PageBody } from '@/Components/layout/PageShell';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/Components/ui/card';
import FieldError, { fieldA11y } from '@/Components/ui/field-error';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { Switch } from '@/Components/ui/switch';
import { Textarea } from '@/Components/ui/textarea';
import { recipesApi } from '@/Domain/recipes/api';
import { PRESET_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type { MealPlanPreset } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { notify } from '@/Lib/notify';

interface MealPlansCreateProps {
  presets: MealPlanPreset[];
}

export default function MealPlansCreate({ presets }: MealPlansCreateProps) {
  const formId = useId();
  const [selectedPresetId, setSelectedPresetId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const handleSelectPreset = (preset: MealPlanPreset | null) => {
    if (!preset) {
      setSelectedPresetId(null);
      return;
    }
    setSelectedPresetId(preset.id);
    setStartDate(preset.start_date.slice(0, 10));
    setEndDate(preset.end_date.slice(0, 10));
    if (!name.trim()) {
      setName(preset.name);
    }
    setErrors({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'اسم الخطة مطلوب.';
    if (!startDate) nextErrors.start_date = 'تاريخ البداية مطلوب.';
    if (!endDate) nextErrors.end_date = 'تاريخ النهاية مطلوب.';
    if (startDate && endDate) {
      const start = new Date(`${startDate}T00:00:00Z`);
      const end = new Date(`${endDate}T00:00:00Z`);
      if (end < start) {
        nextErrors.end_date = 'تاريخ النهاية يجب أن يكون بعد أو يساوي تاريخ البداية.';
      } else {
        const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
        if (diffDays > 90) {
          nextErrors.end_date = 'المدة القصوى لخطة الوجبات هي 90 يوماً.';
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const created = await recipesApi.createMealPlan({
        name: name.trim(),
        description: description.trim() || null,
        preset_id: selectedPresetId,
        start_date: startDate,
        end_date: endDate,
        is_public: isPublic,
      });
      notify.success('تم إنشاء خطة الوجبات بنجاح.');
      router.visit(`/recipes/meal-plans/${created.id}`);
    } catch (err) {
      const fieldErrors = apiFieldErrors(err);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      }
      notify.error(apiErrorMessage(err, 'تعذّر إنشاء خطة الوجبات.'));
      setSubmitting(false);
    }
  };

  return (
    <MainLayout>
      <Head title="إنشاء خطة وجبات — وصفاتنا" />
      <div className="min-h-screen bg-background font-sans text-foreground antialiased" dir="rtl">
        <PageHeader
          width="narrow"
          divider
          title="إنشاء خطة وجبات"
          description="نظّم وجباتك اليومية أو الرمضانية لمدة تصل إلى 90 يوماً."
          breadcrumbs={[
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'خطط الوجبات', href: '/recipes/meal-plans' },
            { label: 'خطة جديدة' },
          ]}
        />

        <PageBody width="narrow" className="py-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
                تفاصيل الخطة
              </CardTitle>
              <CardDescription>
                اختر قالباً جاهزاً أو حدّد نطاقاً زمنياً مخصصاً لخطة وجباتك.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {presets.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-sm font-medium text-foreground">
                      قالب جاهز (اختياري)
                    </span>
                    <div role="group" aria-label="قوالب خطط الوجبات" className="flex flex-wrap gap-2">
                      <FilterChip
                        active={selectedPresetId === null}
                        onClick={() => handleSelectPreset(null)}
                        className="h-8 rounded-full px-3 text-xs font-medium"
                      >
                        تواريخ مخصصة
                      </FilterChip>
                      {presets.map((preset) => (
                        <FilterChip
                          key={preset.id}
                          active={selectedPresetId === preset.id}
                          onClick={() => handleSelectPreset(preset)}
                          className="h-8 rounded-full px-3 text-xs font-medium gap-1.5"
                        >
                          <span>{preset.name}</span>
                          <Badge variant="secondary" className="text-[10px]">
                            {PRESET_TYPE_LABELS[preset.type] ?? preset.type} · {toWesternDigits(preset.days_count)} يوم
                          </Badge>
                        </FilterChip>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor={`${formId}-name`}>اسم الخطة *</Label>
                  <Input
                    id={`${formId}-name`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    placeholder="مثال: خطة رمضان الأسبوعية"
                    required
                    {...fieldA11y(`${formId}-name-error`, errors.name)}
                  />
                  <FieldError id={`${formId}-name-error`} message={errors.name} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`${formId}-description`}>وصف الخطة (اختياري)</Label>
                  <Textarea
                    id={`${formId}-description`}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    maxLength={500}
                    placeholder="ملاحظات عامة حول الخطة..."
                    {...fieldA11y(`${formId}-description-error`, errors.description)}
                  />
                  <FieldError id={`${formId}-description-error`} message={errors.description} />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor={`${formId}-start`}>تاريخ البداية *</Label>
                    <Input
                      id={`${formId}-start`}
                      type="date"
                      dir="ltr"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                      {...fieldA11y(`${formId}-start-error`, errors.start_date)}
                    />
                    <FieldError id={`${formId}-start-error`} message={errors.start_date} />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`${formId}-end`}>تاريخ النهاية *</Label>
                    <Input
                      id={`${formId}-end`}
                      type="date"
                      dir="ltr"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                      {...fieldA11y(`${formId}-end-error`, errors.end_date)}
                    />
                    <FieldError id={`${formId}-end-error`} message={errors.end_date} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3.5">
                  <div className="space-y-0.5">
                    <Label htmlFor={`${formId}-public`} className="text-sm font-medium">
                      خطة عامة قابلة للمشاركة
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      تظهر في دليل خطط الوجبات ويمكن للآخرين مشاهدتها عبر رابط المشاركة.
                    </p>
                  </div>
                  <Switch
                    id={`${formId}-public`}
                    checked={isPublic}
                    onCheckedChange={setIsPublic}
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <Button type="submit" disabled={submitting} className="gap-2">
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    )}
                    إنشاء الخطة
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </PageBody>
      </div>
    </MainLayout>
  );
}
