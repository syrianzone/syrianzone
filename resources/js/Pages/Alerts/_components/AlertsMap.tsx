import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import type { Feature, FeatureCollection } from 'geojson';
import type maplibregl from 'maplibre-gl';
import { ExternalLink, Layers, LocateFixed, MapPin, X } from 'lucide-react';
import { MapCanvas } from '@/Components/map/MapCanvas';
import { useMap } from '@/Components/map/MapContext';
import { useMapLayer } from '@/Components/map/useMapLayer';
import {
  boundsArePoint,
  featureCollectionBounds,
  normalizeFeatureCollection,
  type Bounds,
} from '@/Components/map/geo';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { Button } from '@/Components/ui/button';
import type { EmergencyAlertSummary } from '@/Domain/alerts/types';
import { ageAlert } from '@/Domain/alerts/alertLifecycle';
import { isCurrentLifecycle, lifecycleMeta, SEVERITY_OPTIONS, severityColor, severityMeta } from '@/Domain/alerts/vocabulary';
import { formatSyrianDateTime } from '@/Lib/syrian-date';
import { useColorScheme } from '@/Lib/theme';
import { cn } from '@/Lib/utils';

const SYRIA_BOUNDS: Bounds = [
  [35.4, 32.1],
  [42.5, 37.5],
];

const SOURCE_ID = 'emergency-alerts-polygons';
const FILL_LAYER_ID = 'emergency-alerts-fill';
const STROKE_LAYER_ID = 'emergency-alerts-stroke';
const SELECTED_STROKE_LAYER_ID = 'emergency-alerts-selected-stroke';

interface AlertsMapProps {
  alerts: EmergencyAlertSummary[];
  selectedSlug?: string | null;
  onSelectAlert?: (slug: string | null) => void;
  /** Increment to force re-fitting the camera to the selected/displayed geometry. */
  fitTrigger?: number;
  /** Single-alert mode: hides selection popup and locks focus onto the single alert. */
  singleAlertMode?: boolean;
  currentOnly?: boolean;
  className?: string;
}

/** Approximate geographic bounding-box area (deg²) so smaller localized risks paint above giant nationwide polygons. */
function alertAreaEstimate(alert: EmergencyAlertSummary): number {
  if (alert.bbox && alert.bbox.length === 4) {
    const [w, s, e, n] = alert.bbox;
    const area = Math.abs(e - w) * Math.abs(n - s);
    if (Number.isFinite(area) && area > 0) return area;
  }
  return alert.is_nationwide ? 50 : 1;
}

function buildCombinedCollection(
  alerts: readonly EmergencyAlertSummary[],
  selectedSlug: string | null,
  palette: ReadonlyMap<string, { fill: string; stroke: string }>,
  currentOnly: boolean,
): FeatureCollection {
  // Paint order (bottom -> top):
  // 1. Selected alert ALWAYS last (on top)
  // 2. Larger / nationwide polygons FIRST (underneath), smaller localized zones AFTER (on top)
  // 3. Higher severity above lower severity
  const ordered = [...alerts].sort((a, b) => {
    const aSel = a.slug === selectedSlug ? 1 : 0;
    const bSel = b.slug === selectedSlug ? 1 : 0;
    if (aSel !== bSel) return aSel - bSel;

    const areaDiff = alertAreaEstimate(b) - alertAreaEstimate(a);
    if (Math.abs(areaDiff) > 0.25) return areaDiff;

    return severityMeta(a.severity).rank - severityMeta(b.severity).rank;
  });

  const features: Feature[] = [];
  const now = Date.now();
  for (const alert of ordered) {
    const normalized = normalizeFeatureCollection(alert.geojson);
    const isSelected = alert.slug === selectedSlug;
    const dimmedByOtherSelection = selectedSlug !== null && !isSelected;

    for (const feature of normalized.features) {
      const severity = severityMeta(feature.properties?.severity ?? alert.severity).key;
      const region = alert.validity_windows?.[feature.properties?.info_index];
      const lifecycle = region ? ageAlert(alert, now, [region]).lifecycle_status : alert.lifecycle_status;
      const isCurrent = isCurrentLifecycle(lifecycle);
      if (currentOnly && !isCurrent) continue;
      const colors = palette.get(severity);
      features.push({
        type: 'Feature',
        geometry: feature.geometry,
        properties: {
          ...(feature.properties ?? {}),
          alert_slug: alert.slug,
          severity,
          lifecycle_status: lifecycle,
          fill_color: colors?.fill,
          stroke_color: colors?.stroke,
          fill_opacity: isSelected
            ? isCurrent ? 0.42 : 0.24
            : dimmedByOtherSelection
              ? 0.1
              : isCurrent
                ? 0.26
                : 0.15,
          stroke_width: isSelected ? (isCurrent ? 3.2 : 2) : dimmedByOtherSelection ? 1.2 : isCurrent ? 2 : 1.4,
          is_selected: isSelected ? 1 : 0,
        },
      });
    }
  }

  return { type: 'FeatureCollection', features };
}

