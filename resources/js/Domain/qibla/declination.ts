import { model } from 'geomagnetism';
import type { Coordinates } from './bearing';

const MODEL_START = Date.UTC(2025, 0, 1);
const MODEL_END = Date.UTC(2030, 0, 1);
const MIN_HORIZONTAL_FIELD = 6_000;

export function magneticDeclination(position: Coordinates, date = new Date()): number | null {
  const time = date.getTime();
  if (!Number.isFinite(time) || time < MODEL_START || time >= MODEL_END) return null;
  try {
    const field = model(date).point([position.lat, position.lng]);
    return Number.isFinite(field.decl) && field.h >= MIN_HORIZONTAL_FIELD ? field.decl : null;
  } catch {
    return null;
  }
}
