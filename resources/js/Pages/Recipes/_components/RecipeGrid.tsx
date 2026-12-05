import React from 'react';
import { UtensilsCrossed } from 'lucide-react';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import type { RecipeSummary } from '@/Domain/recipes/types';
import { cn } from '@/Lib/utils';
import RecipeCard from './RecipeCard';

export interface RecipeGridProps {
  recipes: readonly RecipeSummary[];
  showStatus?: boolean;
  renderAction?: (recipe: RecipeSummary) => React.ReactNode;
  onTagClick?: (tagSlug: string) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  isFiltered?: boolean;
  onClearFilters?: () => void;
  className?: string;
}

export default function RecipeGrid({
  recipes,
  showStatus = false,
  renderAction,
  onTagClick,
  emptyTitle = 'لا توجد وصفات مطابقة',
  emptyDescription = 'جرّب تعديل كلمات البحث أو إزالة بعض عوامل التصفية للعثور على وصفات سورية أخرى.',
  isFiltered = false,
  onClearFilters,
  className,
}: RecipeGridProps) {
  if (recipes.length === 0) {
    return (
      <DirectoryEmptyState
        icon={UtensilsCrossed}
        title={emptyTitle}
        description={emptyDescription}
        directory={
          isFiltered && onClearFilters
            ? { isFiltered: true, clear: onClearFilters }
            : undefined
        }
      />
    );
  }

  return (
    <div className={cn('grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {recipes.map((recipe) => (
        <RecipeCard
          key={recipe.id}
          recipe={recipe}
          showStatus={showStatus}
          action={renderAction ? renderAction(recipe) : undefined}
          onTagClick={onTagClick}
        />
      ))}
    </div>
  );
}
