import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { BookMarked, ChevronLeft, ChevronRight, User } from 'lucide-react';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { PageHeader } from '@/Components/layout/PageHeader';
import { PageBody } from '@/Components/layout/PageShell';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { formatRecipeCount, toWesternDigits } from '@/Domain/recipes/formatters';
import type { PaginatedList, RecipeList } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';

interface ListsIndexProps {
  lists: PaginatedList<RecipeList>;
  filters: {
    q?: string;
  };
}

export default function ListsIndex({ lists, filters }: ListsIndexProps) {
  const [search, setSearch] = useState(filters.q ?? '');
  const isFirstRender = useRef(true);

  useEffect(() => {
    setSearch(filters.q ?? '');
  }, [filters.q]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const trimmed = search.trim();
    if (trimmed === (filters.q ?? '')) return;

    const timer = setTimeout(() => {
      router.get(
        '/recipes/lists',
        trimmed ? { q: trimmed } : {},
        { preserveState: true, preserveScroll: true, replace: true },
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [search, filters.q]);

  const goToPage = (page: number) => {
    const trimmed = search.trim();
    router.get(
      '/recipes/lists',
      {
        ...(trimmed ? { q: trimmed } : {}),
        page,
      },
      { preserveState: true, preserveScroll: false },
    );
  };

  const clearFilters = () => {
    setSearch('');
    router.get('/recipes/lists', {}, { preserveState: true, preserveScroll: true, replace: true });
  };

  const isFiltered = Boolean(filters.q && filters.q.trim() !== '');

  return (
    <MainLayout>
      <Head title="قوائم الوصفات — وصفاتنا" />
      <div className="min-h-screen bg-background font-sans text-foreground antialiased" dir="rtl">
        <PageHeader
          width="default"
          divider
          title="قوائم الوصفات"
          description="مجموعات منسّقة من الوصفات السورية يشاركها الطهاة والمساهمون."
          breadcrumbs={[
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'قوائم الوصفات' },
          ]}
        />

        <PageBody width="default" className="space-y-6 py-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <DirectorySearch
              value={search}
              onChange={setSearch}
              placeholder="ابحث في قوائم الوصفات..."
              ariaLabel="ابحث في قوائم الوصفات"
              className="sm:max-w-md"
            />
            <p className="text-sm text-muted-foreground tabular-nums">
              {toWesternDigits(lists.total)} قائمة منشورة
            </p>
          </div>

          {lists.data.length === 0 ? (
            <DirectoryEmptyState
              icon={BookMarked}
              title="لا توجد قوائم وصفات مطابقة"
              description={
                isFiltered
                  ? 'جرّب تعديل كلمات البحث للعثور على قوائم أخرى.'
                  : 'لم تُنشر أي قوائم وصفات عامة بعد.'
              }
              directory={isFiltered ? { isFiltered: true, clear: clearFilters } : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {lists.data.map((list) => (
                <Link
                  key={list.id}
                  href={`/recipes/lists/${list.id}`}
                  className="group block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
                >
                  <Card className="flex h-full flex-col transition-colors group-hover:border-primary/40">
                    <CardHeader className="space-y-2 pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="line-clamp-2 text-lg font-bold leading-snug text-foreground group-hover:text-primary transition-colors">
                          {list.name}
                        </CardTitle>
                        <Badge variant="secondary" className="shrink-0 text-xs">
                          {formatRecipeCount(list.recipes_count)}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-0">
                      {list.description ? (
                        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                          {list.description}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground/70">لا يوجد وصف لهذه القائمة.</p>
                      )}

                      <div className="flex items-center gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                        <User className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                        <span className="truncate font-medium text-foreground/85">{list.author_name}</span>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}

          {lists.last_page > 1 && (
            <nav aria-label="ترقيم الصفحات" className="flex items-center justify-center gap-3 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={lists.current_page <= 1}
                onClick={() => goToPage(lists.current_page - 1)}
                className="gap-1"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                السابق
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                صفحة {toWesternDigits(lists.current_page)} من {toWesternDigits(lists.last_page)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={lists.current_page >= lists.last_page}
                onClick={() => goToPage(lists.current_page + 1)}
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
