import React, { useEffect, useMemo, useState } from 'react';
import type { FeatureCollection, Geometry } from 'geojson';
import {
    ALT_NETWORK_LABELS,
    BORDER_CROSSINGS,
    CITIES,
    FIBER_SEGMENTS,
    GOVERNORATE_LABEL_OFFSETS,
    GOVERNORATE_STATUS,
    ITU_SEGMENTS,
    NODES,
    SEA_POLYGON,
    SERVICE_STATUS_META,
    SILKLINK_CORRIDORS,
    SILKLINK_NODES,
    STARLINK_POINTS,
    SUBSEA_CABLES,
    TOWNS,
    TOWN_LABEL_BELOW,
    type NodeId,
    type ServiceStatusKey,
} from '@/Domain/telecomMap/data';
import {
    PCODE_TO_ISO,
    SYRIA_ADMIN1_GEOJSON_URL,
    buildPolygonPath,
    buildPolylinePath,
    computeCentroid,
    computeZoneViewBox,
    extractGeoRings,
    pointInBounds,
    polygonIntersectsBounds,
    projectPoint,
    type GovernoratePolygon,
} from '@/Domain/telecomMap/projection';

export interface TelecomLayersState {
    status: boolean;
    bb: boolean;
    itu: boolean;
    sl: boolean;
    routes: boolean;
    star: boolean;
    towns: boolean;
    alt: boolean;
    labels: boolean;
}

export type MapSelection =
    | { kind: 'gov'; iso: string }
    | { kind: 'seg'; id: string }
    | { kind: 'star'; id: string };

interface TelecomSvgMapProps {
    layers: TelecomLayersState;
    zoneBounds: readonly [number, number, number, number] | null;
    selection: MapSelection;
    onSelect: (selection: MapSelection) => void;
}

function handleSvgKeyActivate(e: React.KeyboardEvent, action: () => void) {
    if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        action();
    }
}

function nodePathD(ids: readonly NodeId[]): string {
    return buildPolylinePath(ids.map((id) => [NODES[id][0], NODES[id][1]] as [number, number]));
}

interface Admin1Properties {
    ADM1_PCODE?: string;
    ADM1_AR?: string;
    ADM1_EN?: string;
    center_lon?: number;
    center_lat?: number;
}

let cachedGovernorates: GovernoratePolygon[] | null = null;
let cachedGovernoratesPromise: Promise<GovernoratePolygon[]> | null = null;

function loadSyriaGovernorates(): Promise<GovernoratePolygon[]> {
    if (cachedGovernorates) return Promise.resolve(cachedGovernorates);
    if (cachedGovernoratesPromise) return cachedGovernoratesPromise;

    cachedGovernoratesPromise = fetch(SYRIA_ADMIN1_GEOJSON_URL)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((fc: FeatureCollection<Geometry, Admin1Properties>) => {
            const parsed: GovernoratePolygon[] = [];
            for (const feature of fc.features) {
                const props = feature.properties ?? {};
                const iso = props.ADM1_PCODE ? PCODE_TO_ISO[props.ADM1_PCODE] : undefined;
                if (!iso || !feature.geometry) continue;
                const rings = extractGeoRings(feature.geometry);
                const center: [number, number] =
                    typeof props.center_lon === 'number' && typeof props.center_lat === 'number'
                        ? [props.center_lon, props.center_lat]
                        : computeCentroid(rings);
                parsed.push({
                    iso,
                    ar: props.ADM1_AR ?? GOVERNORATE_STATUS[iso]?.ar ?? iso,
                    en: props.ADM1_EN ?? iso,
                    rings,
                    center,
                });
            }
            // Paint Damascus (SY-DI) last so the enclave sits on top of Rif Dimashq (SY-RD)
            parsed.sort((a, b) => (a.iso === 'SY-DI' ? 1 : b.iso === 'SY-DI' ? -1 : 0));
            cachedGovernorates = parsed;
            return parsed;
        })
        .catch((err) => {
            cachedGovernoratesPromise = null;
            throw err;
        });

    return cachedGovernoratesPromise;
}

