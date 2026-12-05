import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/Components/ui/button';
import { MapCanvas } from '@/Components/map/MapCanvas';
import { MAP_COLOR_TOKENS, useMapColors } from '@/Components/map/mapColors';
import { useMapLayer, type MapLayerAttach } from '@/Components/map/useMapLayer';
import { KAABA, type Coordinates } from '@/Domain/qibla/bearing';
import { qiblaRoute } from '@/Domain/qibla/route';
import type { FeatureCollection, MultiLineString, Point } from 'geojson';
import KaabaIcon from './KaabaIcon';

const COLORS = {
  route: MAP_COLOR_TOKENS.primary,
  halo: { variable: '--background', fallback: '#ffffff' },
  ink: { variable: '--foreground', fallback: '#18181b' },
  gold: { variable: '--warning', fallback: '#b47409' },
};
const SOURCE = 'qibla-route';
const CASING_LAYER = 'qibla-route-casing';
const START_HALO_LAYER = 'qibla-start-halo';
const KAABA_HALO_LAYER = 'qibla-kaaba-halo';
const START_POINT_LAYER = 'qibla-start-point';
const KAABA_ICON_LAYER = 'qibla-kaaba-icon';
const KAABA_IMAGE = 'qibla-kaaba-badge';
const formatDistance = new Intl.NumberFormat('ar-SY-u-nu-latn', { maximumFractionDigits: 0 });
const formatShortDistance = new Intl.NumberFormat('ar-SY-u-nu-latn', { maximumFractionDigits: 1 });

function kaabaBadgeSvg(colors: { route: string; halo: string; ink: string; gold: string }, isDark: boolean): string {
  const cubeFill = isDark ? colors.halo : colors.ink;
  const cubeStroke = isDark ? colors.ink : colors.halo;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="-26 -26 52 52">
    <circle r="23" fill="${colors.route}" stroke="${colors.halo}" stroke-width="2.5"/>
    <g stroke-linejoin="round">
      <path d="M-14-7-3-13l17 6V8L3 14l-17-6Z" fill="${cubeFill}" stroke="${cubeStroke}" stroke-opacity="0.8" stroke-width="1"/>
      <path d="m-14-7 11-6 17 6L3-1Z" fill="${cubeStroke}" fill-opacity="0.2"/>
      <path d="M3-1v14.5" stroke="${cubeStroke}" stroke-opacity="0.3" stroke-width="0.8"/>
      <path d="M-13.5-4.2 3 1.6l10.5-5.8v2.8L3 4.4l-16.5-5.8ZM-10 3.6l5.5 1.9v4.6L-10 8.2Z" fill="${colors.gold}"/>
    </g>
  </svg>`;
}

function QiblaLayer({ data }: { data: FeatureCollection<MultiLineString | Point> }) {
  const colors = useMapColors(COLORS);
  const attach = useCallback<MapLayerAttach>((map) => {
    let cancelled = false;
    const isDark = document.documentElement.dataset.scheme === 'dark';

    map.addSource(SOURCE, { type: 'geojson', data });
    map.addLayer({
      id: CASING_LAYER, type: 'line', source: SOURCE,
      filter: ['==', '$type', 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': colors.route, 'line-width': 8, 'line-opacity': 0.2 },
    });
    map.addLayer({
      id: SOURCE, type: 'line', source: SOURCE,
      filter: ['==', '$type', 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': colors.route, 'line-width': 3.5 },
    });
    map.addLayer({
      id: START_HALO_LAYER, type: 'circle', source: SOURCE,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'endpoint'], 'start']],
      paint: { 'circle-radius': 13, 'circle-color': colors.route, 'circle-opacity': 0.22 },
    });
    map.addLayer({
      id: START_POINT_LAYER, type: 'circle', source: SOURCE,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'endpoint'], 'start']],
      paint: {
        'circle-radius': 6,
        'circle-color': colors.route,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': colors.halo,
      },
    });
    map.addLayer({
      id: KAABA_HALO_LAYER, type: 'circle', source: SOURCE,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'endpoint'], 'kaaba']],
      paint: { 'circle-radius': 20, 'circle-color': colors.gold, 'circle-opacity': 0.24 },
    });

    const image = new Image(56, 56);
    image.onload = () => {
      if (cancelled || !map.getStyle()) return;
      if (map.hasImage(KAABA_IMAGE)) map.removeImage(KAABA_IMAGE);
      map.addImage(KAABA_IMAGE, image, { pixelRatio: 2 });
      if (!map.getLayer(KAABA_ICON_LAYER)) {
        map.addLayer({
          id: KAABA_ICON_LAYER, type: 'symbol', source: SOURCE,
          filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'endpoint'], 'kaaba']],
          layout: { 'icon-image': KAABA_IMAGE, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        });
      }
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(kaabaBadgeSvg(colors, isDark))}`;

    return () => {
      cancelled = true;
      if (!map.getStyle()) return;
      for (const layer of [KAABA_ICON_LAYER, KAABA_HALO_LAYER, START_POINT_LAYER, START_HALO_LAYER, SOURCE, CASING_LAYER]) {
        if (map.getLayer(layer)) map.removeLayer(layer);
      }
      if (map.hasImage(KAABA_IMAGE)) map.removeImage(KAABA_IMAGE);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [data, colors]);
  useMapLayer(attach);
  return null;
}

export default function QiblaMap({
  position,
  distanceKm,
  onClose,
}: {
  position: Coordinates;
  distanceKm?: number;
  onClose?: () => void;
}) {
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const route = useMemo(() => qiblaRoute(position), [position]);
  const data = useMemo<FeatureCollection<MultiLineString | Point>>(() => ({
    type: 'FeatureCollection',
    features: route ? [
      { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: route.lines } },
      ...([['start', position], ['kaaba', KAABA]] as const).map(([endpoint, point]) => ({
        type: 'Feature' as const,
        properties: { endpoint },
        geometry: { type: 'Point' as const, coordinates: [point.lng, point.lat] },
      })),
    ] : [],
  }), [position, route]);

  if (!route) return null;
  const distanceLabel = distanceKm !== undefined
    ? `${distanceKm >= 10 ? formatDistance.format(Math.round(distanceKm)) : formatShortDistance.format(distanceKm)} كم`
    : null;

  if (loadFailed) {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-10 text-center"
      >
        <p className="text-sm text-muted-foreground">
          تعذّر تحميل الخريطة. تحقّق من الاتصال بالإنترنت أو أعد المحاولة.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setLoadFailed(false);
              setRetryKey((k) => k + 1);
            }}
          >
            إعادة المحاولة
          </Button>
          {onClose && (
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              العودة إلى البوصلة
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <figure dir="ltr">
      <MapCanvas
        key={retryKey}
        bounds={route.bounds}
        maxZoom={9}
        onInitialLoadError={() => setLoadFailed(true)}
        className="h-80 overflow-hidden rounded-xl border border-border bg-muted shadow-sm sm:h-96"
      >
        <QiblaLayer data={data} />
      </MapCanvas>
      <figcaption dir="rtl" className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:text-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-primary ring-4 ring-primary/20" />
            موقعك
          </span>
          <span className="flex items-center gap-2">
            <svg viewBox="-24 -24 48 48" aria-hidden="true" className="size-5 shrink-0">
              <circle r="23" className="fill-primary" />
              <KaabaIcon />
            </svg>
            الكعبة المشرفة
          </span>
        </div>
        {distanceLabel && (
          <span className="font-medium text-foreground tabular-nums">
            المسافة: {distanceLabel}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
