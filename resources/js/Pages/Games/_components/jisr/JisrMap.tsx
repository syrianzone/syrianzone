import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Compass, Globe2, Loader2, Map as MapIcon, Minus, Plus } from 'lucide-react';
import { ensureRtlTextPlugin } from '@/Components/map/rtlText';
import { Button } from '@/Components/ui/button';
import {
  ENTITY_BY_ID,
  START_ID,
  edgeKey,
  type ConnectivitySnapshot,
} from '../../_lib/jisr/graph';
import type { MapMode, RoundState, RouteTour } from '../../_lib/jisr/types';
import type { WorldBundle } from '../../_lib/jisr/worldData';
import { makeDiagonalHatch, useJisrMapPalette, type JisrMapPalette } from './mapPalette';

function buildGraticule(): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (let lon = -180; lon <= 180; lon += 30) {
    const coords: [number, number][] = [];
    for (let lat = -75; lat <= 80; lat += 5) coords.push([lon, lat]);
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: coords },
    });
  }
  for (let lat = -60; lat <= 75; lat += 30) {
    const coords: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 5) coords.push([lon, lat]);
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: coords },
    });
  }
  return { type: 'FeatureCollection', features };
}

const GRATICULE_GEOJSON = buildGraticule();

interface SeaBridgeGeometry {
  from: string;
  to: string;
  coords: [number, number][];
}

function sampleGreatCircle(
  from: readonly [number, number],
  to: readonly [number, number],
): [number, number][] {
  const [lon1, lat1] = from;
  const [lon2, lat2] = to;

  const toXyz = (lon: number, lat: number): [number, number, number] => {
    const rl = (lon * Math.PI) / 180;
    const rp = (lat * Math.PI) / 180;
    return [Math.cos(rp) * Math.cos(rl), Math.cos(rp) * Math.sin(rl), Math.sin(rp)];
  };

  const [x1, y1, z1] = toXyz(lon1, lat1);
  const [x2, y2, z2] = toXyz(lon2, lat2);
  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);
  const steps = Math.max(16, Math.min(64, Math.ceil(((omega * 180) / Math.PI) / 2)));

  const pts: [number, number][] = [];
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    let x = x1;
    let y = y1;
    let z = z1;
    if (omega > 1e-5) {
      const sinO = Math.sin(omega);
      const wa = Math.sin((1 - t) * omega) / sinO;
      const wb = Math.sin(t * omega) / sinO;
      x = wa * x1 + wb * x2;
      y = wa * y1 + wb * y2;
      z = wa * z1 + wb * z2;
    }
    const lat = (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI;
    const lon = (Math.atan2(y, x) * 180) / Math.PI;
    pts.push([lon, lat]);
  }
  return pts;
}

function splitAntimeridian(pts: readonly [number, number][]): [number, number][][] {
  if (pts.length < 2) return [];
  const segments: [number, number][][] = [];
  let seg: [number, number][] = [pts[0]];

  for (let p = 1; p < pts.length; p += 1) {
    const [lon1, lat1] = pts[p - 1];
    const [lon2, lat2] = pts[p];
    if (Math.abs(lon2 - lon1) > 180) {
      const goingEast = lon2 < lon1;
      const unwrappedLon2 = goingEast ? lon2 + 360 : lon2 - 360;
      const boundary1 = goingEast ? 180 : -180;
      const boundary2 = -boundary1;
      const denom = unwrappedLon2 - lon1;
      const t = Math.abs(denom) < 1e-9 ? 0.5 : (boundary1 - lon1) / denom;
      const latCross = lat1 + t * (lat2 - lat1);

      if (Math.abs(lon1 - boundary1) > 1e-6) {
        seg.push([boundary1, latCross]);
      }
      if (seg.length >= 2) {
        segments.push(seg);
      }
      seg = Math.abs(lon2 - boundary2) > 1e-6
        ? [[boundary2, latCross], [lon2, lat2]]
        : [[lon2, lat2]];
    } else {
      seg.push([lon2, lat2]);
    }
  }

  if (seg.length >= 2) {
    segments.push(seg);
  }
  return segments;
}

/**
 * Build curved great-circle LineString segments (antimeridian-safe) along the
 * animated route tour from `path[0]` up to `path[stepIndex]`, routing maritime
 * legs through their actual sea-bridge crossings instead of polar shortcuts.
 */
