import { RotateCcw } from 'lucide-react';
import { DirectoryFacetFilter } from '@/Components/directory/DirectoryFacetFilter';
import DirectoryFilterChips from '@/Components/directory/DirectoryFilterChips';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import type { DirectoryFacetOption } from '@/Components/directory/useDirectory';
import { Button } from '@/Components/ui/button';
import { isDisplayableCity, RECIPE_DIFFICULTIES } from '@/Domain/recipes/formatters';
import type {
  RecipeBrowseFilters,
  RecipeCity,
  RecipeDifficulty,
  RecipeSortOption,
  RecipeTag,
} from '@/Domain/recipes/types';
import { cn } from '@/Lib/utils';

export interface RecipeFiltersProps {
  filters: RecipeBrowseFilters;
  cities: readonly RecipeCity[];
  tags: readonly RecipeTag[];
  difficulties?: readonly RecipeDifficulty[];
  onChange: (next: RecipeBrowseFilters) => void;
  onClear?: () => void;
  hideCityFilter?: boolean;
  className?: string;
}

const SORT_OPTIONS: readonly DirectoryFacetOption[] = [
  { value: 'latest', label: 'الأحدث' },
  { value: 'oldest', label: 'الأقدم' },
  { value: 'name', label: 'أبجدياً' },
];

export default function RecipeFilters({
  filters,
  cities,
  tags,
  difficulties = RECIPE_DIFFICULTIES,
  onChange,
  onClear,
  hideCityFilter = false,
  className,
}: RecipeFiltersProps) {
  const cityOptions: DirectoryFacetOption[] = cities
    .filter((city) => isDisplayableCity(city))
    .map((city) => ({ value: city.slug, label: city.name }));

  const difficultyOptions: DirectoryFacetOption[] = difficulties.map((diff) => ({
    value: diff,
    label: diff,
  }));

  const tagOptions: DirectoryFacetOption[] = tags.map((tag) => ({
    value: tag.slug,
    label: tag.name,
  }));

  const hasActiveFilters = Boolean(
    filters.q ||
      (!hideCityFilter && filters.city) ||
      filters.tag ||
      filters.difficulty ||
      filters.ingredient ||
      (filters.sort && filters.sort !== 'latest'),
  );

  const handleClear = () => {
    if (onClear) {
      onClear();
      return;
    }
    onChange({
      ...(hideCityFilter && filters.city ? { city: filters.city } : {}),
      page: 1,
    });
  };

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <DirectorySearch
          value={filters.q ?? ''}
          onChange={(q) => onChange({ ...filters, q: q || undefined, page: 1 })}
          placeholder="ابحث عن وصفة، مكوّن، أو مدينة سورية..."
          ariaLabel="البحث في الوصفات"
          className="flex-1"
        />

        <div className="flex flex-wrap items-center gap-2">
          {!hideCityFilter && cityOptions.length > 0 && (
            <DirectoryFacetFilter
              label="المدينة"
              options={cityOptions}
              value={filters.city ? [filters.city] : []}
              onChange={(next) => onChange({ ...filters, city: next[0] || undefined, page: 1 })}
            />
          )}

          <DirectoryFacetFilter
            label="الصعوبة"
            options={difficultyOptions}
            value={filters.difficulty ? [filters.difficulty] : []}
            onChange={(next) =>
              onChange({
                ...filters,
                difficulty: (next[0] as RecipeDifficulty | undefined) || undefined,
                page: 1,
              })
            }
          />

          <DirectoryFacetFilter
            label="الترتيب"
            options={SORT_OPTIONS}
            value={filters.sort ? [filters.sort] : ['latest']}
            onChange={(next) =>
              onChange({
                ...filters,
                sort: (next[0] as RecipeSortOption | undefined) ?? 'latest',
                page: 1,
              })
            }
          />

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="h-9 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              مسح التصفية
            </Button>
          )}
        </div>
      </div>

      {tagOptions.length > 0 && (
        <DirectoryFilterChips
          label="الوسوم"
          options={tagOptions}
          value={filters.tag ? [filters.tag] : []}
          onChange={(next) => onChange({ ...filters, tag: next[0] || undefined, page: 1 })}
          allLabel="كل الوسوم"
          scrollable
        />
      )}
    </div>
  );
}
