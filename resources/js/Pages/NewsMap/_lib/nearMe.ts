import { GpsPermissionDeniedError, resolveGps } from '@/Domain/location/location';
import { aroundTown, loadMapTowns, nearestTown, type Where } from '@/Domain/newsMap/places';
import type { LngLat } from '@/Domain/newsMap/types';

/** The outlines of the governorates; the map draws them too, so the browser already has the file. */
export const PROVINCES = '/assets/population/syria_provinces_opt.geojson';

/** Whether a point lies inside a ring: a line drawn from it to one side crosses the ring an odd number of times. */
export function isInside([x, y]: LngLat, ring: readonly GeoJSON.Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

async function isInSyria(at: LngLat): Promise<boolean> {
  const answer = await fetch(PROVINCES);
  if (!answer.ok) throw new Error(`${PROVINCES}: ${answer.status}`);
  const file = (await answer.json()) as GeoJSON.FeatureCollection;
  return file.features.some(({ geometry }) => {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
    return polygons.some((polygon) => isInside(at, polygon[0]));
  });
}

/**
 * The place the reader stands in: the nearest town, or everything abroad for a
 * reader outside Syria. The position is used here and sent nowhere; only the
 * name of the town goes into the address of the page.
 */
export async function placeNearMe(): Promise<Where> {
  const [{ lat, lon }, { onMap }] = await Promise.all([resolveGps(), loadMapTowns()]);
  const at: LngLat = [lon, lat];
  if (!(await isInSyria(at))) return { kind: 'abroad', country: null };
  return aroundTown(nearestTown(at, onMap)!.town);
}

export const nearMeError = (error: unknown) =>
  error instanceof GpsPermissionDeniedError ? 'لم يُسمح بالوصول إلى موقعك. فعّله من إعدادات المتصفح' : 'تعذّر تحديد موقعك. حاول مرة أخرى';
