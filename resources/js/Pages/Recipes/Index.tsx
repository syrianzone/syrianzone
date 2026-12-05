import { Link, router } from '@inertiajs/react';
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  MapPin,
  Plus,
  Shuffle,
  Sparkles,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import {
  formatRecipeCount,
  formatTimeNeeded,
  getDifficultyMeta,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type {
  PaginatedList,
  RecipeBrowseFilters,
  RecipeCity,
  RecipeDifficulty,
  RecipeOfTheDayItem,
  RecipeStats,
  RecipeSummary,
  RecipeTag,
} from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { cn } from '@/Lib/utils';
import RecipeFilters from './_components/RecipeFilters';
import RecipeGrid from './_components/RecipeGrid';

export interface RecipesIndexProps {
  recipes: PaginatedList<RecipeSummary>;
  cities: RecipeCity[];
  tags: RecipeTag[];
  difficulties: RecipeDifficulty[];
  stats: RecipeStats;
  filters: RecipeBrowseFilters;
  recipeOfTheDay: RecipeOfTheDayItem | null;
}

function buildQueryParams(filters: RecipeBrowseFilters): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  if (filters.q?.trim()) params.q = filters.q.trim();
  if (filters.city) params.city = filters.city;
  if (filters.tag) params.tag = filters.tag;
  if (filters.difficulty) params.difficulty = filters.difficulty;
  if (filters.ingredient?.trim()) params.ingredient = filters.ingredient.trim();
  if (typeof filters.sort === 'string' && filters.sort !== 'latest') params.sort = filters.sort;
  if (filters.page && filters.page > 1) params.page = filters.page;
  return params;
}

