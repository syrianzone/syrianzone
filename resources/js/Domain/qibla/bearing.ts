import kaabaCoordinates from '../../../data/kaaba.json';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface QiblaPosition extends Coordinates {
  accuracy: number;
}

export const KAABA: Readonly<Coordinates> = kaabaCoordinates;
export const RADIANS = Math.PI / 180;
export const MAX_BEARING_UNCERTAINTY = 3;
const EARTH_RADIUS_METERS = 6_371_008.8;
const MIN_ANGULAR_DISTANCE = 1e-6;

export function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

export function signedTurn(from: number, to: number): number {
  return 180 - normalizeDegrees(from - to + 180);
}

export function bearingBetween(from: Coordinates, to: Coordinates): { degrees: number; distance: number } | null {
  if (
    ![from.lat, from.lng, to.lat, to.lng].every(Number.isFinite)
    || Math.abs(from.lat) >= 90 || Math.abs(to.lat) > 90
    || Math.abs(from.lng) > 180 || Math.abs(to.lng) > 180
  ) return null;

  const start = from.lat * RADIANS;
  const end = to.lat * RADIANS;
  const delta = signedTurn(from.lng, to.lng) * RADIANS;
  const x = Math.cos(start) * Math.sin(end) - Math.sin(start) * Math.cos(end) * Math.cos(delta);
  const y = Math.sin(delta) * Math.cos(end);
  const dot = Math.sin(start) * Math.sin(end) + Math.cos(start) * Math.cos(end) * Math.cos(delta);
  const distance = Math.atan2(Math.hypot(x, y), dot);
  if (distance < MIN_ANGULAR_DISTANCE || Math.PI - distance < MIN_ANGULAR_DISTANCE) return null;

  return { degrees: normalizeDegrees(Math.atan2(y, x) / RADIANS), distance };
}

export function qiblaBearing(position: QiblaPosition): { degrees: number; uncertainty: number; distanceKm: number } | null {
  if (!Number.isFinite(position.accuracy) || position.accuracy < 0) return null;
  const bearing = bearingBetween(position, KAABA);
  if (!bearing) return null;

  const radius = position.accuracy / EARTH_RADIUS_METERS;
  const poleDistance = (90 - Math.abs(position.lat)) * RADIANS;
  if (radius >= Math.min(bearing.distance, Math.PI - bearing.distance, poleDistance)) return null;

  const sinRadius = Math.sin(radius);
  const targetError = Math.asin(Math.min(1, sinRadius / Math.sin(bearing.distance)));
  const northError = Math.asin(Math.min(1, sinRadius / Math.sin(poleDistance)));
  const uncertainty = (targetError + northError) / RADIANS;
  const distanceKm = (bearing.distance * EARTH_RADIUS_METERS) / 1000;
  return { degrees: bearing.degrees, uncertainty, distanceKm };
}