export const TelecomSvgMap = React.memo(function TelecomSvgMap({
    layers,
    zoneBounds,
    selection,
    onSelect,
}: TelecomSvgMapProps) {
    const [governorates, setGovernorates] = useState<GovernoratePolygon[]>(
        () => cachedGovernorates ?? [],
    );

    useEffect(() => {
        if (cachedGovernorates) return;
        let cancelled = false;
        loadSyriaGovernorates()
            .then((parsed) => {
                if (!cancelled) setGovernorates(parsed);
            })
            .catch(() => {
                // Unavailable in non-browser SSR
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const { viewBox, zoomFactor } = useMemo(() => computeZoneViewBox(zoneBounds), [zoneBounds]);
    const isZoomed = zoomFactor > 1.05;

    const seaPathD = useMemo(
        () => `${buildPolylinePath(SEA_POLYGON)}Z`,
        [],
    );

    const govPolygons = useMemo(
        () =>
            governorates.map((geo) => ({
                geo,
                d: buildPolygonPath(geo.rings),
                centroid: geo.center,
            })),
        [governorates],
    );

    const seaLabelPos = useMemo(() => projectPoint(35.1, 34.2), []);
    const tartusLandingPos = useMemo(() => projectPoint(35.89, 34.89), []);

    const labelScale = 1 / zoomFactor;

    return (
        <svg
            viewBox={viewBox}
            role="region"
            aria-label="خريطة محافظات سوريا حسب حالة خدمة الاتصالات والبنية التحتية"
            className="block h-auto w-full touch-manipulation select-none"
        >
            {/* Mediterranean sea backdrop */}
            <path d={seaPathD} fill="hsl(var(--info) / 0.14)" />
            <text
                x={seaLabelPos[0].toFixed(0)}
                y={seaLabelPos[1].toFixed(0)}
                textAnchor="middle"
                fill="hsl(var(--muted-foreground))"
                fontSize={12.5 * labelScale}
                fontWeight={500}
                style={{ pointerEvents: 'none' }}
            >
                البحر المتوسط
            </text>

            {/* Governorate polygons */}
            {govPolygons.map(({ geo, d }) => {
                const info = GOVERNORATE_STATUS[geo.iso];
                const statusKey: ServiceStatusKey = info?.status ?? 's0';
                const fill = layers.status
                    ? SERVICE_STATUS_META[statusKey].fill
                    : SERVICE_STATUS_META.s0.fill;
                const isSelected = selection.kind === 'gov' && selection.iso === geo.iso;
                const inView = polygonIntersectsBounds(geo.rings, zoneBounds);

                return (
                    <path
                        key={geo.iso}
                        d={d}
                        fill={fill}
                        stroke={isSelected ? 'hsl(var(--foreground))' : 'hsl(var(--card))'}
                        strokeWidth={isSelected ? 2.4 * labelScale : 1.1 * labelScale}
                        tabIndex={inView ? 0 : -1}
                        role="button"
                        aria-pressed={isSelected}
                        aria-label={info?.ar ?? geo.ar}
                        className="cursor-pointer transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        onClick={() => onSelect({ kind: 'gov', iso: geo.iso })}
                        onKeyDown={(e) =>
                            handleSvgKeyActivate(e, () => onSelect({ kind: 'gov', iso: geo.iso }))
                        }
                    />
                );
            })}

            {/* Alternative networks callout pills */}
            {layers.alt &&
                ALT_NETWORK_LABELS.map(([lon, lat, label], idx) => {
                    const [x, y] = projectPoint(lon, lat);
                    return (
                        <g key={idx} style={{ pointerEvents: 'none' }}>
                            <rect
                                x={(x - 34 * labelScale).toFixed(1)}
                                y={(y - 10 * labelScale).toFixed(1)}
                                width={(68 * labelScale).toFixed(1)}
                                height={(20 * labelScale).toFixed(1)}
                                rx={(10 * labelScale).toFixed(1)}
                                fill="hsl(var(--card))"
                                stroke="hsl(var(--foreground))"
                                strokeWidth={1 * labelScale}
                            />
                            <text
                                x={x.toFixed(1)}
                                y={(y + 3.5 * labelScale).toFixed(1)}
                                textAnchor="middle"
                                fontSize={11 * labelScale}
                                fill="hsl(var(--foreground))"
                            >
                                {label}
                            </text>
                        </g>
                    );
                })}

            {/* SilkLink schematic corridors */}
            {layers.sl &&
                SILKLINK_CORRIDORS.map((corridor, idx) => (
                    <path
                        key={idx}
                        d={nodePathD(corridor)}
                        fill="none"
                        stroke="hsl(var(--warning))"
                        strokeOpacity={0.42}
                        strokeWidth={11}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                        style={{ pointerEvents: 'none' }}
                    />
                ))}

            {/* Submarine cables */}
            {layers.routes &&
                SUBSEA_CABLES.map((cable) => {
                    const [lx, ly] = projectPoint(cable.labelPos[0], cable.labelPos[1]);
                    return (
                        <g key={cable.id} style={{ pointerEvents: 'none' }}>
                            <path
                                d={buildPolylinePath(cable.points)}
                                fill="none"
                                stroke="hsl(var(--foreground))"
                                strokeWidth={2.4}
                                strokeLinecap="round"
                                strokeDasharray={cable.dashed ? '7 5' : undefined}
                                vectorEffect="non-scaling-stroke"
                            />
                            <text
                                x={lx.toFixed(0)}
                                y={ly.toFixed(0)}
                                textAnchor="middle"
                                fontSize={12 * labelScale}
                                fontWeight={500}
                                fill="hsl(var(--foreground))"
                                stroke="hsl(var(--card))"
                                strokeWidth={3 * labelScale}
                                paintOrder="stroke"
                            >
                                {cable.label}
                            </text>
                        </g>
                    );
                })}

            {/* National & cross-border fiber backbone segments */}
            {layers.bb &&
                FIBER_SEGMENTS.map((seg) => {
                    const d = nodePathD(seg.path);
                    const isSelected = selection.kind === 'seg' && selection.id === seg.id;
                    const strokeColor =
                        seg.kind === 'x' ? 'hsl(var(--info))' : 'hsl(var(--foreground))';
                    const baseWidth = seg.kind === 'i' ? 2.4 : 3.2;
                    const inView = seg.path.some((id) =>
                        pointInBounds(NODES[id][0], NODES[id][1], zoneBounds),
                    );

                    return (
                        <g
                            key={seg.id}
                            tabIndex={inView ? 0 : -1}
                            role="button"
                            aria-pressed={isSelected}
                            aria-label={`مقطع فايبر: ${seg.ar}`}
                            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            onClick={() => onSelect({ kind: 'seg', id: seg.id })}
                            onKeyDown={(e) =>
                                handleSvgKeyActivate(e, () => onSelect({ kind: 'seg', id: seg.id }))
                            }
                        >
                            {/* Wide invisible hit target */}
                            <path
                                d={d}
                                fill="none"
                                stroke="transparent"
                                strokeWidth={16}
                                vectorEffect="non-scaling-stroke"
                            />
                            {/* Halo for contrast over choropleth fills */}
                            <path
                                d={d}
                                fill="none"
                                stroke="hsl(var(--card))"
                                strokeOpacity={0.8}
                                strokeWidth={baseWidth + 3}
                                strokeLinecap="round"
                                vectorEffect="non-scaling-stroke"
                            />
                            {/* Visible segment line */}
                            <path
                                d={d}
                                fill="none"
                                stroke={isSelected ? 'hsl(var(--primary))' : strokeColor}
                                strokeWidth={isSelected ? baseWidth + 2.5 : baseWidth}
                                strokeDasharray={seg.kind === 'i' ? '2 5' : undefined}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                vectorEffect="non-scaling-stroke"
                            />
                        </g>
                    );
                })}

            {/* Raw ITU BBmaps (~2013) layer */}
            {layers.itu &&
                ITU_SEGMENTS.map((seg) => (
                    <path
                        key={seg.uid}
                        d={buildPolylinePath(seg.coords)}
                        fill="none"
                        stroke="hsl(var(--primary))"
                        strokeWidth={seg.status === 'O' ? 4 : 3}
                        strokeDasharray={seg.status === 'P' ? '9 5' : undefined}
                        strokeOpacity={0.88}
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                    >
                        <title>
                            {`ITU uid ${seg.uid}: ${
                                seg.status === 'O'
                                    ? 'في الخدمة نحو 2013 (Operational)'
                                    : 'مخطط نحو 2013 (Planned)'
                            }`}
                        </title>
                    </path>
                ))}

            {/* SilkLink announced nodes & border crossing rings */}
            {layers.sl && (
                <g style={{ pointerEvents: 'none' }}>
                    {SILKLINK_NODES.map(([nodeId, label]) => {
                        const [x, y] = projectPoint(NODES[nodeId][0], NODES[nodeId][1]);
                        const size = 11 * labelScale;
                        return (
                            <g key={nodeId}>
                                <rect
                                    x={(x - size / 2).toFixed(1)}
                                    y={(y - size / 2).toFixed(1)}
                                    width={size.toFixed(1)}
                                    height={size.toFixed(1)}
                                    transform={`rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})`}
                                    fill="hsl(var(--warning))"
                                    stroke="hsl(var(--card))"
                                    strokeWidth={1.8 * labelScale}
                                />
                                {nodeId === 'pal' && !layers.towns && (
                                    <text
                                        x={x.toFixed(0)}
                                        y={(y + 20 * labelScale).toFixed(0)}
                                        textAnchor="middle"
                                        fontSize={12 * labelScale}
                                        fontWeight={500}
                                        fill="hsl(var(--foreground))"
                                        stroke="hsl(var(--card))"
                                        strokeWidth={3 * labelScale}
                                        paintOrder="stroke"
                                    >
                                        {label}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                    {BORDER_CROSSINGS.map(([nodeId, label]) => {
                        const [x, y] = projectPoint(NODES[nodeId][0], NODES[nodeId][1]);
                        const dy = nodeId === 'bas' ? -10 : nodeId === 'mas' ? 4 : 20;
                        const dx = nodeId === 'mas' ? -22 : 0;
                        return (
                            <g key={nodeId}>
                                <circle
                                    cx={x.toFixed(1)}
                                    cy={y.toFixed(1)}
                                    r={(6 * labelScale).toFixed(1)}
                                    fill="hsl(var(--card))"
                                    stroke="hsl(var(--warning))"
                                    strokeWidth={(2.8 * labelScale).toFixed(1)}
                                />
                                {!layers.towns && (
                                    <text
                                        x={(x + dx * labelScale).toFixed(0)}
                                        y={(y + dy * labelScale).toFixed(0)}
                                        textAnchor="middle"
                                        fontSize={12 * labelScale}
                                        fontWeight={500}
                                        fill="hsl(var(--foreground))"
                                        stroke="hsl(var(--card))"
                                        strokeWidth={3 * labelScale}
                                        paintOrder="stroke"
                                    >
                                        {label}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </g>
            )}

            {/* Tartus submarine landing station marker */}
            {layers.routes && (
                <circle
                    cx={tartusLandingPos[0].toFixed(1)}
                    cy={tartusLandingPos[1].toFixed(1)}
                    r={(6 * labelScale).toFixed(1)}
                    fill="hsl(var(--destructive))"
                    stroke="hsl(var(--card))"
                    strokeWidth={(2 * labelScale).toFixed(1)}
                    style={{ pointerEvents: 'none' }}
                />
            )}

            {/* Towns & border crossings along fiber routes */}
            {layers.towns &&
                TOWNS.map(([name, nodeId]) => {
                    const [x, y] = projectPoint(NODES[nodeId][0], NODES[nodeId][1]);
                    const isCrossing = name.startsWith('معبر');
                    return (
                        <g key={nodeId} style={{ pointerEvents: 'none' }}>
                            <circle
                                cx={x.toFixed(1)}
                                cy={y.toFixed(1)}
                                r={((isCrossing ? 3.2 : 2.2) * labelScale).toFixed(1)}
                                fill={isCrossing ? 'hsl(var(--info))' : 'hsl(var(--foreground))'}
                                stroke="hsl(var(--card))"
                                strokeWidth={(1 * labelScale).toFixed(1)}
                            />
                            {(isZoomed || isCrossing) && (
                                <text
                                    x={(x - 4 * labelScale).toFixed(0)}
                                    y={(y + (TOWN_LABEL_BELOW.has(nodeId) ? 13 : -4) * labelScale).toFixed(0)}
                                    textAnchor="start"
                                    fontSize={10.5 * labelScale}
                                    fontWeight={500}
                                    fill="hsl(var(--foreground))"
                                    stroke="hsl(var(--card))"
                                    strokeWidth={2.5 * labelScale}
                                    paintOrder="stroke"
                                >
                                    {name}
                                </text>
                            )}
                        </g>
                    );
                })}

            {/* Major cities */}
            {CITIES.map(([name, lon, lat]) => {
                const [x, y] = projectPoint(lon, lat);
                const showLabel =
                    layers.towns ||
                    (layers.labels && (name === 'القامشلي' || name === 'اعزاز' || name === 'دمشق'));
                const yOffset = name === 'اعزاز' || name === 'إدلب' ? 14 : -6;
                return (
                    <g key={name} style={{ pointerEvents: 'none' }}>
                        <circle
                            cx={x.toFixed(1)}
                            cy={y.toFixed(1)}
                            r={((layers.towns ? 3.4 : 2.6) * labelScale).toFixed(1)}
                            fill="hsl(var(--foreground))"
                        />
                        {showLabel && (
                            <text
                                x={(x - 5 * labelScale).toFixed(0)}
                                y={(y + yOffset * labelScale).toFixed(0)}
                                textAnchor="start"
                                fontSize={12.5 * labelScale}
                                fontWeight={700}
                                fill="hsl(var(--foreground))"
                                stroke="hsl(var(--card))"
                                strokeWidth={3 * labelScale}
                                paintOrder="stroke"
                            >
                                {name}
                            </text>
                        )}
                    </g>
                );
            })}

            {/* Starlink documented usage markers (full click + keyboard support) */}
            {layers.star &&
                STARLINK_POINTS.map((point) => {
                    const [rawX, rawY] = projectPoint(point.coords[0], point.coords[1]);
                    const x = rawX - 16 * labelScale;
                    const y = rawY + 14 * labelScale;
                    const isSelected = selection.kind === 'star' && selection.id === point.id;
                    const s = labelScale;
                    const inView = pointInBounds(point.coords[0], point.coords[1], zoneBounds);

                    return (
                        <g
                            key={point.id}
                            tabIndex={inView ? 0 : -1}
                            role="button"
                            aria-pressed={isSelected}
                            aria-label={`ستارلينك: ${point.ar}`}
                            className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            onClick={() => onSelect({ kind: 'star', id: point.id })}
                            onKeyDown={(e) =>
                                handleSvgKeyActivate(e, () =>
                                    onSelect({ kind: 'star', id: point.id }),
                                )
                            }
                        >
                            {/* Generous hit target */}
                            <circle cx={x} cy={y} r={14 * s} fill="transparent" />
                            <rect
                                x={x - 9 * s}
                                y={y - 3 * s}
                                width={6 * s}
                                height={6 * s}
                                fill={isSelected ? 'hsl(var(--primary))' : 'hsl(var(--info))'}
                                stroke="hsl(var(--card))"
                                strokeWidth={1.2 * s}
                            />
                            <rect
                                x={x + 3 * s}
                                y={y - 3 * s}
                                width={6 * s}
                                height={6 * s}
                                fill={isSelected ? 'hsl(var(--primary))' : 'hsl(var(--info))'}
                                stroke="hsl(var(--card))"
                                strokeWidth={1.2 * s}
                            />
                            <circle
                                cx={x}
                                cy={y}
                                r={(isSelected ? 4.2 : 3.2) * s}
                                fill="hsl(var(--foreground))"
                                stroke="hsl(var(--card))"
                                strokeWidth={1.2 * s}
                            />
                        </g>
                    );
                })}

            {/* Governorate labels */}
            {layers.labels &&
                !layers.alt &&
                govPolygons
                    .filter(({ geo }) => geo.iso !== 'SY-X01~' && geo.iso !== 'SY-DI')
                    .map(({ geo, centroid }) => {
                        const offset = GOVERNORATE_LABEL_OFFSETS[geo.iso];
                        const lon = centroid[0] + (offset ? offset[0] : 0);
                        const lat = centroid[1] + (offset ? offset[1] : 0) - 0.12;
                        const [x, y] = projectPoint(lon, lat);
                        const label = GOVERNORATE_STATUS[geo.iso]?.ar ?? geo.ar;
                        return (
                            <text
                                key={`lbl-${geo.iso}`}
                                x={x.toFixed(0)}
                                y={y.toFixed(0)}
                                textAnchor="middle"
                                fontSize={14.5 * labelScale}
                                fontWeight={700}
                                fill="hsl(var(--foreground))"
                                stroke="hsl(var(--card))"
                                strokeWidth={3.2 * labelScale}
                                paintOrder="stroke"
                                style={{ pointerEvents: 'none' }}
                            >
                                {label}
                            </text>
                        );
                    })}
        </svg>
    );
});
