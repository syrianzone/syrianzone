import maplibregl, { type ExpressionSpecification, type FilterSpecification, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ensureRtlTextPlugin } from '@/Components/map/rtlText';
import type { Town } from '@/Domain/atlas/towns';
import { ATLAS_MAP, GOVERNORATE_SHAPES, pathCoordinates, unproject } from './geometry';
import { LightLayer } from './lightLayer';
import { lightRamp } from './lightPalette';
import { FINE } from './townLights';

const NAME_FONT = ['IBM Plex Sans Arabic Bold'];
/** How far from the pointer a town still answers, in pixels. */
const NEAR = { mouse: 12, touch: 22 };
const TILT = 48;
/** The governorates' cities and Qamishli: the names on the whole country, so that a suburb never stands for its city. */
const CITIES = new Set(['C1001', 'C1007', 'C2528', 'C2987', 'C3480', 'C3871', 'C4360', 'C4564', 'C5086', 'C5221', 'C5710', 'C5993', 'C6147']);
const CITY = 10_000_000;

const line = (coordinates: [number, number][][]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'MultiLineString' as const, coordinates } });
const closed = (rings: [number, number][][]) => rings.map((ring) => [...ring, ring[0]]);
const country = pathCoordinates(ATLAS_MAP.outline);
/** Everything that is not Syria. */
const OUTSIDE = {
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'Polygon' as const, coordinates: [[[-20, 0], [90, 0], [90, 65], [-20, 65], [-20, 0]], ...closed(country)] },
};

const { left, right, top, bottom } = ATLAS_MAP.outlineBounds;
const [west, south] = unproject(left, bottom);
const [east, north] = unproject(right, top);
const BOUNDS: maplibregl.LngLatBoundsLike = [west, south, east, north];

/** MapLibre reads `hsl(1, 2%, 3%)`; the stage's tokens are written without the commas. */
function stageColors(style: CSSStyleDeclaration) {
  return (token: string, alpha = 1) => {
    const [h, s, l] = style.getPropertyValue(`--nights-${token}`).trim().split(/\s+/);
    return `hsla(${h}, ${s}, ${l}, ${alpha})`;
  };
}

/** Roads fade in from the zoom where they start to help. */
function road(id: string, classes: string[], from: number, width: number, color: string): StyleSpecification['layers'][number] {
  return {
    id,
    type: 'line',
    source: 'streets',
    'source-layer': 'transportation',
    minzoom: from,
    filter: ['in', ['get', 'class'], ['literal', classes]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': color,
      'line-opacity': ['interpolate', ['linear'], ['zoom'], from, 0, from + 1.2, 1],
      'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], from, width * 0.5, 14, width * 3.2],
    },
  };
}

/** Which names a zoom shows. The open town always has its name. */
const nameFilter = (open: number): FilterSpecification =>
  ['any', ['==', ['id'], open], ['>=', ['get', 'weight'], ['step', ['zoom'], CITY, 7, 40000, 8, 15000, 9, 6000, 10, 2500, 11, 400, 12, 0]]];

/** The open town's name is placed first, and clear of its ring. */
const nameLayout = (open: number) => ({
  'symbol-sort-key': ['case', ['==', ['id'], open], -2 * CITY, ['-', 0, ['get', 'weight']]] satisfies ExpressionSpecification,
  'text-radial-offset': ['case', ['==', ['id'], open], 1.5, 0.55] satisfies ExpressionSpecification,
});