function AlertsPolygonLayer({
  collection,
  selectedSlug,
  onPickSlugs,
  fitBoundsTarget,
  focusKey,
}: {
  collection: FeatureCollection;
  selectedSlug: string | null;
  onPickSlugs?: (slugs: string[]) => void;
  fitBoundsTarget: Bounds | null;
  focusKey: string;
}) {
  const map = useMap();
  const lastFocus = useRef<{ map: typeof map; key: string } | null>(null);
  const collectionRef = useRef(collection);
  collectionRef.current = collection;
  const onPickRef = useRef(onPickSlugs);
  onPickRef.current = onPickSlugs;

  const attach = useCallback((m: maplibregl.Map) => {
    try {
      if (!m.getSource(SOURCE_ID)) {
        m.addSource(SOURCE_ID, {
          type: 'geojson',
          data: collectionRef.current,
        });
      }

      if (!m.getLayer(FILL_LAYER_ID)) {
        m.addLayer({
          id: FILL_LAYER_ID,
          type: 'fill',
          source: SOURCE_ID,
          paint: {
            'fill-color': ['coalesce', ['get', 'fill_color'], '#d97706'],
            'fill-opacity': ['coalesce', ['get', 'fill_opacity'], 0.25],
          },
        });
      }

      if (!m.getLayer(STROKE_LAYER_ID)) {
        m.addLayer({
          id: STROKE_LAYER_ID,
          type: 'line',
          source: SOURCE_ID,
          paint: {
            'line-color': ['coalesce', ['get', 'stroke_color'], '#92400e'],
            'line-width': ['coalesce', ['get', 'stroke_width'], 2],
            'line-opacity': 0.9,
          },
        });
      }

      if (!m.getLayer(SELECTED_STROKE_LAYER_ID)) {
        m.addLayer(
          {
            id: SELECTED_STROKE_LAYER_ID,
            type: 'line',
            source: SOURCE_ID,
            filter: ['==', ['get', 'is_selected'], 1],
            paint: {
              'line-color': '#ffffff',
              'line-width': 4.8,
              'line-opacity': 0.9,
            },
          },
          m.getLayer(STROKE_LAYER_ID) ? STROKE_LAYER_ID : undefined,
        );
      }
    } catch {
      // Map style may be transitioning or tearing down; next style.load re-attaches cleanly.
    }

    // Query EVERY overlapping polygon under the clicked pixel so buried hazards are always reachable.
    const handleMapClick = (e: maplibregl.MapMouseEvent) => {
      if (!onPickRef.current) return;
      try {
        if (!m.getLayer(FILL_LAYER_ID)) return;
        const hits = m.queryRenderedFeatures(e.point, { layers: [FILL_LAYER_ID] });
        const seen = new Set<string>();
        const slugs: string[] = [];
        for (const hit of hits) {
          const slug = hit.properties?.alert_slug;
          if (typeof slug === 'string' && slug !== '' && !seen.has(slug)) {
            seen.add(slug);
            slugs.push(slug);
          }
        }
        onPickRef.current(slugs);
      } catch {
        // map tearing down
      }
    };

    const handleMouseEnter = () => {
      if (onPickRef.current) {
        try {
          m.getCanvas().style.cursor = 'pointer';
        } catch {
          // map tearing down
        }
      }
    };

    const handleMouseLeave = () => {
      try {
        m.getCanvas().style.cursor = '';
      } catch {
        // map tearing down
      }
    };

    try {
      m.on('click', handleMapClick);
      m.on('mouseenter', FILL_LAYER_ID, handleMouseEnter);
      m.on('mouseleave', FILL_LAYER_ID, handleMouseLeave);
    } catch {
      // map tearing down
    }

    return () => {
      try {
        m.off('click', handleMapClick);
        m.off('mouseenter', FILL_LAYER_ID, handleMouseEnter);
        m.off('mouseleave', FILL_LAYER_ID, handleMouseLeave);
        if (m.getLayer(STROKE_LAYER_ID)) m.removeLayer(STROKE_LAYER_ID);
        if (m.getLayer(SELECTED_STROKE_LAYER_ID)) m.removeLayer(SELECTED_STROKE_LAYER_ID);
        if (m.getLayer(FILL_LAYER_ID)) m.removeLayer(FILL_LAYER_ID);
        if (m.getSource(SOURCE_ID)) m.removeSource(SOURCE_ID);
      } catch {
        // MapCanvas tears down the MapLibre instance before child effects clean up in React 19.
      }
    };
  }, []);

  useMapLayer(attach);

  // Push updated GeoJSON data whenever filtered alerts or selection change.
  useEffect(() => {
    try {
      const src = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
      src?.setData(collection);
    } catch {
      // Map style may not be ready yet during a theme switch.
    }
  }, [map, collection, selectedSlug]);

  // Fit bounds ONLY when explicitly triggered (e.g. "على الخريطة", "تركيز على النطاق", or singleAlertMode).
  useEffect(() => {
    if (!fitBoundsTarget || (lastFocus.current?.map === map && lastFocus.current.key === focusKey)) return;
    lastFocus.current = { map, key: focusKey };
    try {
      if (boundsArePoint(fitBoundsTarget)) {
        map.flyTo({
          center: fitBoundsTarget[0],
          zoom: 11,
          duration: 500,
        });
        return;
      }
      map.fitBounds(fitBoundsTarget, {
        padding: 44,
        maxZoom: 11,
        duration: 500,
      });
    } catch {
      // Map may be unmounting or style transitioning.
    }
  }, [map, fitBoundsTarget, focusKey]);

  return null;
}

