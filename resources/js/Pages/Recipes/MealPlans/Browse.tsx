import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, User } from 'lucide-react';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { PageHeader } from '@/Components/layout/PageHeader';
import { PageBody } from '@/Components/layout/PageShell';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { FilterChip } from '@/Components/ui/filter-chip';
import { toWesternDigits } from '@/Domain/recipes/formatters';
import type { MealPlan, MealPlanPreset, PaginatedList } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';

interface MealPlansBrowseProps {
  plans: PaginatedList<MealPlan>;
  presets: MealPlanPreset[];
  filters: {
    q?: string;
    preset_id?: number;
  };
}

export default function MealPlansBrowse({ plans, presets, filters }: MealPlansBrowseProps) {
  const [search, setSearch] = useState(filters.q ?? '');
  const isFirstRender = useRef(true);

  useEffect(() => {
    setSearch(filters.q ?? '');
  }, [filters.q]);

  const navigateWithFilters = (nextQ: string, nextPresetId?: number, page?: number) => {
    const params: Record<string, string | number> = {};
    const trimmed = nextQ.trim();
    if (trimmed) params.q = trimmed;
    if (nextPresetId) params.preset_id = nextPresetId;
    if (page && page > 1) params.page = page;

    router.get('/recipes/meal-plans', params, {
      preserveState: true,
      preserveScroll: !page,
      replace: !page,
    });
  };

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const trimmed = search.trim();
    if (trimmed === (filters.q ?? '')) return;

    const timer = setTimeout(() => {
      navigateWithFilters(trimmed, filters.preset_id);
    }, 300);

    return () => clearTimeout(timer);
  }, [search, filters.q, filters.preset_id]);

  const selectPreset = (presetId?: number) => {
    navigateWithFilters(search, presetId);
  };

  const clearFilters = () => {
    setSearch('');
    router.get('/recipes/meal-plans', {}, { preserveState: true, preserveScroll: true, replace: true });
  };

  const isFiltered = Boolean((filters.q && filters.q.trim() !== '') || filters.preset_id);

  return (
    <MainLayout>
      <Head title="خطط الوجبات — وصفاتنا" />
      <div className="min-h-screen bg-background font-sans text-foreground antialiased" dir="rtl">
        <PageHeader
          width="default"
          divider
          title="خطط الوجبات"
          description="استكشف خطط وجبات جاهزة يشاركها المجتمع أو أنشئ خطتك اليومية الخاصة."
          breadcrumbs={[
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'خطط الوجبات' },
          ]}
          actions={
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/recipes/meal-plans/create">
                <Plus className="h-4 w-4" aria-hidden="true" />
                إنشاء خطة جديدة
              </Link>
            </Button>
          }
        />

        <PageBody width="default" className="space-y-6 py-6">
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <DirectorySearch
                value={search}
                onChange={setSearch}
                placeholder="ابحث في خطط الوجبات..."
                ariaLabel="ابحث في خطط الوجبات"
                className="sm:max-w-md"
              />
              <p className="text-sm text-muted-foreground tabular-nums">
                {toWesternDigits(plans.total)} خطة عامة
              </p>
            </div>

            {presets.length > 0 && (
              <div role="group" aria-label="تصفية حسب القالب" className="flex flex-wrap items-center gap-2">
                <FilterChip
                  active={!filters.preset_id}
                  onClick={() => selectPreset(undefined)}
                  className="h-8 rounded-full px-3 text-xs font-medium"
                >
                  الكل
                </FilterChip>
                {presets.map((preset) => (
                  <FilterChip
                    key={preset.id}
                    active={filters.preset_id === preset.id}
                    onClick={() => selectPreset(filters.preset_id === preset.id ? undefined : preset.id)}
                    className="h-8 rounded-full px-3 text-xs font-medium"
                  >
                    {preset.name}
                  </FilterChip>
                ))}
              </div>
            )}
          </div>

          {plans.data.length === 0 ? (
            <DirectoryEmptyState
              icon={CalendarDays}
              title="لا توجد خطط وجبات مطابقة"
              description={
                isFiltered
                  ? 'جرّب تغيير كلمات البحث أو إزالة تصفية القالب.'
                  : 'لم يشارك أي مستخدم خطة وجبات عامة بعد.'
              }
              directory={isFiltered ? { isFiltered: true, clear: clearFilters } : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {plans.data.map((plan) => (
                <Link
                  key={plan.id}
                  href={plan.share_token ? `/recipes/meal-plans/shared/${plan.share_token}` : '/recipes/meal-plans'}
                  className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className="flex h-full flex-col transition-colors group-hover:border-primary/40">
                    <CardHeader className="space-y-2 pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="line-clamp-2 text-lg font-bold leading-snug text-foreground group-hover:text-primary transition-colors">
                          {plan.name}
                        </CardTitle>
                        <Badge variant="secondary" className="shrink-0 text-xs tabular-nums">
                          {toWesternDigits(plan.days_count)} يوم
                        </Badge>
                      </div>
                    </CardHeader>

                    <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-0">
                      <div className="space-y-2">
                        {plan.description && (
                          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                            {plan.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
                            {toWesternDigits(plan.start_date.slice(0, 10))} — {toWesternDigits(plan.end_date.slice(0, 10))}
                          </span>
                          <span>· {toWesternDigits(plan.entries_count)} وجبة</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                        <User className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                        <span className="truncate font-medium text-foreground/85">{plan.author_name}</span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}

          {plans.last_page > 1 && (
            <nav aria-label="ترقيم الصفحات" className="flex items-center justify-center gap-3 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={plans.current_page <= 1}
                onClick={() => navigateWithFilters(search, filters.preset_id, plans.current_page - 1)}
                className="gap-1"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                السابق
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                صفحة {toWesternDigits(plans.current_page)} من {toWesternDigits(plans.last_page)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={plans.current_page >= plans.last_page}
                onClick={() => navigateWithFilters(search, filters.preset_id, plans.current_page + 1)}
                className="gap-1"
              >
                التالي
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
            </nav>
          )}
        </PageBody>
      </div>
    </MainLayout>
  );
}