function mapStyle(color: ReturnType<typeof stageColors>, towns: Town[]): StyleSpecification {
  const weight: ExpressionSpecification = ['get', 'weight'];
  return {
    version: 8,
    glyphs: '/fonts/map/{fontstack}/{range}.pbf',
    sources: {
      streets: { type: 'vector', url: 'https://tiles.basemaps.cartocdn.com/vector/carto.streets/v1/tiles.json' },
      outside: { type: 'geojson', data: OUTSIDE },
      border: { type: 'geojson', data: line(closed(country)) },
      governorates: { type: 'geojson', data: line(pathCoordinates(ATLAS_MAP.governorateLines)) },
      chosen: { type: 'geojson', data: line([]) },
      towns: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: towns.map((town, i) => ({
            type: 'Feature',
            id: i,
            properties: { name: town.name, weight: town.population + (CITIES.has(town.code) ? CITY : 0) },
            geometry: { type: 'Point', coordinates: unproject(town.x, town.y) },
          })),
        },
      },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': color('surface') } },
      { id: 'rivers', type: 'line', source: 'streets', 'source-layer': 'waterway', filter: ['==', ['get', 'class'], 'river'], paint: { 'line-color': color('ramp-1', 0.75), 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 2.5] } },
      { id: 'water', type: 'fill', source: 'streets', 'source-layer': 'water', paint: { 'fill-color': color('ramp-0') } },
      road('streets-small', ['minor', 'service'], 11.5, 0.5, color('ink', 0.1)),
      road('streets', ['secondary', 'tertiary'], 9, 0.7, color('ink', 0.13)),
      road('roads', ['motorway', 'trunk', 'primary'], 6.4, 0.9, color('ink', 0.17)),
      { id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': color('bg'), 'fill-antialias': false } },
      { id: 'governorates', type: 'line', source: 'governorates', paint: { 'line-color': color('land-line', 0.55), 'line-width': 0.8, 'line-dasharray': [3, 3] } },
      { id: 'border', type: 'line', source: 'border', paint: { 'line-color': color('outline', 0.75), 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.1, 11, 2] } },
      { id: 'chosen', type: 'line', source: 'chosen', layout: { 'line-join': 'round' }, paint: { 'line-color': color('ink'), 'line-width': 2 } },
      {
        id: 'towns',
        type: 'circle',
        source: 'towns',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8.5, 1, 12, 3],
          'circle-color': ['case', ['boolean', ['feature-state', 'back'], false], color('accent'), color('ink')],
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 8.2, 0, 9.4, 0.75],
          'circle-pitch-alignment': 'map',
        },
      },
      {
        id: 'names',
        type: 'symbol',
        source: 'towns',
        filter: nameFilter(-1),
        layout: {
          'text-field': ['get', 'name'],
          'text-font': NAME_FONT,
          'text-size': ['interpolate', ['linear'], ['zoom'], 5, ['step', weight, 12, CITY, 13], 10, ['step', weight, 13, 10000, 15, 100000, 18], 13, ['step', weight, 14, 10000, 17, 100000, 21]],
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          // Far out, a suburb gives way to its city.
          'text-padding': ['interpolate', ['linear'], ['zoom'], 5, 12, 9, 7],
          ...nameLayout(-1),
        },
        paint: { 'text-color': color('ink'), 'text-halo-color': color('bg', 0.9), 'text-halo-width': 1.8, 'text-halo-blur': 0.4 },
      },
    ],
  };
}

export interface TownMap {
  readonly map: maplibregl.Map;
  readonly light: LightLayer;
  /** The town under a point of the canvas, of those that answer. */
  pick(point: maplibregl.Point, touch: boolean, answers?: (town: Town) => boolean): Town | null;
  /** The whole country, as far out as the map goes. */
  home(animate: boolean): void;
  /** Whether the whole country is shown as `home` leaves it. */
  isHome(): boolean;
  zoomBy(levels: number): void;
  flyTo(town: Town, duration: number): void;
  /** Colours the dots of the towns whose light was back by a month since the first returns; until then, of all that came back. */
  markBack(month: number): void;
  /** Outlines a governorate and brings it into view, where it stays when the map is resized. */
  frame(governorate: string, animate: boolean): void;
}

