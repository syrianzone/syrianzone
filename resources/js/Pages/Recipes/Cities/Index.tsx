import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ChevronLeft, MapPin, UtensilsCrossed } from 'lucide-react';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { CardGrid, PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { formatRecipeCount, isDisplayableCity, toWesternDigits } from '@/Domain/recipes/formatters';
import { cityRarityTone } from '@/Domain/recipes/rarity';
import type { RecipeCity, RecipeStats } from '@/Domain/recipes/types';
import MainLayout from '@/Layouts/MainLayout';
import { normalizeArabic } from '@/Lib/arabic';
import { cn } from '@/Lib/utils';

export interface RecipeCitiesIndexProps {
  cities: RecipeCity[];
  stats: RecipeStats;
}

export default function RecipeCitiesIndex({ cities, stats }: RecipeCitiesIndexProps) {
  const [query, setQuery] = useState('');

  const displayableCities = useMemo(
    () => cities.filter((city) => isDisplayableCity(city)),
    [cities],
  );

  const filteredCities = useMemo(() => {
    const folded = normalizeArabic(query);
    if (!folded) return displayableCities;

    return displayableCities.filter((city) => {
      const nameMatch = normalizeArabic(city.name).includes(folded);
      const descMatch = city.description ? normalizeArabic(city.description).includes(folded) : false;
      return nameMatch || descMatch;
    });
  }, [displayableCities, query]);

  return (
    <MainLayout>
      <div dir="rtl">
        <PageHeader
          title="وصفات المدن السورية"
          description={`استكشف تنوّع المطبخ السوري عبر ${toWesternDigits(displayableCities.length || stats.cities_count)} مدينة ومنطقة، ولكل مدينة نكهاتها وأطباقها التراثية.`}
          breadcrumbs={[
            { label: 'الرئيسية', href: '/' },
            { label: 'وصفاتنا', href: '/recipes' },
            { label: 'المدن' },
          ]}
          actions={
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href="/recipes">
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
                كل الوصفات
              </Link>
            </Button>
          }
        />

        <PageBody width="default" className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <DirectorySearch
              value={query}
              onChange={setQuery}
              placeholder="ابحث عن مدينة سورية..."
              ariaLabel="البحث في المدن السورية"
              className="sm:max-w-sm"
            />

            <DirectoryResultCount>
              {filteredCities.length === 0
                ? 'لا توجد مدن مطابقة'
                : `${toWesternDigits(filteredCities.length)} مدينة`}
            </DirectoryResultCount>
          </div>

          {filteredCities.length === 0 ? (
            <DirectoryEmptyState
              icon={MapPin}
              title="لم نعثر على مدينة مطابقة"
              description="جرّب كتابة اسم المدينة بشكل آخر أو امسح مربع البحث."
              directory={
                query
                  ? {
                      isFiltered: true,
                      clear: () => setQuery(''),
                    }
                  : undefined
              }
            />
          ) : (
            <CardGrid columns={3}>
              {filteredCities.map((city) => {
                const tone = cityRarityTone(city.recipes_count);

                return (
                  <Link
                    key={city.id}
                    href={`/recipes/cities/${city.slug}`}
                    className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <article
                      className={cn(
                        'flex h-full flex-col justify-between gap-3 rounded-xl border bg-card p-4 transition-colors group-hover:border-primary/50',
                        tone.borderClass,
                      )}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="flex items-center gap-1.5 font-display text-lg font-extrabold text-foreground">
                            <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                            <span>{city.name}</span>
                          </h2>
                          <Badge variant="outline" className={cn('shrink-0 text-xs', tone.badgeClass)}>
                            {tone.label}
                          </Badge>
                        </div>

                        {city.description && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {city.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {formatRecipeCount(city.recipes_count)}
                        </span>
                        <ChevronLeft
                          className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none"
                          aria-hidden="true"
                        />
                      </div>
                    </article>
                  </Link>
                );
              })}
            </CardGrid>
          )}
        </PageBody>
      </div>
    </MainLayout>
  );
}
