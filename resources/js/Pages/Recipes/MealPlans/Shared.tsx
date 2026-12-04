import React from 'react';
import { Head } from '@inertiajs/react';
import { CalendarDays, Copy, User } from 'lucide-react';
import { PageHeader } from '@/Components/layout/PageHeader';
import { PageBody } from '@/Components/layout/PageShell';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { PRESET_TYPE_LABELS, toWesternDigits } from '@/Domain/recipes/formatters';
import type { MealPlan, MealPlanEntry, MealPlanPreset } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { notify } from '@/Lib/notify';
import MealPlanCalendar from './_components/MealPlanCalendar';

interface MealPlansSharedProps {
  plan: MealPlan;
  entries: MealPlanEntry[];
  preset: MealPlanPreset | null;
}

export default function MealPlansShared({ plan, entries, preset }: MealPlansSharedProps) {
  const handleCopyShareLink = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      notify.success('تم نسخ رابط المشاركة.');
    } catch {
      notify.error('تعذّر نسخ الرابط، انسخه من شريط العنوان.');
    }
  };

  return (
    <MainLayout>
      <Head title={`${plan.name} — خطط الوجبات`} />
      <div className="min-h-screen bg-background font-sans text-foreground antialiased" dir="rtl">
        <PageHeader
          width="default"
          divider
          title={plan.name}
          description={plan.description ?? undefined}
          breadcrumbs={[
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'خطط الوجبات', href: '/recipes/meal-plans' },
            { label: plan.name },
          ]}
          actions={
            <Button type="button" variant="outline" size="sm" onClick={handleCopyShareLink} className="gap-1.5">
              <Copy className="h-4 w-4" aria-hidden="true" />
              نسخ رابط المشاركة
            </Button>
          }
        />

        <PageBody width="default" className="space-y-6 py-6">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <User className="h-4 w-4 text-primary" aria-hidden="true" />
              {plan.author_name}
            </span>
            <Badge variant="outline" className="gap-1 tabular-nums">
              <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {toWesternDigits(plan.days_count)} يوم
            </Badge>
            {preset && (
              <Badge variant="secondary">
                {preset.name} ({PRESET_TYPE_LABELS[preset.type] ?? preset.type})
              </Badge>
            )}
          </div>

          <MealPlanCalendar plan={plan} entries={entries} readOnly />
        </PageBody>
      </div>
    </MainLayout>
  );
}