function buildPageNumbers(current: number, last: number): Array<number | 'ellipsis'> {
  if (last <= 7) {
    return Array.from({ length: last }, (_, idx) => idx + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(last - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (end < last - 1) pages.push('ellipsis');
  pages.push(last);
  return pages;
}

export default function RecipesIndex({
  recipes,
  cities,
  tags,
  difficulties,
  stats,
  filters,
  recipeOfTheDay,
}: RecipesIndexProps) {
  const applyFilters = (nextFilters: RecipeBrowseFilters) => {
    router.get('/recipes', buildQueryParams(nextFilters), {
      preserveState: true,
      preserveScroll: true,
      replace: true,
    });
  };

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.city ||
      filters.tag ||
      filters.difficulty ||
      filters.ingredient ||
      (typeof filters.sort === 'string' && filters.sort !== 'latest'),
  );

  const todayTime = recipeOfTheDay ? formatTimeNeeded(recipeOfTheDay.time_needed) : '';
  const todayDifficulty = recipeOfTheDay?.difficulty
    ? getDifficultyMeta(recipeOfTheDay.difficulty)
    : null;

  const pageNumbers = buildPageNumbers(recipes.current_page, recipes.last_page);

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title="وصفاتنا"
          description="موسوعة المطبخ السوري التراثية: وصفات موثّقة من المدن السورية بمكوناتها وخطواتها، يشاركها ويحفظها أبناء المجتمع."
          actions={
            <>
              <Button asChild size="sm" className="gap-1.5">
                <Link href="/recipes/create">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  أضف وصفة
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href="/recipes/randomizer">
                  <Shuffle className="h-4 w-4" aria-hidden="true" />
                  شو نطبخ؟
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href="/recipes/cities">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  المدن
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href="/recipes/lists">
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  القوائم
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href="/recipes/meal-plans">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  خطط الوجبات
                </Link>
              </Button>
            </>
          }
        />

        <PageBody width="default" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="inline-flex items-center gap-1.5">
                <UtensilsCrossed className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <strong className="font-semibold text-foreground">
                  {toWesternDigits(stats.recipes_count)}
                </strong>{' '}
                وصفة منشورة
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <strong className="font-semibold text-foreground">
                  {toWesternDigits(stats.cities_count)}
                </strong>{' '}
                مدينة سورية
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <strong className="font-semibold text-foreground">
                  {toWesternDigits(stats.contributors_count)}
                </strong>{' '}
                مساهم
              </span>
            </div>

            <Link
              href="/recipes/about"
              className="inline-flex items-center gap-1 font-medium text-primary transition-colors hover:underline"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              عن وصفاتنا
            </Link>
          </div>

          {recipeOfTheDay && (
            <Card className="overflow-hidden border-primary/25 bg-card">
              <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="flex min-w-0 items-center gap-4">
                  {recipeOfTheDay.image_url ? (
                    <img
                      src={recipeOfTheDay.image_url}
                      alt={recipeOfTheDay.name}
                      className="h-20 w-24 shrink-0 rounded-lg border border-border object-cover sm:h-24 sm:w-28"
                    />
                  ) : (
                    <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground/50 sm:h-24 sm:w-28">
                      <UtensilsCrossed className="h-7 w-7" aria-hidden="true" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="saffron" className="gap-1 text-xs">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        وصفة اليوم
                      </Badge>
                      {recipeOfTheDay.city && recipeOfTheDay.city !== 'غير محدد' && (
                        <Badge variant="outline" className="text-xs">
                          {recipeOfTheDay.city}
                        </Badge>
                      )}
                      {todayDifficulty && (
                        <Badge variant={todayDifficulty.variant} className="text-xs">
                          {todayDifficulty.label}
                        </Badge>
                      )}
                    </div>

                    <h2 className="truncate font-display text-lg font-extrabold text-foreground sm:text-xl">
                      <Link
                        href={recipeOfTheDay.url}
                        className="transition-colors hover:text-primary"
                      >
                        {recipeOfTheDay.name}
                      </Link>
                    </h2>

                    {(todayTime || recipeOfTheDay.tags.length > 0) && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {todayTime && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
                            {todayTime}
                          </span>
                        )}
                        {recipeOfTheDay.tags.slice(0, 3).map((tag) => (
                          <Badge key={tag} variant="secondary" className="text-[11px]">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <Button asChild variant="outline" size="sm" className="shrink-0">
                  <Link href={recipeOfTheDay.url}>عرض الوصفة</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          <RecipeFilters
            filters={filters}
            cities={cities}
            tags={tags}
            difficulties={difficulties}
            onChange={applyFilters}
            onClear={() => applyFilters({})}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <DirectoryResultCount>
              {recipes.total === 0
                ? 'لا توجد وصفات مطابقة'
                : `عرض ${toWesternDigits(recipes.data.length)} من أصل ${formatRecipeCount(recipes.total)}`}
            </DirectoryResultCount>
          </div>

          <RecipeGrid
            recipes={recipes.data}
            isFiltered={hasActiveFilters}
            onClearFilters={() => applyFilters({})}
            onTagClick={(tagSlug) => applyFilters({ ...filters, tag: tagSlug, page: 1 })}
          />

          {recipes.last_page > 1 && (
            <nav
              aria-label="تنقل صفحات الوصفات"
              className="flex flex-wrap items-center justify-center gap-1.5 pt-2"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={recipes.current_page <= 1}
                onClick={() => applyFilters({ ...filters, page: recipes.current_page - 1 })}
                aria-label="الصفحة السابقة"
                className="gap-1"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                السابق
              </Button>

              {pageNumbers.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`e-${idx}`} className="px-2 text-sm text-muted-foreground" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <Button
                    key={item}
                    type="button"
                    size="sm"
                    variant={item === recipes.current_page ? 'default' : 'outline'}
                    aria-current={item === recipes.current_page ? 'page' : undefined}
                    onClick={() => applyFilters({ ...filters, page: item })}
                    className={cn('min-w-9 px-2.5')}
                  >
                    {toWesternDigits(item)}
                  </Button>
                ),
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={recipes.current_page >= recipes.last_page}
                onClick={() => applyFilters({ ...filters, page: recipes.current_page + 1 })}
                aria-label="الصفحة التالية"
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
