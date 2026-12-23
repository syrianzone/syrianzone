import { useState } from 'react';
import { Link } from '@inertiajs/react';
import { ChefHat, Clock, MapPin } from 'lucide-react';
import { WidgetShell } from '../../_components/WidgetShell';
import { useWidgetQuery } from '../../_lib/query';
import { sources } from '../../_lib/sources';
import type { WidgetProps } from '../../_lib/types';
import { recipeWidget } from './index';

export default function RecipeView({ rows }: WidgetProps) {
  const query = useWidgetQuery(recipeWidget, 'today', () => sources.recipeOfTheDay());
  const recipe = query.data;

  // a dead image on the sibling app must cost us the thumbnail, not the tile
  const [imageBroken, setImageBroken] = useState(false);
  const showImage = Boolean(recipe?.image_url) && !imageBroken;

  const firstTime = recipe?.time_needed?.[0];

  return (
    <WidgetShell
      title="وصفة اليوم"
      icon={ChefHat}
      loading={query.isPending}
      refreshing={query.isFetching && !query.isPending}
      error={query.isError ? 'تعذر تحميل وصفة اليوم' : null}
      onRetry={() => query.refetch()}
      empty={!query.isPending && !query.isError && !recipe}
      emptyText="لا توجد وصفة اليوم"
    >
      {recipe && (
        <Link
          href={recipe.url}
          dir="rtl"
          className={`flex h-full p-3 hover:bg-accent/50 ${rows > 2 ? 'flex-col gap-2' : 'items-center gap-3'}`}
        >
          {showImage && (
            // the box takes the height the text leaves, whatever the photo's own size
            <div className={`relative overflow-hidden rounded-lg ${rows > 2 ? 'min-h-20 flex-1' : 'aspect-square h-24 shrink-0'}`}>
              <img
                src={recipe.image_url ?? undefined}
                alt=""
                loading="lazy"
                onError={() => setImageBroken(true)}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          )}

          <div className={rows > 2 ? 'shrink-0' : 'min-w-0 flex-1'}>
            <p className={`text-sm font-semibold text-foreground ${rows > 2 ? '' : 'line-clamp-2'}`}>{recipe.name}</p>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {recipe.city && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {recipe.city}
                </span>
              )}
              {firstTime && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {firstTime.value}
                </span>
              )}
              {recipe.difficulty && <span>{recipe.difficulty}</span>}
            </div>

            {rows > 2 && recipe.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {recipe.tags.slice(0, 3).map((tag) => (
                  <span key={tag} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Link>
      )}
    </WidgetShell>
  );
}
