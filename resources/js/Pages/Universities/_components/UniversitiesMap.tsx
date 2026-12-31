import { useCallback, useEffect, useMemo, useRef } from 'react';
import type maplibregl from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import { RotateCcw } from 'lucide-react';
import { MapCanvas } from '@/Components/map/MapCanvas';
import { useMap } from '@/Components/map/MapContext';
import { useMapLayer } from '@/Components/map/useMapLayer';
import { useMapColors, type MapColorEntry } from '@/Components/map/mapColors';
import { useColorScheme } from '@/Lib/theme';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { SECTOR_LABELS } from '@/Domain/universities/helpers';
import type { UniversitySector } from '@/Domain/universities/types';

export interface UniversityMapPin {
    id: number;
    slug: string;
    name_ar: string;
    city_ar: string;
    sector: UniversitySector;
    lat: number;
    lng: number;
}

const SYRIA_CENTER: [number, number] = [38.35, 34.8];
const SYRIA_FIT_BOUNDS: [[number, number], [number, number]] = [
    [35.2, 32.0],
    [41.1, 37.0],
];
const SYRIA_MAX_BOUNDS: [[number, number], [number, number]] = [
    [33.8, 31.2],
    [43.8, 38.4],
];

const SECTOR_MAP_COLORS: Record<UniversitySector | 'clusterText', MapColorEntry> = {
    public: { variable: '--primary', fallback: '#3443a3' },
    private: { variable: '--chart-2', fallback: '#0d9488' },
    higher_institute: { variable: '--chart-4', fallback: '#c27803' },
    virtual: { variable: '--chart-3', fallback: '#7c3aed' },
    clusterText: { variable: '--primary-foreground', fallback: '#ffffff' },
};

const SOURCE_ID = 'universities-source';
const CLUSTER_LAYER = 'universities-clusters';
const CLUSTER_COUNT_LAYER = 'universities-cluster-count';
const PIN_HALO_LAYER = 'universities-pin-halo';
const PIN_LAYER = 'universities-pins';
const PIN_LABEL_LAYER = 'universities-pin-labels';

const LAYER_IDS = [
    PIN_LABEL_LAYER,
    PIN_LAYER,
    PIN_HALO_LAYER,
    CLUSTER_COUNT_LAYER,
    CLUSTER_LAYER,
] as const;

function hasLiveStyle(target: maplibregl.Map): boolean {
    try {
        return Boolean(target.getStyle());
    } catch {
        return false;
    }
}

/**
 * Remove the universities layers and GeoJSON source when the map style is
 * still live. React runs parent `MapCanvas` unmount cleanup (`map.remove()`)
 * before child `useMapLayer` cleanups, leaving `map.style === undefined`, so
 * calling `map.getLayer()` unguarded throws a TypeError in MapLibre.
 */
export function cleanupUniversityMapLayers(target: maplibregl.Map): void {
    if (!hasLiveStyle(target)) return;
    try {
        for (const id of LAYER_IDS) {
            if (target.getLayer(id)) target.removeLayer(id);
        }
        if (target.getSource(SOURCE_ID)) target.removeSource(SOURCE_ID);
    } catch {
        /* map or style may have been removed or reloaded already */
    }
}

