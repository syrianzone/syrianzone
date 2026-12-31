import type { FeatureCollection, Geometry, Position } from 'geojson';
import { governorateByAnyName } from '@/Domain/geography/governorates';

type Point = readonly [longitude: number, latitude: number];

export interface AlertBoundaries {
  country: FeatureCollection;
  provinces: FeatureCollection;
}

function ringContains([x, y]: Point, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[j]];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function contains(point: Point, geometry: Geometry): boolean {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return polygons.some(([outer, ...holes]) => (
    ringContains(point, outer) && !holes.some((hole) => ringContains(point, hole))
  ));
}

export function locateAlertPoint(point: Point, { country, provinces }: AlertBoundaries) {
  const inSyria = country.features.some(({ geometry }) => contains(point, geometry));
  if (!inSyria) return { inSyria, governorate: null };

  let governorate: string | null = null;
  for (const feature of provinces.features) {
    const name = feature.properties?.province_name;
    if (typeof name !== 'string' || !contains(point, feature.geometry)) continue;
    const match = governorateByAnyName(name)?.id;
    // The simplified external outlines can overlap along the city boundary.
    if (match === 'damascus') return { inSyria, governorate: match };
    governorate ??= match ?? null;
  }
  return { inSyria, governorate };
}

let boundaries: Promise<AlertBoundaries> | undefined;

export function loadAlertBoundaries(): Promise<AlertBoundaries> {
  const load = async (file: string): Promise<FeatureCollection> => {
    const response = await fetch(`/assets/population/${file}`);
    if (!response.ok) throw new Error(`Unable to load ${file}`);
    return response.json();
  };
  boundaries ??= Promise.all([load('syria_border.geojson'), load('syria_provinces_opt.geojson')])
    .then(([country, provinces]) => ({ country, provinces }))
    .catch((error: unknown) => {
      boundaries = undefined;
      throw error;
    });
  return boundaries;
}
