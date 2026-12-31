import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from './nightsCopy';
import { cellValue, nightsCellBox } from './nightsHistory';
import { monthName, type NightsManifest } from './nights';

/**
 * Where a picked cell sits, in reader words.
 * `byCell` is the inverted governorate index (`invertPlaces`): offsets inside
 * Syria that do not belong to a governorate sheet get coordinates instead.
 */
export function cellPlaceLabel(manifest: NightsManifest, byCell: ReadonlyMap<number, string>, offset: number) {
  const slug = byCell.get(offset);
  const governorate = slug ? GOVERNORATES_BY_ID[slug] : undefined;
  if (governorate) return { place: governorate.nameAr, label: governorate.nameAr };
  const box = nightsCellBox(manifest.grid, offset);
  const { west, east, north, south, frame_width, frame_height } = manifest.grid;
  const lon = west + (box.x + box.w / 2) / frame_width * (east - west);
  const lat = north - (box.y + box.h / 2) / frame_height * (north - south);
  return {
    place: undefined,
    label: fillNightsCopy(nightsCopy.cellLabelCoord, { lat: formatNumber(lat, 2), lon: formatNumber(lon, 2) }),
  };
}

/**
 * Invert `placeIndex.offsets` once per grid so a picked cell resolves to a
 * governorate slug in O(1) instead of scanning fourteen arrays.
 */
export function invertPlaces(places: ReadonlyMap<string, readonly number[]>) {
  const byCell = new Map<number, string>();
  for (const [slug, offsets] of places) {
    for (const offset of offsets) byCell.set(offset, slug);
  }
  return byCell;
}

export interface NightsHoverReading {
  offset: number;
  code: number;
  value: number | null;
  /** `نحو 0.95` style text, ready for the tooltip. */
  text: string;
  place?: string;
  placeLabel: string;
  /** Percent change against a comparison month, when both values are positive. */
  delta?: { percent: number; month: string };
}

export function hoverReading(
  manifest: NightsManifest,
  byCell: ReadonlyMap<number, string>,
  codes: Uint8Array,
  offset: number,
  compare?: { codes: Uint8Array; month: ReturnType<typeof monthName> },
): NightsHoverReading {
  const code = codes[offset] ?? manifest.lut.nodata;
  const value = code === manifest.lut.nodata ? null : manifest.lut.values[code] ?? 0;
  const { place, label } = cellPlaceLabel(manifest, byCell, offset);
  let delta: NightsHoverReading['delta'];
  if (compare && value !== null && code !== 0) {
    const baseCode = compare.codes[offset];
    const base = baseCode === undefined || baseCode === manifest.lut.nodata ? null : manifest.lut.values[baseCode] ?? 0;
    if (base !== null && base > 0) {
      delta = { percent: (value - base) / base * 100, month: compare.month };
    }
  }
  return {
    offset,
    code,
    value,
    text: code === manifest.lut.nodata ? nightsCopy.hoverNoData : cellValue(code, manifest),
    place,
    placeLabel: label,
    delta,
  };
}
