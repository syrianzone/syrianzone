import { GOVERNORATE_SHAPES } from './geometry';

/** `?f=all`: the whole country, although a unit is picked. */
const WHOLE_COUNTRY = 'all';

/** The `f` parameter of an atlas link. A picked unit implies its governorate, so the whole country has to be said. */
export function focusParam(focused: string | null, selectedId: string | null): string | null {
  return focused ?? (selectedId === null ? null : WHOLE_COUNTRY);
}

/** The governorate a link focuses: its own `f`, else the governorate of the picked unit. */
export function focusFromParam(f: string | null, unit: { governorate_id: string } | undefined): string | null {
  if (f === WHOLE_COUNTRY) return null;
  if (f !== null && GOVERNORATE_SHAPES.has(f)) return f;
  return unit?.governorate_id ?? null;
}