/** The dark map of `/atlas/my-town` and of the returned lights on `/atlas/nights`: real roads and Arabic names under NASA's light. Resolves once it is drawn. */
export function createTownMap(container: HTMLElement, towns: Town[]): Promise<TownMap> {
  ensureRtlTextPlugin();
  const css = getComputedStyle(container);
  const color = stageColors(css);
  const ramps = new Uint8Array([...lightRamp(css, 'steady'), ...lightRamp(css, 'returned')]);
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const map = new maplibregl.Map({
    container,
    style: mapStyle(color, towns),
    bounds: BOUNDS,
    fitBoundsOptions: { padding: 22 },
    maxZoom: 14,
    maxPitch: 60,
    attributionControl: false,
    dragRotate: false,
    // One finger scrolls the page on a phone, two move the map.
    cooperativeGestures: touch,
    locale: {
      'Map.Title': 'خريطة ضوء الليل في سوريا',
      'CooperativeGesturesHandler.MobileHelpText': 'حرّك الخريطة بإصبعين',
    },
  });
  map.touchZoomRotate.disableRotation();
  const light = new LightLayer(FINE, ramps);

  const name = (town: Town | null) => {
    const open = town ? towns.indexOf(town) : -1;
    map.setFilter('names', nameFilter(open));
    for (const [property, value] of Object.entries(nameLayout(open))) map.setLayoutProperty('names', property, value);
  };

  // The date and the legend stand in the empty corner south-east of the border; a phone's map is too narrow for that, so they stand under it.
  const cameraFor = (bounds: maplibregl.LngLatBoundsLike, bottom: number) =>
    map.cameraForBounds(bounds, { padding: { top: 22, left: 22, right: 22, bottom } });
  const homeCamera = () => cameraFor(BOUNDS, container.clientWidth < 500 ? 84 : 22);
  let atHome = true;
  /** The governorate that is kept in view, until somebody moves the map. */
  let framed: string | null = null;
  const outline = (governorate: string | null) => {
    const shape = governorate && GOVERNORATE_SHAPES.get(governorate);
    map.getSource<maplibregl.GeoJSONSource>('chosen')?.setData(line(shape ? closed(pathCoordinates(shape.d)) : []));
  };

  const home = (animate: boolean) => {
    const camera = homeCamera();
    if (!camera) return;
    name(null);
    atHome = true;
    framed = null;
    outline(null);
    map.setMinZoom((camera.zoom ?? 5) - 0.2);
    map.flyTo({ ...camera, pitch: 0, bearing: 0, duration: animate ? 1800 : 0 });
  };
  const frame = (governorate: string, animate: boolean) => {
    const box = GOVERNORATE_SHAPES.get(governorate)?.focus;
    const camera = box && cameraFor([unproject(box.x, box.y + box.h), unproject(box.x + box.w, box.y)], 110);
    if (!camera) return;
    outline(governorate);
    atHome = false;
    framed = governorate;
    map.flyTo({ ...camera, pitch: 0, bearing: 0, duration: animate ? 1400 : 0 });
  };
  const letGo = () => {
    atHome = false;
    framed = null;
  };
  map.on('movestart', ({ originalEvent }) => {
    if (originalEvent) letGo();
  });
  // A map that lost its graphics resizes once more while its style is gone; `openTownMap()` then has it replaced.
  let lost = false;
  map.on('webglcontextlost', () => {
    lost = true;
  });
  map.on('resize', () => {
    if (lost) return;
    if (atHome) return home(false);
    map.setMinZoom((homeCamera()?.zoom ?? 5) - 0.2);
    if (framed) frame(framed, false);
  });
  const zoomBy = (levels: number) => {
    letGo();
    map.zoomTo(map.getZoom() + levels);
  };

  const pick = (point: maplibregl.Point, byTouch: boolean, answers: (town: Town) => boolean = () => true) => {
    const reach = byTouch ? NEAR.touch : NEAR.mouse;
    const found = map.queryRenderedFeatures([[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]], { layers: ['names', 'towns'] });
    // Far out many places share a few pixels: the largest answers. Close in, the nearest does.
    const far = map.getZoom() < 9;
    const score = (town: Town) => (far ? -town.population : map.project(unproject(town.x, town.y)).dist(point));
    return found.map(({ id }) => towns[Number(id)]).filter(answers).reduce<Town | null>((best, town) => (!best || score(town) < score(best) ? town : best), null);
  };

  const markBack = (month: number) => {
    if (lost) return;
    towns.forEach(({ relit }, id) => {
      if (relit) map.setFeatureState({ source: 'towns', id }, { back: relit.monthsAfter <= month });
    });
  };

  const flyTo = (town: Town, duration: number) => {
    name(town);
    letGo();
    map.flyTo({ center: unproject(town.x, town.y), zoom: container.clientWidth < 500 ? 9.6 : 10, pitch: TILT, duration, curve: 1.3 });
  };

  return new Promise((resolve, reject) => {
    // A missing road tile must not stop the light: only a style that never loads does.
    map.once('style.load', () => {
      try {
        map.addLayer(light, 'streets-small');
      } catch (error) {
        map.remove();
        reject(error);
        return;
      }
      markBack(Infinity);
      home(false);
      resolve({ map, light, pick, home, zoomBy, flyTo, frame, markBack, isHome: () => atHome });
    });
  });
}
