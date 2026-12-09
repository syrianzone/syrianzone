import React from 'react';
import { Link } from '@inertiajs/react';
import { Clock, MapPin, Users, UtensilsCrossed } from 'lucide-react';
import { Badge, badgeVariants } from '@/Components/ui/badge';
import { Card, CardContent } from '@/Components/ui/card';
import {
  formatTimeNeeded,
  getDifficultyMeta,
  isDisplayableCity,
  RECIPE_STATUS_META,
  toWesternDigits,
} from '@/Domain/recipes/formatters';
import type { RecipeSummary } from '@/Domain/recipes/types';
import { cn } from '@/Lib/utils';

export interface RecipeCardProps {
  recipe: RecipeSummary;
  showStatus?: boolean;
  action?: React.ReactNode;
  onTagClick?: (tagSlug: string) => void;
  className?: string;
}

export default function RecipeCard({
  recipe,
  showStatus = false,
  action,
  onTagClick,
  className,
}: RecipeCardProps) {
  const imageSrc = recipe.image_thumb_url || recipe.image_url;
  const timeText = formatTimeNeeded(recipe.time_needed);
  const difficultyMeta = getDifficultyMeta(recipe.difficulty);
  const statusMeta = RECIPE_STATUS_META[recipe.status];
  const showCity = isDisplayableCity(recipe.city);
  const visibleTags = recipe.tags.slice(0, 3);

  return (
    <Card
      className={cn(
        'group relative flex h-full flex-col overflow-hidden transition-colors hover:border-primary/40',
        className,
      )}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        <Link
          href={recipe.url}
          aria-label={`عرض وصفة ${recipe.name}`}
          className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          {imageSrc ? (
            <img
              src={imageSrc}
              alt={recipe.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground/45">
              <UtensilsCrossed className="h-10 w-10" aria-hidden="true" />
            </div>
          )}
        </Link>

        {showStatus && (
          <div className="pointer-events-none absolute start-2.5 top-2.5 flex flex-wrap gap-1.5">
            <Badge variant={statusMeta.variant} className="shadow-xs">
              {statusMeta.label}
            </Badge>
            {recipe.needs_reapproval && (
              <Badge variant="warning" className="shadow-xs">
                تعديل قيد المراجعة
              </Badge>
            )}
          </div>
        )}

        {action && (
          <div className="absolute end-2.5 top-2.5 z-10">{action}</div>
        )}
      </div>

      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {showCity && recipe.city && (
            <Badge variant="outline" className="gap-1 text-xs font-medium">
              <MapPin className="h-3 w-3 text-primary" aria-hidden="true" />
              {recipe.city.name}
            </Badge>
          )}
          <Badge variant={difficultyMeta.variant} className="text-xs">
            {difficultyMeta.label}
          </Badge>
        </div>

        <div className="space-y-1.5">
          <h3 className="line-clamp-2 text-base font-bold leading-snug text-foreground">
            <Link
              href={recipe.url}
              className="rounded-sm transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {recipe.name}
            </Link>
          </h3>
          {recipe.description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {recipe.description}
            </p>
          )}
        </div>

        {(timeText || recipe.servings) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {timeText && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                <span>{timeText}</span>
              </span>
            )}
            {recipe.servings && (
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                <span>{toWesternDigits(recipe.servings)}</span>
              </span>
            )}
          </div>
        )}

        {visibleTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {visibleTags.map((tag) =>
              onTagClick ? (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => onTagClick(tag.slug)}
                  className={cn(
                    badgeVariants({ variant: 'secondary' }),
                    'cursor-pointer text-[11px] font-medium hover:bg-secondary/80',
                  )}
                >
                  {tag.name}
                </button>
              ) : (
                <Badge key={tag.id} variant="secondary" className="text-[11px] font-medium">
                  {tag.name}
                </Badge>
              ),
            )}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
          {!recipe.is_anonymous && recipe.author_id ? (
            <Link
              href={`/recipes/authors/${recipe.author_id}`}
              className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground/90 transition-colors hover:text-primary"
            >
              <AuthorAvatar name={recipe.author_name} avatarUrl={recipe.author_avatar_url} />
              <span className="truncate">{recipe.author_name}</span>
            </Link>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-2 font-medium text-muted-foreground">
              <AuthorAvatar name={recipe.author_name} avatarUrl={null} />
              <span className="truncate">{recipe.author_name}</span>
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function AuthorAvatar({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt=""
        aria-hidden="true"
        className="h-6 w-6 shrink-0 rounded-full border border-border object-cover"
      />
    );
  }

  const initial = name.trim().charAt(0) || 'و';
  return (
    <span
      aria-hidden="true"
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-secondary-foreground"
    >
      {initial}
    </span>
  );
}
