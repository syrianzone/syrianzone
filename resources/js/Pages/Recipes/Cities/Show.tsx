import { Link, router } from '@inertiajs/react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { formatRecipeCount, toWesternDigits } from '@/Domain/recipes/formatters';
import type {
  PaginatedList,
  RecipeBrowseFilters,
  RecipeCity,
  RecipeDifficulty,
  RecipeSummary,
  RecipeTag,
} from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import RecipeFilters from '../_components/RecipeFilters';
import RecipeGrid from '../_components/RecipeGrid';

export interface RecipeCityShowProps {
  city: RecipeCity;
  recipes: PaginatedList<RecipeSummary>;
  tags: RecipeTag[];
  difficulties: RecipeDifficulty[];
  filters: RecipeBrowseFilters;
}

function buildCityQueryParams(filters: RecipeBrowseFilters): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  if (filters.q?.trim()) params.q = filters.q.trim();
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

export default function RecipeCityShow({
  city,
  recipes,
  tags,
  difficulties,
  filters,
}: RecipeCityShowProps) {
  const applyFilters = (nextFilters: RecipeBrowseFilters) => {
    router.get(`/recipes/cities/${city.slug}`, buildCityQueryParams(nextFilters), {
      preserveState: true,
      preserveScroll: true,
      replace: true,
    });
  };

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.tag ||
      filters.difficulty ||
      filters.ingredient ||
      (typeof filters.sort === 'string' && filters.sort !== 'latest'),
  );

  const pageNumbers = buildPageNumbers(recipes.current_page, recipes.last_page);

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title={`وصفات ${city.name}`}
          description={city.description ?? `أطباق ووصفات تراثية من مطبخ ${city.name}.`}
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'المدن', href: '/recipes/cities' },
            { label: city.name },
          ]}
          actions={
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/recipes/create">
                <Plus className="h-4 w-4" aria-hidden="true" />
                أضف وصفة من {city.name}
              </Link>
            </Button>
          }
        />

        <PageBody width="default" className="space-y-6">
          <RecipeFilters
            filters={{ ...filters, city: city.slug }}
            cities={[]}
            tags={tags}
            difficulties={difficulties}
            hideCityFilter
            onChange={applyFilters}
            onClear={() => applyFilters({ city: city.slug })}
          />

          <DirectoryResultCount>
            {recipes.total === 0
              ? `لا توجد وصفات مطابقة في ${city.name}`
              : `عرض ${toWesternDigits(recipes.data.length)} من أصل ${formatRecipeCount(recipes.total)}`}
          </DirectoryResultCount>

          <h2 className="sr-only">قائمة وصفات {city.name}</h2>

          <RecipeGrid
            recipes={recipes.data}
            isFiltered={hasActiveFilters}
            onClearFilters={() => applyFilters({ city: city.slug })}
            onTagClick={(tagSlug) => applyFilters({ ...filters, tag: tagSlug, page: 1 })}
          />

          {recipes.last_page > 1 && (
            <nav
              aria-label={`تنقل صفحات وصفات ${city.name}`}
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
                    className="min-w-9 px-2.5"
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
