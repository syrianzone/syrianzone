import { MapPin } from 'lucide-react';
import { WidgetList } from '../../_components/WidgetList';
import { WidgetShell } from '../../_components/WidgetShell';
import { useGeo } from '../../_components/GeoProvider';
import { useWidgetQuery } from '../../_lib/query';
import { sources } from '../../_lib/sources';
import { CATEGORY_LABELS } from '@/Domain/places/categories';
import type { WidgetProps } from '../../_lib/types';
import { placesNearbyWidget, type PlacesNearbyConfig } from './index';

// BoardTile guarantees a granted fix before this mounts, so coords are present.
export default function PlacesNearbyView({ config }: WidgetProps<PlacesNearbyConfig>) {
  const { coords } = useGeo();
  const radius = Math.min(Math.max(Number(config.radius_km) || 10, 1), 25);

  const query = useWidgetQuery(
    placesNearbyWidget,
    [coords?.lat, coords?.lng, radius],
    () => sources.nearby({ lat: coords!.lat, lng: coords!.lng, radius_km: radius }),
  );

  const places = query.data?.places ?? [];

  return (
    <WidgetShell
      title="أماكن قريبة"
      icon={MapPin}
      loading={query.isPending}
      refreshing={query.isFetching && !query.isPending}
      error={query.isError ? 'تعذر تحميل الأماكن' : null}
      onRetry={() => query.refetch()}
      empty={!query.isPending && !query.isError && places.length === 0}
      emptyText="لا توجد أماكن ضمن هذا النطاق"
    >
      <WidgetList>
        {places.map((p) => (
          <li key={p.id}>
            <a href={`/mishwar?place=${p.id}`} className="flex items-center gap-2 px-3 py-2 hover:bg-accent/50">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm text-foreground">{p.name}</p>
                <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[p.category]}</p>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {p.distance_m < 1000 ? `${Math.round(p.distance_m)} م` : `${(p.distance_m / 1000).toFixed(1)} كم`}
              </span>
            </a>
          </li>
        ))}
      </WidgetList>
    </WidgetShell>
  );
}
