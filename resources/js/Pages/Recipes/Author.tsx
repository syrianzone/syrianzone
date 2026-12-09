import { Link, router } from '@inertiajs/react';
import { ArrowRight, ChefHat, ChevronLeft, ChevronRight } from 'lucide-react';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { formatRecipeCount, toWesternDigits } from '@/Domain/recipes/formatters';
import type { PaginatedList, RecipeAuthorProfile, RecipeSummary } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import RecipeGrid from './_components/RecipeGrid';

export interface RecipeAuthorProps {
  author: RecipeAuthorProfile;
  approvedCount: number;
  recipes: PaginatedList<RecipeSummary>;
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

export default function RecipeAuthor({ author, approvedCount, recipes }: RecipeAuthorProps) {
  const initial = author.name.trim().charAt(0) || 'م';
  const pageNumbers = buildPageNumbers(recipes.current_page, recipes.last_page);

  const goToPage = (page: number) => {
    router.get(
      `/recipes/authors/${author.id}`,
      page > 1 ? { page } : {},
      {
        preserveState: true,
        preserveScroll: true,
        replace: true,
      },
    );
  };

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title={`وصفات ${author.name}`}
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: author.name },
          ]}
          actions={
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href="/recipes">
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
                كل الوصفات
              </Link>
            </Button>
          }
        />

        <PageBody width="default" className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-4 p-5">
              {author.avatar_url ? (
                <img
                  src={author.avatar_url}
                  alt={author.name}
                  className="h-16 w-16 shrink-0 rounded-full border border-border object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary/10 font-display text-2xl font-extrabold text-primary"
                >
                  {initial}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <h2 className="truncate font-display text-xl font-extrabold text-foreground">
                  {author.name}
                </h2>
                <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <ChefHat className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>{formatRecipeCount(approvedCount)} منشورة</span>
                </p>
              </div>
            </CardContent>
          </Card>

          <DirectoryResultCount>
            {recipes.total === 0
              ? 'لا توجد وصفات منشورة لهذا المساهم حالياً'
              : `عرض ${toWesternDigits(recipes.data.length)} من أصل ${formatRecipeCount(recipes.total)}`}
          </DirectoryResultCount>

          <RecipeGrid
            recipes={recipes.data}
            emptyTitle="لا توجد وصفات منشورة حالياً"
            emptyDescription="لم ينشر هذا المساهم وصفات معتمدة بعد."
          />

          {recipes.last_page > 1 && (
            <nav
              aria-label={`تنقل صفحات وصفات ${author.name}`}
              className="flex flex-wrap items-center justify-center gap-1.5 pt-2"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={recipes.current_page <= 1}
                onClick={() => goToPage(recipes.current_page - 1)}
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
                    onClick={() => goToPage(item)}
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
                onClick={() => goToPage(recipes.current_page + 1)}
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