function UniversityPinLayer({
    pins,
    selectedSlug,
    focus,
    resetKey,
    cluster,
    onSelectSlug,
}: {
    pins: readonly UniversityMapPin[];
    selectedSlug: string | null;
    focus: { lng: number; lat: number; zoom?: number; key: number } | null;
    resetKey: number;
    cluster: boolean;
    onSelectSlug: (slug: string) => void;
}) {
    const map = useMap();
    const colors = useMapColors(SECTOR_MAP_COLORS);
    const scheme = useColorScheme();
    const strokeColor = scheme === 'dark' ? '#0f172a' : '#ffffff';
    const labelColor = scheme === 'dark' ? '#f8fafc' : '#0f172a';
    const labelHalo = scheme === 'dark' ? '#0f172a' : '#ffffff';

    const onSelectRef = useRef(onSelectSlug);
    onSelectRef.current = onSelectSlug;

    const geojson = useMemo<FeatureCollection<Point>>(
        () => ({
            type: 'FeatureCollection',
            features: pins.map((pin) => ({
                type: 'Feature',
                id: pin.id,
                geometry: {
                    type: 'Point',
                    coordinates: [pin.lng, pin.lat],
                },
                properties: {
                    id: pin.id,
                    slug: pin.slug,
                    name_ar: pin.name_ar,
                    city_ar: pin.city_ar,
                    sector: pin.sector,
                    selected: pin.slug === selectedSlug ? 1 : 0,
                },
            })),
        }),
        [pins, selectedSlug],
    );

    const dataRef = useRef(geojson);
    dataRef.current = geojson;

    const attach = useCallback(
        (target: maplibregl.Map) => {
            if (!hasLiveStyle(target)) return;
            cleanupUniversityMapLayers(target);

            target.addSource(SOURCE_ID, {
                type: 'geojson',
                data: dataRef.current,
                cluster,
                clusterRadius: 34,
                clusterMaxZoom: 10,
                promoteId: 'id',
            });

            target.addLayer({
                id: CLUSTER_LAYER,
                type: 'circle',
                source: SOURCE_ID,
                filter: ['has', 'point_count'],
                paint: {
                    'circle-color': colors.public,
                    'circle-opacity': 0.9,
                    'circle-radius': ['step', ['get', 'point_count'], 14, 6, 17, 15, 21],
                    'circle-stroke-width': 2,
                    'circle-stroke-color': strokeColor,
                },
            });

            target.addLayer({
                id: CLUSTER_COUNT_LAYER,
                type: 'symbol',
                source: SOURCE_ID,
                filter: ['has', 'point_count'],
                layout: {
                    'text-field': '{point_count_abbreviated}',
                    'text-size': 12,
                    'text-font': ['IBM Plex Sans Arabic Bold'],
                },
                paint: {
                    'text-color': colors.clusterText,
                },
            });

            target.addLayer({
                id: PIN_HALO_LAYER,
                type: 'circle',
                source: SOURCE_ID,
                filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'selected'], 1]],
                paint: {
                    'circle-color': colors.public,
                    'circle-opacity': 0.25,
                    'circle-radius': 18,
                },
            });

            target.addLayer({
                id: PIN_LAYER,
                type: 'circle',
                source: SOURCE_ID,
                filter: ['!', ['has', 'point_count']],
                paint: {
                    'circle-color': [
                        'match',
                        ['get', 'sector'],
                        'public',
                        colors.public,
                        'private',
                        colors.private,
                        'higher_institute',
                        colors.higher_institute,
                        'virtual',
                        colors.virtual,
                        colors.public,
                    ],
                    'circle-radius': ['case', ['==', ['get', 'selected'], 1], 10, 7.5],
                    'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 3, 2],
                    'circle-stroke-color': strokeColor,
                },
            });

            target.addLayer({
                id: PIN_LABEL_LAYER,
                type: 'symbol',
                source: SOURCE_ID,
                minzoom: 9.2,
                filter: ['!', ['has', 'point_count']],
                layout: {
                    'text-field': ['get', 'name_ar'],
                    'text-size': 11,
                    'text-font': ['IBM Plex Sans Arabic Bold'],
                    'text-offset': [0, 1.35],
                    'text-anchor': 'top',
                    'text-max-width': 12,
                },
                paint: {
                    'text-color': labelColor,
                    'text-halo-color': labelHalo,
                    'text-halo-width': 1.5,
                },
            });

            const onClusterClick = (e: maplibregl.MapLayerMouseEvent) => {
                const feature = e.features?.[0];
                if (!feature || feature.geometry.type !== 'Point') return;
                const clusterId = Number(feature.properties?.cluster_id);
                const coords = feature.geometry.coordinates as [number, number];
                const src = target.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
                if (!src || Number.isNaN(clusterId)) return;
                void src.getClusterExpansionZoom(clusterId).then((zoom) => {
                    if (!hasLiveStyle(target)) return;
                    target.easeTo({ center: coords, zoom: Math.min(zoom + 0.5, 14), duration: 450 });
                });
            };

            const onPinClick = (e: maplibregl.MapLayerMouseEvent) => {
                const feature = e.features?.[0];
                const slug = feature?.properties?.slug;
                if (typeof slug === 'string' && slug !== '') {
                    onSelectRef.current(slug);
                }
            };

            const setPointer = () => {
                target.getCanvas().style.cursor = 'pointer';
            };
            const clearPointer = () => {
                target.getCanvas().style.cursor = '';
            };

            target.on('click', CLUSTER_LAYER, onClusterClick);
            target.on('click', PIN_LAYER, onPinClick);
            target.on('mouseenter', CLUSTER_LAYER, setPointer);
            target.on('mouseleave', CLUSTER_LAYER, clearPointer);
            target.on('mouseenter', PIN_LAYER, setPointer);
            target.on('mouseleave', PIN_LAYER, clearPointer);

            return () => {
                target.off('click', CLUSTER_LAYER, onClusterClick);
                target.off('click', PIN_LAYER, onPinClick);
                target.off('mouseenter', CLUSTER_LAYER, setPointer);
                target.off('mouseleave', CLUSTER_LAYER, clearPointer);
                target.off('mouseenter', PIN_LAYER, setPointer);
                target.off('mouseleave', PIN_LAYER, clearPointer);
                cleanupUniversityMapLayers(target);
            };
        },
        [cluster, colors, labelColor, labelHalo, strokeColor],
    );

    useMapLayer(attach);

    useEffect(() => {
        if (!map || !hasLiveStyle(map)) return;
        try {
            const src = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
            src?.setData(geojson);
        } catch {
            /* map or style may be reloading */
        }
    }, [map, geojson]);

    useEffect(() => {
        if (!map || !focus || !hasLiveStyle(map)) return;
        map.flyTo({
            center: [focus.lng, focus.lat],
            zoom: focus.zoom ?? 12.5,
            duration: 600,
        });
    }, [map, focus]);

    useEffect(() => {
        if (!map || resetKey === 0 || !hasLiveStyle(map)) return;
        map.fitBounds(SYRIA_FIT_BOUNDS, { padding: 36, duration: 500 });
    }, [map, resetKey]);

    return null;
}