function buildTourRibbon(
  path: readonly string[],
  stepIndex: number,
  seaBridgeLookup: ReadonlyMap<string, SeaBridgeGeometry>,
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const limit = Math.min(stepIndex, path.length - 1);
  for (let i = 0; i < limit; i += 1) {
    const fromId = path[i];
    const toId = path[i + 1];
    const a = ENTITY_BY_ID.get(fromId);
    const b = ENTITY_BY_ID.get(toId);
    if (!a || !b) continue;

    const bridge = seaBridgeLookup.get(edgeKey(fromId, toId));
    let pts: [number, number][];
    if (bridge && bridge.coords.length >= 2) {
      const bridgeCoords =
        bridge.from === fromId ? bridge.coords : [...bridge.coords].reverse();
      const legToBridge = sampleGreatCircle(a.anchor, bridgeCoords[0]);
      const legFromBridge = sampleGreatCircle(
        bridgeCoords[bridgeCoords.length - 1],
        b.anchor,
      );
      pts = [
        ...legToBridge,
        ...bridgeCoords.slice(1),
        ...legFromBridge.slice(1),
      ];
    } else {
      pts = sampleGreatCircle(a.anchor, b.anchor);
    }

    for (const seg of splitAntimeridian(pts)) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: seg },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buildBaseStyle(palette: JisrMapPalette, mode: MapMode): maplibregl.StyleSpecification {
  return {
    version: 8,
    name: 'Jisr Game Canvas',
    glyphs: '/fonts/map/{fontstack}/{range}.pbf',
    projection: { type: mode === '3d' ? 'globe' : 'mercator' },
    sources: {},
    layers: [
      {
        id: 'jisr-ocean',
        type: 'background',
        paint: {
          'background-color': palette.ocean,
        },
      },
    ],
  };
}

function registerPatterns(map: maplibregl.Map, palette: JisrMapPalette): void {
  const defs: Array<[string, string, string]> = [
    ['hatch-optimal', palette.optimalFill, 'rgba(0,0,0,0)'],
    ['hatch-alternative', palette.alternativeFill, 'rgba(0,0,0,0)'],
    ['hatch-unrelated', palette.unrelatedFill, 'rgba(0,0,0,0)'],
    ['hatch-disputed', palette.disputedFill, 'rgba(0,0,0,0)'],
  ];
  for (const [name, stroke, fill] of defs) {
    const img = makeDiagonalHatch(stroke, fill, 12, 2.2);
    if (map.hasImage(name)) map.removeImage(name);
    map.addImage(name, img, { pixelRatio: 2 });
  }
}

function setChangedFeatureState(
  map: maplibregl.Map,
  source: string,
  id: number,
  state: Record<string, string | boolean>,
) {
  const feature = { source, id };
  const previous = map.getFeatureState(feature);
  if (Object.entries(state).some(([key, value]) => previous[key] !== value)) {
    map.setFeatureState(feature, state);
  }
}

export interface JisrMapProps {
  round: RoundState;
  connectivity: ConnectivitySnapshot;
  world: WorldBundle;
  mapMode: MapMode;
  onMapModeChange: (mode: MapMode) => void;
  colorBlindMode: boolean;
  lastFocusedEntityId: string | null;
  justConnectedIds: readonly string[];
  routeTour: RouteTour | null;
  onLoadError: () => void;
  className?: string;
}

export default function JisrMap({
  round,
  connectivity,
  world,
  mapMode,
  onMapModeChange,
  colorBlindMode,
  lastFocusedEntityId,
  justConnectedIds,
  routeTour,
  onLoadError,
  className,
}: JisrMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const palette = useJisrMapPalette(colorBlindMode);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const modeRef = useRef(mapMode);
  modeRef.current = mapMode;

  const [mapReady, setMapReady] = useState(false);
  const [hasRendered, setHasRendered] = useState(false);

  const isHard = round.difficulty === 'hard';
  const roundEnded = round.won || round.gaveUp;
  // In Hard mode, keep the target hidden until the round ends AND the tour reaches it (or tour finishes)
  const tourReachedTarget =
    !routeTour || !routeTour.active || routeTour.stepIndex >= routeTour.path.length - 1;
  const showTargetOnMap = !isHard || (roundEnded && tourReachedTarget);

  const guessMap = useMemo(() => {
    const m = new Map<string, 'optimal' | 'alternative' | 'unrelated'>();
    for (const g of round.guesses) m.set(g.id, g.classification);
    return m;
  }, [round.guesses]);

  const activePath = routeTour?.path ?? round.winningPath ?? round.revealedPath;
  const revealedLimit = routeTour ? routeTour.stepIndex : (activePath ? activePath.length - 1 : -1);

  const revealedTourSet = useMemo(() => {
    const set = new Set<string>();
    if (!activePath || revealedLimit < 0) return set;
    for (let i = 0; i <= Math.min(revealedLimit, activePath.length - 1); i += 1) {
      set.add(activePath[i]);
    }
    return set;
  }, [activePath, revealedLimit]);

  const seaBridgeLookup = useMemo(() => {
    const map = new Map<string, SeaBridgeGeometry>();
    for (const feat of world.seaBridges.features) {
      const props = feat.properties as { from?: string; to?: string } | null;
      if (!props?.from || !props?.to) continue;
      if (feat.geometry.type !== 'LineString' || feat.geometry.coordinates.length < 2) continue;
      const coords = feat.geometry.coordinates.map(
        (coord): [number, number] => [coord[0], coord[1]],
      );
      map.set(edgeKey(props.from, props.to), {
        from: props.from,
        to: props.to,
        coords,
      });
    }
    return map;
  }, [world.seaBridges]);

  const winningEdgeSet = useMemo(() => {
    const set = new Set<string>();
    if (!activePath || revealedLimit < 1) return set;
    const maxEdge = Math.min(revealedLimit, activePath.length - 1);
    for (let i = 0; i < maxEdge; i += 1) {
      set.add(edgeKey(activePath[i], activePath[i + 1]));
    }
    return set;
  }, [activePath, revealedLimit]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    ensureRtlTextPlugin();

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: buildBaseStyle(paletteRef.current, modeRef.current),
        center: [38.5, 34.8],
        zoom: modeRef.current === '3d' ? 1.8 : 2.3,
        minZoom: 0.9,
        maxZoom: 8.5,
        attributionControl: false,
        renderWorldCopies: true,
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch {
      onLoadError();
      return;
    }

    map.touchZoomRotate.disableRotation();
    mapRef.current = map;

    const setupSourcesAndLayers = () => {
      registerPatterns(map, paletteRef.current);

      map.addSource('graticule', { type: 'geojson', data: GRATICULE_GEOJSON });
      map.addLayer({
        id: 'jisr-graticule',
        type: 'line',
        source: 'graticule',
        paint: {
          'line-color': paletteRef.current.graticule,
          'line-width': 0.8,
        },
      });

      // Use the same vertices for fills, borders, and disputed overlays.
      map.addSource('countries', {
        type: 'geojson',
        data: world.countries,
        tolerance: 0,
        buffer: 128,
      });

      map.addLayer({
        id: 'jisr-countries-fill',
        type: 'fill',
        source: 'countries',
        paint: {
          'fill-color': paletteRef.current.land,
          'fill-opacity': 1,
          'fill-antialias': true,
          'fill-opacity-transition': { duration: prefersReducedMotion() ? 0 : 280 },
          'fill-color-transition': { duration: prefersReducedMotion() ? 0 : 280 },
        },
      });

      for (const kind of ['optimal', 'alternative', 'unrelated'] as const) {
        map.addLayer({
          id: `jisr-countries-hatch-${kind}`,
          type: 'fill',
          source: 'countries',
          paint: {
            'fill-pattern': `hatch-${kind}`,
            'fill-opacity': [
              'case',
              [
                'all',
                ['==', ['feature-state', 'isDisconnected'], true],
                ['==', ['feature-state', 'hatchKind'], kind],
              ],
              0.92,
              0,
            ],
          },
        });
      }

      map.addSource('disputed-fills', {
        type: 'geojson',
        data: world.disputedFills,
        tolerance: 0,
        buffer: 128,
      });
      map.addLayer({
        id: 'jisr-disputed-fills',
        type: 'fill',
        source: 'disputed-fills',
        paint: {
          'fill-pattern': 'hatch-disputed',
          'fill-opacity': 0.7,
        },
      });

      map.addLayer({
        id: 'jisr-countries-border',
        type: 'line',
        source: 'countries',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': paletteRef.current.landBorder,
          'line-width': 0.9,
          'line-opacity': 1,
        },
      });

      map.addLayer({
        id: 'jisr-countries-dashed-border',
        type: 'line',
        source: 'countries',
        layout: {
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.alternativeBorder,
          'line-width': 1.9,
          'line-dasharray': [2.2, 1.8],
          'line-opacity': [
            'case',
            ['==', ['feature-state', 'isDisconnected'], true],
            0.95,
            0,
          ],
        },
      });

      // Add bridge layers from the outer glow to the anchor dots.
      map.addSource('sea-bridges', { type: 'geojson', data: world.seaBridges });

      map.addLayer({
        id: 'jisr-bridges-glow',
        type: 'line',
        source: 'sea-bridges',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.bridgeIdleGlow,
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, ['match', ['feature-state', 'bridgeState'], 'winning', 10, 'active', 8, 'half', 7, 5],
            5, ['match', ['feature-state', 'bridgeState'], 'winning', 14, 'active', 11, 'half', 9.5, 7],
          ],
          'line-blur': 3.5,
          'line-opacity': 0.9,
        },
      });

      map.addLayer({
        id: 'jisr-bridges-casing',
        type: 'line',
        source: 'sea-bridges',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.bridgeCasing,
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, ['match', ['feature-state', 'bridgeState'], 'winning', 5.8, 'active', 4.6, 'half', 3.6, 2.4],
            5, ['match', ['feature-state', 'bridgeState'], 'winning', 7.4, 'active', 6.0, 'half', 4.8, 3.4],
          ],
          'line-opacity': [
            'case',
            ['!=', ['feature-state', 'bridgeState'], 'idle'],
            0.92,
            ['case', ['==', ['get', 'isTerritoryBridge'], true], 0.3, 0.55],
          ],
        },
      });

      map.addLayer({
        id: 'jisr-bridges-idle',
        type: 'line',
        source: 'sea-bridges',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.bridgeIdle,
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, ['case', ['==', ['get', 'isTerritoryBridge'], true], 1.1, 1.8],
            4, ['case', ['==', ['get', 'isTerritoryBridge'], true], 1.8, 2.6],
          ],
          'line-dasharray': [2.2, 2.4],
          'line-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, [
              'case',
              ['==', ['feature-state', 'bridgeState'], 'idle'],
              ['case', ['==', ['get', 'isTerritoryBridge'], true], 0.42, 0.85],
              0,
            ],
            4, [
              'case',
              ['==', ['feature-state', 'bridgeState'], 'idle'],
              ['case', ['==', ['get', 'isTerritoryBridge'], true], 0.78, 0.92],
              0,
            ],
          ],
        },
      });

      map.addLayer({
        id: 'jisr-bridges-half',
        type: 'line',
        source: 'sea-bridges',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.bridgeHalf,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.6, 5, 3.6],
          'line-dasharray': [2.6, 1.8],
          'line-opacity': [
            'case',
            ['==', ['feature-state', 'bridgeState'], 'half'],
            1,
            0,
          ],
        },
      });

      map.addLayer({
        id: 'jisr-bridges-active',
        type: 'line',
        source: 'sea-bridges',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': [
            'case',
            ['==', ['feature-state', 'bridgeState'], 'winning'],
            paletteRef.current.bridgeWinning,
            paletteRef.current.bridgeActive,
          ],
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, ['case', ['==', ['feature-state', 'bridgeState'], 'winning'], 4.2, 3.0],
            5, ['case', ['==', ['feature-state', 'bridgeState'], 'winning'], 5.6, 4.2],
          ],
          'line-opacity': [
            'case',
            [
              'any',
              ['==', ['feature-state', 'bridgeState'], 'active'],
              ['==', ['feature-state', 'bridgeState'], 'winning'],
            ],
            1,
            0,
          ],
        },
      });

      map.addLayer({
        id: 'jisr-bridges-filament',
        type: 'line',
        source: 'sea-bridges',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.bridgeFilament,
          'line-width': 1.1,
          'line-dasharray': [1.5, 2.5],
          'line-opacity': [
            'case',
            [
              'any',
              ['==', ['feature-state', 'bridgeState'], 'active'],
              ['==', ['feature-state', 'bridgeState'], 'winning'],
            ],
            0.88,
            0,
          ],
        },
      });

      map.addSource('bridge-anchors', {
        type: 'geojson',
        data: world.bridgeAnchors ?? { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'jisr-bridge-anchors',
        type: 'circle',
        source: 'bridge-anchors',
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, ['match', ['feature-state', 'bridgeState'], 'winning', 3.8, 'active', 3.2, 'half', 2.8, 2.0],
            5, ['match', ['feature-state', 'bridgeState'], 'winning', 5.2, 'active', 4.4, 'half', 3.8, 3.0],
          ],
          'circle-color': paletteRef.current.bridgeIdle,
          'circle-stroke-color': paletteRef.current.microRing,
          'circle-stroke-width': 1.3,
          'circle-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, [
              'case',
              ['!=', ['feature-state', 'bridgeState'], 'idle'],
              1,
              ['case', ['==', ['get', 'isTerritoryBridge'], true], 0.35, 0.82],
            ],
            4, [
              'case',
              ['!=', ['feature-state', 'bridgeState'], 'idle'],
              1,
              0.92,
            ],
          ],
          'circle-stroke-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            1, [
              'case',
              ['!=', ['feature-state', 'bridgeState'], 'idle'],
              1,
              ['case', ['==', ['get', 'isTerritoryBridge'], true], 0.35, 0.82],
            ],
            4, [
              'case',
              ['!=', ['feature-state', 'bridgeState'], 'idle'],
              1,
              0.92,
            ],
          ],
        },
      });

      map.addSource('microstates', { type: 'geojson', data: world.microstates });
      map.addLayer({
        id: 'jisr-microstates',
        type: 'circle',
        source: 'microstates',
        paint: {
          'circle-radius': [
            'case',
            ['==', ['feature-state', 'role'], 'target'], 7.5,
            ['!=', ['feature-state', 'role'], 'undiscovered'], 6.5,
            3.2,
          ],
          'circle-color': paletteRef.current.land,
          'circle-stroke-color': paletteRef.current.microRing,
          'circle-stroke-width': 1.6,
          'circle-opacity': 1,
          'circle-stroke-opacity': 1,
        },
      });

      map.addSource('tour-ribbon', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'jisr-tour-ribbon-glow',
        type: 'line',
        source: 'tour-ribbon',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.tourWinGlow,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 8, 5, 13],
          'line-blur': 4,
          'line-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'jisr-tour-ribbon-core',
        type: 'line',
        source: 'tour-ribbon',
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': paletteRef.current.tourWinRibbon,
          'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.8, 5, 4.4],
          'line-opacity': 0.98,
        },
      });

      map.addSource('pulse-points', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'jisr-pulse-ring',
        type: 'circle',
        source: 'pulse-points',
        paint: {
          'circle-radius': 13,
          'circle-color': 'transparent',
          'circle-stroke-color': paletteRef.current.syriaFill,
          'circle-stroke-width': 2.5,
          'circle-stroke-opacity': 0.85,
        },
      });

      map.addSource('discovered-labels', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'jisr-labels',
        type: 'symbol',
        source: 'discovered-labels',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['IBM Plex Sans Arabic Bold'],
          'text-size': ['case', ['==', ['get', 'prominent'], true], 13, 11],
          'text-anchor': 'center',
          'text-allow-overlap': false,
          'text-padding': 4,
        },
        paint: {
          'text-color': paletteRef.current.labelText,
          'text-halo-color': paletteRef.current.labelHalo,
          'text-halo-width': 1.8,
        },
      });

      const showMap = () => {
        if (!map.isSourceLoaded('countries')) return;
        countriesLoaded = true;
        map.off('render', showMap);
        setHasRendered(true);
      };
      if (map.isSourceLoaded('countries')) {
        countriesLoaded = true;
        setHasRendered(true);
      } else {
        map.on('render', showMap);
      }
      setMapReady(true);
    };

    let disposed = false;
    let countriesLoaded = false;
    let loadFailed = false;

    const handleMapError = (event: maplibregl.ErrorEvent & { sourceId?: string }) => {
      if (disposed || loadFailed) return;
      // Keep failures routed to the panel Retry UI until the countries source
      // finishes initial setup, and for any later countries-source errors.
      if (!countriesLoaded || event?.sourceId === 'countries') {
        loadFailed = true;
        map.off('error', handleMapError);
        onLoadError();
      }
    };

    map.on('error', handleMapError);
    map.once('load', () => {
      try {
        setupSourcesAndLayers();
      } catch {
        if (!disposed && !loadFailed) {
          loadFailed = true;
          map.off('error', handleMapError);
          onLoadError();
        }
      }
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.resize())
        : null;
    resizeObserver?.observe(containerRef.current);

    return () => {
      disposed = true;
      map.off('error', handleMapError);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [onLoadError, world]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      map.setProjection({ type: mapMode === '3d' ? 'globe' : 'mercator' });
    } catch {
      // Fallback safely if GPU rejects globe projection
    }
  }, [mapMode, mapReady]);

  // Palette and visibility change independently of guesses and tour steps.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    map.setPaintProperty('jisr-ocean', 'background-color', palette.ocean);
    map.setPaintProperty('jisr-graticule', 'line-color', palette.graticule);
    map.setPaintProperty('jisr-disputed-fills', 'fill-opacity', isHard ? 0 : 0.7);

    map.setPaintProperty('jisr-bridges-glow', 'line-color', [
      'match',
      ['feature-state', 'bridgeState'],
      'winning', palette.bridgeWinningGlow,
      'active', palette.bridgeActiveGlow,
      'half', palette.bridgeHalfGlow,
      palette.bridgeIdleGlow,
    ]);
    map.setPaintProperty('jisr-bridges-casing', 'line-color', palette.bridgeCasing);
    map.setPaintProperty('jisr-bridges-idle', 'line-color', palette.bridgeIdle);
    map.setPaintProperty('jisr-bridges-half', 'line-color', palette.bridgeHalf);
    map.setPaintProperty('jisr-bridges-active', 'line-color', [
      'case',
      ['==', ['feature-state', 'bridgeState'], 'winning'],
      palette.bridgeWinning,
      palette.bridgeActive,
    ]);
    map.setPaintProperty('jisr-bridges-filament', 'line-color', palette.bridgeFilament);
    map.setPaintProperty('jisr-bridge-anchors', 'circle-color', [
      'match',
      ['feature-state', 'bridgeState'],
      'winning', palette.bridgeWinning,
      'active', palette.bridgeActive,
      'half', palette.bridgeHalf,
      palette.bridgeIdle,
    ]);
    map.setPaintProperty('jisr-bridge-anchors', 'circle-stroke-color', palette.microRing);

    map.setPaintProperty('jisr-labels', 'text-color', palette.labelText);
    map.setPaintProperty('jisr-labels', 'text-halo-color', palette.labelHalo);

    const roleColorExpr: maplibregl.ExpressionSpecification = [
      'match',
      ['feature-state', 'role'],
      'syria', palette.syriaFill,
      'target', palette.targetFill,
      'optimal', palette.optimalFill,
      'alternative', palette.alternativeFill,
      'unrelated', palette.unrelatedFill,
      'revealed', palette.revealedFill,
      palette.land,
    ];

    const borderColorExpr: maplibregl.ExpressionSpecification = [
      'match',
      ['feature-state', 'role'],
      'syria', palette.syriaBorder,
      'target', palette.targetBorder,
      'optimal', palette.optimalBorder,
      'alternative', palette.alternativeBorder,
      'unrelated', palette.unrelatedBorder,
      'revealed', palette.revealedBorder,
      palette.landBorder,
    ];

    const fillOpacityExpr: maplibregl.ExpressionSpecification = [
      'case',
      ['==', ['feature-state', 'role'], 'syria'], 0.94,
      ['==', ['feature-state', 'role'], 'target'], showTargetOnMap ? 0.92 : 0,
      ['==', ['feature-state', 'isDisconnected'], true], 0.24,
      ['!=', ['feature-state', 'role'], 'undiscovered'], 0.84,
      isHard ? 0 : 1,
    ];

    const borderOpacityExpr: maplibregl.ExpressionSpecification = [
      'case',
      ['==', ['feature-state', 'role'], 'syria'], 1,
      ['==', ['feature-state', 'role'], 'target'], showTargetOnMap ? 1 : 0,
      ['==', ['feature-state', 'isDisconnected'], true], 0,
      ['!=', ['feature-state', 'role'], 'undiscovered'], 0.96,
      isHard ? 0 : 0.85,
    ];

    const borderWidthExpr: maplibregl.ExpressionSpecification = [
      'case',
      ['==', ['feature-state', 'inWinningPath'], true], 2.5,
      ['==', ['feature-state', 'role'], 'syria'], 2.2,
      ['==', ['feature-state', 'role'], 'target'], 2.2,
      ['!=', ['feature-state', 'role'], 'undiscovered'], 1.4,
      0.7,
    ];

    map.setPaintProperty('jisr-countries-fill', 'fill-color', roleColorExpr);
    map.setPaintProperty('jisr-countries-fill', 'fill-opacity', fillOpacityExpr);
    map.setPaintProperty('jisr-countries-border', 'line-color', borderColorExpr);
    map.setPaintProperty('jisr-countries-border', 'line-opacity', borderOpacityExpr);
    map.setPaintProperty('jisr-countries-border', 'line-width', borderWidthExpr);
    map.setPaintProperty('jisr-countries-dashed-border', 'line-color', borderColorExpr);

    map.setPaintProperty('jisr-microstates', 'circle-color', roleColorExpr);
    map.setPaintProperty('jisr-microstates', 'circle-stroke-color', palette.microRing);
    map.setPaintProperty('jisr-microstates', 'circle-opacity', [
      'case',
      ['==', ['feature-state', 'role'], 'target'], showTargetOnMap ? 0.96 : 0,
      ['!=', ['feature-state', 'role'], 'undiscovered'], 0.96,
      isHard ? 0 : 0.72,
    ]);
    map.setPaintProperty('jisr-microstates', 'circle-stroke-opacity', [
      'case',
      ['==', ['feature-state', 'role'], 'target'], showTargetOnMap ? 1 : 0,
      ['!=', ['feature-state', 'role'], 'undiscovered'], 1,
      isHard ? 0 : 0.7,
    ]);
  }, [palette, mapReady, isHard, showTargetOnMap]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && mapReady) registerPatterns(map, palette);
  }, [palette, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const microstates = new Set(world.microstates.features.map((feature) => feature.id));
    for (const feat of world.countries.features) {
      const id = feat.id as number;
      const code = (feat.properties as { code: string }).code;
      let role = 'undiscovered';
      let isDisconnected = false;
      let hatchKind = 'none';

      if (code === START_ID) {
        role = 'syria';
      } else if (code === round.targetId) {
        role = 'target';
      } else {
        const cls = guessMap.get(code);
        if (cls) {
          role = cls;
          isDisconnected = connectivity.disconnected.has(code) && !revealedTourSet.has(code);
          hatchKind = isDisconnected ? cls : 'none';
        } else if (round.gaveUp && revealedTourSet.has(code)) {
          role = 'revealed';
          isDisconnected = false;
          hatchKind = 'none';
        }
      }

      const state = {
        role,
        isDisconnected,
        hatchKind,
        inWinningPath: revealedTourSet.has(code),
      };
      setChangedFeatureState(map, 'countries', id, state);
      if (microstates.has(id)) setChangedFeatureState(map, 'microstates', id, state);
    }

    const discoveredOrStart = new Set<string>([START_ID, ...round.guesses.map((g) => g.id)]);
    if (round.won || round.gaveUp) {
      for (const code of revealedTourSet) discoveredOrStart.add(code);
    }

    const bridgeStateByEdgeId = new Map<number, 'idle' | 'half' | 'active' | 'winning'>();
    for (const feat of world.seaBridges.features) {
      const id = feat.id as number;
      const props = feat.properties as { from: string; to: string };
      const k = edgeKey(props.from, props.to);
      const fromKnown = discoveredOrStart.has(props.from);
      const toKnown = discoveredOrStart.has(props.to);
      let bridgeState: 'idle' | 'half' | 'active' | 'winning' = 'idle';
      if (winningEdgeSet.has(k)) {
        bridgeState = 'winning';
      } else if (fromKnown && toKnown) {
        bridgeState = 'active';
      } else if (fromKnown || toKnown) {
        bridgeState = 'half';
      }
      bridgeStateByEdgeId.set(id, bridgeState);
      setChangedFeatureState(map, 'sea-bridges', id, { bridgeState });
    }

    if (world.bridgeAnchors) {
      for (const feat of world.bridgeAnchors.features) {
        const id = feat.id as number;
        const edgeId = (feat.properties as { edgeId: number }).edgeId;
        const bridgeState = bridgeStateByEdgeId.get(edgeId) ?? 'idle';
        setChangedFeatureState(map, 'bridge-anchors', id, { bridgeState });
      }
    }

  }, [world, mapReady, round, guessMap, connectivity, winningEdgeSet, revealedTourSet]);

  const isSurrenderVisual = routeTour ? routeTour.mode === 'surrender' : round.gaveUp;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setPaintProperty(
      'jisr-tour-ribbon-glow',
      'line-color',
      isSurrenderVisual ? palette.tourSurrenderGlow : palette.tourWinGlow,
    );
    map.setPaintProperty(
      'jisr-tour-ribbon-core',
      'line-color',
      isSurrenderVisual ? palette.tourSurrenderRibbon : palette.tourWinRibbon,
    );
  }, [isSurrenderVisual, mapReady, palette]);

  useEffect(() => {
    if (!mapReady) return;
    const ribbonSource = mapRef.current?.getSource<maplibregl.GeoJSONSource>('tour-ribbon');
    ribbonSource?.setData(activePath && revealedLimit >= 1
      ? buildTourRibbon(activePath, revealedLimit, seaBridgeLookup)
      : { type: 'FeatureCollection', features: [] });
  }, [activePath, revealedLimit, mapReady, seaBridgeLookup]);

  const { guesses, targetId, gaveUp } = round;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const labelFeatures: GeoJSON.Feature[] = [];
    const labeled = new Set<string>();
    const addLabel = (code: string, prominent: boolean) => {
      if (labeled.has(code)) return;
      const ent = ENTITY_BY_ID.get(code);
      if (!ent) return;
      labeled.add(code);
      labelFeatures.push({
        type: 'Feature',
        properties: { label: ent.nameAr, prominent },
        geometry: { type: 'Point', coordinates: ent.anchor },
      });
    };
    addLabel(START_ID, true);
    if (showTargetOnMap) addLabel(targetId, true);
    for (const guess of guesses) addLabel(guess.id, false);
    if (gaveUp) {
      for (const code of revealedTourSet) {
        if (code !== targetId) addLabel(code, false);
      }
    }

    const labelSource = map.getSource('discovered-labels') as maplibregl.GeoJSONSource | undefined;
    labelSource?.setData({ type: 'FeatureCollection', features: labelFeatures });
  }, [mapReady, showTargetOnMap, targetId, guesses, gaveUp, revealedTourSet]);

  // Pulse animation for newly guessed, newly connected, or current tour-step entity
  const activeTourNodeId =
    routeTour && routeTour.active ? routeTour.path[routeTour.stepIndex] ?? null : null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const pulseSource = map.getSource('pulse-points') as maplibregl.GeoJSONSource | undefined;
    if (!pulseSource) return;

    const pulseIds = Array.from(
      new Set([
        ...(activeTourNodeId ? [activeTourNodeId] : []),
        ...(!activeTourNodeId && lastFocusedEntityId ? [lastFocusedEntityId] : []),
        ...(!activeTourNodeId ? justConnectedIds : []),
      ]),
    );

    if (pulseIds.length === 0 || prefersReducedMotion()) {
      pulseSource.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const features: GeoJSON.Feature[] = pulseIds
      .map((id) => ENTITY_BY_ID.get(id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .map((e) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: e.anchor },
      }));

    pulseSource.setData({ type: 'FeatureCollection', features });
    map.setPaintProperty(
      'jisr-pulse-ring',
      'circle-stroke-color',
      routeTour?.mode === 'surrender'
        ? paletteRef.current.tourSurrenderRibbon
        : round.won || routeTour?.mode === 'win'
          ? paletteRef.current.bridgeWinning
          : paletteRef.current.optimalFill,
    );
    const startTime = performance.now();
    const duration = activeTourNodeId ? 560 : 900;
    let rafId = 0;

    const animate = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const radius = 8 + t * 24;
      const opacity = (1 - t) * 0.92;
      if (map.getLayer('jisr-pulse-ring')) {
        map.setPaintProperty('jisr-pulse-ring', 'circle-radius', radius);
        map.setPaintProperty('jisr-pulse-ring', 'circle-stroke-opacity', opacity);
      }
      if (t < 1) {
        rafId = requestAnimationFrame(animate);
      } else {
        pulseSource.setData({ type: 'FeatureCollection', features: [] });
      }
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [activeTourNodeId, lastFocusedEntityId, justConnectedIds, round.won, routeTour?.mode, mapReady]);

  const prevRoundIdRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const duration = prefersReducedMotion() ? 0 : 750;

    if (prevRoundIdRef.current !== round.id) {
      prevRoundIdRef.current = round.id;
      const sy = ENTITY_BY_ID.get(START_ID);
      const tgt = ENTITY_BY_ID.get(round.targetId);
      if (sy && tgt && !isHard) {
        const dLon = Math.abs(sy.anchor[0] - tgt.anchor[0]);
        if (dLon < 110) {
          const bounds = new maplibregl.LngLatBounds(sy.anchor, sy.anchor);
          bounds.extend(tgt.anchor);
          map.fitBounds(bounds, {
            padding: { top: 90, bottom: 90, left: 60, right: 60 },
            maxZoom: 4.0,
            duration,
          });
          return;
        }
      }
      map.easeTo({
        center: [38.5, 34.8],
        zoom: mapMode === '3d' ? 1.8 : 2.2,
        duration,
      });
    }
  }, [round.id, round.targetId, isHard, mapReady, mapMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !lastFocusedEntityId || round.won || round.gaveUp || routeTour?.active) return;
    const ent = ENTITY_BY_ID.get(lastFocusedEntityId);
    if (!ent) return;
    map.easeTo({
      center: ent.anchor,
      zoom: Math.max(map.getZoom(), ent.isMicrostate ? 4.2 : 2.7),
      duration: prefersReducedMotion() ? 0 : 600,
    });
  }, [lastFocusedEntityId, round.won, round.gaveUp, routeTour?.active, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !routeTour) return;
    const reduced = prefersReducedMotion();

    if (routeTour.active) {
      const nodeId = routeTour.path[routeTour.stepIndex];
      const ent = nodeId ? ENTITY_BY_ID.get(nodeId) : undefined;
      if (!ent) return;
      const isStart = routeTour.stepIndex === 0;
      const isTarget = routeTour.stepIndex === routeTour.path.length - 1;
      map.easeTo({
        center: ent.anchor,
        zoom: isTarget && ent.isMicrostate ? 4.8 : isStart ? 3.4 : ent.isMicrostate ? 4.3 : 3.3,
        duration: reduced ? 0 : isStart ? 620 : 480,
      });
      return;
    }

    const coords = routeTour.path
      .map((id) => ENTITY_BY_ID.get(id)?.anchor)
      .filter((c): c is [number, number] => Boolean(c));
    if (coords.length < 2) return;

    const lons = coords.map((c) => c[0]);
    const span = Math.max(...lons) - Math.min(...lons);
    const duration = reduced ? 0 : 850;
    if (span > 180) {
      map.easeTo({ center: coords[coords.length - 1], zoom: 2.0, duration });
      return;
    }
    const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
    for (const c of coords) bounds.extend(c);
    map.fitBounds(bounds, {
      padding: { top: 80, bottom: 80, left: 60, right: 60 },
      maxZoom: 4.5,
      duration,
    });
  }, [routeTour, mapReady]);

  const handleZoom = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      zoom: map.getZoom() + delta,
      duration: prefersReducedMotion() ? 0 : 220,
    });
  };

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      center: [38.5, 34.8],
      zoom: mapMode === '3d' ? 1.8 : 2.3,
      duration: prefersReducedMotion() ? 0 : 500,
    });
  };

  return (
    <div className={`relative h-full w-full overflow-hidden ${className ?? ''}`}>
      <div
        ref={containerRef}
        className="h-full w-full"
        role="region"
        aria-label="خريطة لعبة جسر التفاعلية"
      />

      {!hasRendered && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/70 backdrop-blur-[2px]">
          <div role="status" className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-bold text-foreground shadow-sm">
            <Loader2 className="h-4 w-4 motion-safe:animate-spin text-primary" aria-hidden="true" />
            <span>جارٍ تجهيز الخريطة…</span>
          </div>
        </div>
      )}

      <div className="pointer-events-auto absolute bottom-3 end-3 z-10 flex flex-col items-end gap-2">
        <div
          role="group"
          aria-label="وضع عرض الخريطة"
          className="inline-flex items-center rounded-xl border border-border/80 bg-card/90 p-1 shadow-md backdrop-blur-sm"
        >
          <button
            type="button"
            aria-pressed={mapMode === '2d'}
            onClick={() => onMapModeChange('2d')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
              mapMode === '2d'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>مسطّحة</span>
          </button>
          <button
            type="button"
            aria-pressed={mapMode === '3d'}
            onClick={() => onMapModeChange('3d')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
              mapMode === '3d'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span dir="ltr">3D</span>
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-border/80 bg-card/90 p-1 shadow-md backdrop-blur-sm">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={() => handleZoom(0.9)}
            aria-label="تكبير الخريطة"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={() => handleZoom(-0.9)}
            aria-label="تصغير الخريطة"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={handleRecenter}
            aria-label="العودة إلى سوريا"
            title="العودة إلى سوريا"
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