export function AlertsMap({
  alerts,
  selectedSlug = null,
  onSelectAlert,
  fitTrigger = 0,
  singleAlertMode = false,
  currentOnly = false,
  className,
}: AlertsMapProps) {
  const [mapError, setMapError] = useState(false);
  const [stackedSlugs, setStackedSlugs] = useState<string[]>([]);
  const [localFitTrigger, setLocalFitTrigger] = useState(0);

  const alertsBySlug = useMemo(() => {
    const map = new Map<string, EmergencyAlertSummary>();
    for (const alert of alerts) map.set(alert.slug, alert);
    return map;
  }, [alerts]);

  // Clear stacked selection list if the user clicks "على الخريطة" from outside or clears selection.
  useEffect(() => {
    if (!selectedSlug) {
      setStackedSlugs([]);
    } else if (stackedSlugs.length > 0 && !stackedSlugs.includes(selectedSlug)) {
      setStackedSlugs([]);
    }
  }, [selectedSlug, stackedSlugs]);

  const handlePickSlugs = useCallback(
    (rawSlugs: string[]) => {
      if (!onSelectAlert) return;
      if (rawSlugs.length === 0) {
        setStackedSlugs([]);
        onSelectAlert(null);
        return;
      }

      // Rank stacked alerts: highest severity first, then smaller/more-specific zone first.
      const resolved = rawSlugs
        .map((slug) => alertsBySlug.get(slug))
        .filter((a): a is EmergencyAlertSummary => Boolean(a))
        .sort((a, b) => {
          const sevDiff = severityMeta(b.severity).rank - severityMeta(a.severity).rank;
          if (sevDiff !== 0) return sevDiff;
          return alertAreaEstimate(a) - alertAreaEstimate(b);
        });

      const orderedSlugs = resolved.map((a) => a.slug);
      setStackedSlugs(orderedSlugs);

      // If the user clicks the same overlapping spot again, cycle cleanly to the next buried hazard!
      if (
        orderedSlugs.length > 1 &&
        selectedSlug &&
        orderedSlugs.includes(selectedSlug)
      ) {
        const nextIdx = (orderedSlugs.indexOf(selectedSlug) + 1) % orderedSlugs.length;
        onSelectAlert(orderedSlugs[nextIdx]);
      } else {
        onSelectAlert(orderedSlugs[0] ?? null);
      }
    },
    [alertsBySlug, onSelectAlert, selectedSlug],
  );

  const overlappingAlerts = useMemo(
    () =>
      stackedSlugs
        .map((slug) => alertsBySlug.get(slug))
        .filter((a): a is EmergencyAlertSummary => Boolean(a)),
    [stackedSlugs, alertsBySlug],
  );

  const scheme = useColorScheme();
  const palette = useMemo(() => {
    const style = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
    return new Map(SEVERITY_OPTIONS.map(({ key }) => [key, {
      fill: style?.getPropertyValue(severityColor(key, 'fill')).trim() ?? '',
      stroke: style?.getPropertyValue(severityColor(key, 'stroke')).trim() ?? '',
    }]));
  // The resolved custom properties change when the document switches schemes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheme]);
  const collection = useMemo(
    () => buildCombinedCollection(alerts, selectedSlug, palette, currentOnly),
    [alerts, selectedSlug, palette, currentOnly],
  );

  const selectedAlert = useMemo(
    () => (selectedSlug ? alertsBySlug.get(selectedSlug) ?? null : null),
    [alertsBySlug, selectedSlug],
  );

  const initialBounds = useMemo<Bounds>(() => {
    if (singleAlertMode && alerts[0]?.bbox) {
      const [w, s, e, n] = alerts[0].bbox;
      return [
        [w, s],
        [e, n],
      ];
    }
    const computed = featureCollectionBounds(collection);
    return computed ?? SYRIA_BOUNDS;
  }, [singleAlertMode, alerts, collection]);

  const combinedFitTrigger = fitTrigger + localFitTrigger;

  const fitBoundsTarget = useMemo<Bounds | null>(() => {
    if (singleAlertMode) {
      if (alerts[0]?.bbox) {
        const [w, s, e, n] = alerts[0].bbox;
        return [
          [w, s],
          [e, n],
        ];
      }
      return featureCollectionBounds(collection) ?? SYRIA_BOUNDS;
    }
    if (combinedFitTrigger === 0) return null;
    if (selectedAlert?.bbox) {
      const [w, s, e, n] = selectedAlert.bbox;
      return [
        [w, s],
        [e, n],
      ];
    }
    return featureCollectionBounds(collection) ?? SYRIA_BOUNDS;
  }, [singleAlertMode, alerts, selectedAlert, collection, combinedFitTrigger]);

  const hasGeometry = collection.features.length > 0;

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-border bg-card',
        className,
      )}
    >
      <div className="relative h-[340px] sm:h-[420px] w-full">
        {mapError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
            <MapPin className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <p>تعذّر تحميل الخريطة التفاعلية في هذا المتصفح، لكن جميع النطاقات الجغرافية والتفاصيل معروضة في البطاقات.</p>
          </div>
        ) : (
          <MapCanvas
            bounds={initialBounds}
            maxBounds={[
              [32.0, 29.5],
              [45.5, 40.0],
            ]}
            minZoom={4.5}
            maxZoom={15}
            controls="bottom-left"
            onInitialLoadError={() => setMapError(true)}
            className="h-full w-full"
          >
            <AlertsPolygonLayer
              collection={collection}
              selectedSlug={selectedSlug}
              onPickSlugs={singleAlertMode ? undefined : handlePickSlugs}
              fitBoundsTarget={fitBoundsTarget}
              focusKey={singleAlertMode ? `detail:${alerts[0]?.slug}:${fitBoundsTarget?.flat().join(',')}` : `request:${combinedFitTrigger}`}
            />
          </MapCanvas>
        )}

        {/* Floating selected-alert preview card with overlapping-hazards switcher (index view only) */}
        {!singleAlertMode && selectedAlert && (
          <div
            className="absolute bottom-3 end-3 z-20 w-[calc(100%-1.5rem)] max-w-sm rounded-xl border border-border bg-background/95 p-3.5 shadow-lg backdrop-blur"
            dir="rtl"
          >
            {/* Overlapping hazards switcher when multiple polygons cover the clicked point */}
            {overlappingAlerts.length > 1 && onSelectAlert && (
              <div className="mb-2.5 border-b border-border/70 pb-2.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                  <Layers className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{overlappingAlerts.length} تحذيرات متداخلة في هذه المنطقة — اختر للعرض:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {overlappingAlerts.map((item) => {
                    const active = item.slug === selectedAlert.slug;
                    const itemSev = severityMeta(item.severity);
                    return (
                      <button
                        key={item.slug}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectAlert(item.slug)}
                        className={cn(
                          'inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                          active
                            ? 'border-primary bg-primary/15 text-foreground'
                            : 'border-border/70 bg-muted/30 text-muted-foreground hover:bg-accent hover:text-foreground',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: `var(${severityColor(itemSev.key, 'fill')})` }}
                        />
                        <span className="truncate max-w-[140px]">{item.event}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge tone={severityMeta(selectedAlert.severity).tone}>
                  {severityMeta(selectedAlert.severity).shortLabel}
                </StatusBadge>
                <StatusBadge tone={lifecycleMeta(selectedAlert.lifecycle_status).tone}>
                  {lifecycleMeta(selectedAlert.lifecycle_status).label}
                </StatusBadge>
              </div>
              <div className="flex items-center gap-1">
                {selectedAlert.bbox && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    title="تركيز الخريطة على هذا النطاق"
                    aria-label="تركيز الخريطة على هذا النطاق"
                    onClick={() => setLocalFitTrigger((n) => n + 1)}
                  >
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
                {onSelectAlert && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    aria-label="إغلاق معاينة التحذير"
                    onClick={() => {
                      setStackedSlugs([]);
                      onSelectAlert(null);
                    }}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>

            <h3 className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-foreground">
              {selectedAlert.headline}
            </h3>

            {selectedAlert.area_summary && (
              <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                {selectedAlert.area_summary}
              </p>
            )}

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs">
              <span className="text-muted-foreground tabular-nums">
                {formatSyrianDateTime(selectedAlert.sent_at)}
              </span>
              <Link
                href={`/alerts/${selectedAlert.slug}`}
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
              >
                <span>التفاصيل الكاملة</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Legend & geometry summary footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/20 px-3.5 py-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium text-foreground">مستويات الخطورة:</span>
          {SEVERITY_OPTIONS.map((sev) => (
            <span key={sev.key} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-xs border"
                style={{ backgroundColor: `var(${severityColor(sev.key, 'fill')})`, borderColor: `var(${severityColor(sev.key, 'stroke')})` }}
              />
              <span>{sev.shortLabel}</span>
            </span>
          ))}
        </div>
        <span>
          {hasGeometry
            ? `نطاقات مرسومة على الخريطة: ${collection.features.length}`
            : 'لا توجد نطاقات جغرافية مطابقة للعرض الحالي'}
        </span>
      </div>
    </div>
  );
}