export function UniversitiesMap({
    pins,
    selectedSlug,
    focus,
    resetKey = 0,
    initialCenter,
    initialZoom,
    cluster = true,
    showLegend = true,
    onResetView,
    onSelectSlug,
    className,
}: {
    pins: readonly UniversityMapPin[];
    selectedSlug: string | null;
    focus: { lng: number; lat: number; zoom?: number; key: number } | null;
    resetKey?: number;
    initialCenter?: [number, number];
    initialZoom?: number;
    cluster?: boolean;
    showLegend?: boolean;
    onResetView?: () => void;
    onSelectSlug: (slug: string) => void;
    className?: string;
}) {
    const legendItems: Array<{ sector: UniversitySector; dotClass: string }> = [
        { sector: 'public', dotClass: 'bg-primary' },
        { sector: 'private', dotClass: 'bg-chart-2' },
        { sector: 'higher_institute', dotClass: 'bg-chart-4' },
        { sector: 'virtual', dotClass: 'bg-chart-3' },
    ];

    return (
        <div
            className={cn(
                'relative overflow-hidden rounded-2xl border border-border bg-muted/30',
                className,
            )}
            role="region"
            aria-label="خريطة الجامعات السورية التفاعلية"
        >
            <MapCanvas
                center={initialCenter ?? SYRIA_CENTER}
                zoom={initialZoom ?? 6.2}
                bounds={initialCenter ? undefined : SYRIA_FIT_BOUNDS}
                maxBounds={SYRIA_MAX_BOUNDS}
                minZoom={5.5}
                maxZoom={17}
                controls="bottom-left"
                className="h-full w-full"
            >
                <UniversityPinLayer
                    pins={pins}
                    selectedSlug={selectedSlug}
                    focus={focus}
                    resetKey={resetKey}
                    cluster={cluster}
                    onSelectSlug={onSelectSlug}
                />
            </MapCanvas>

            {onResetView && (
                <div className="pointer-events-none absolute top-3 end-3 z-10">
                    <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={onResetView}
                        className="pointer-events-auto h-8 gap-1.5 border border-border/80 bg-background/90 px-2.5 text-xs shadow-sm backdrop-blur"
                    >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>كامل سوريا</span>
                    </Button>
                </div>
            )}

            {showLegend && (
                <div
                    role="group"
                    aria-label="مفتاح ألوان الخريطة"
                    className="pointer-events-none absolute bottom-3 start-3 z-10 hidden flex-wrap items-center gap-3 rounded-xl border border-border/80 bg-background/90 px-3 py-1.5 text-[11px] font-medium text-foreground shadow-sm backdrop-blur sm:flex"
                >
                    {legendItems.map(({ sector, dotClass }) => (
                        <span key={sector} className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-full', dotClass)} />
                            <span>{SECTOR_LABELS[sector]}</span>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}
