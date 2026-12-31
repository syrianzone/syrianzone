import { formatCompact, formatNumber } from '@/Lib/number';
import type { AtlasLevel, AtlasSummary } from './units';

/**
 * The atlas's measures: which tab each sits under, how a value maps to a
 * colour class, and how it is written. The definitions (label, unit, kind,
 * scale) and the class breaks come from the `atlas_indicators` table through
 * the summary; nothing here recomputes a break, so the legend, the map fills
 * and the list's bars cannot disagree (doc 05 § atlas_indicators).
 */
export type AtlasIndicator = AtlasSummary['indicators'][number];

export type MeasureGroup = 'population' | 'displacement' | 'climate' | 'admin';

/** The tabs and, under each, the measures the map can be coloured by (doc 06 § The sidebar). */
export const GROUPS: readonly { id: MeasureGroup; label: string; measures: readonly string[] }[] = [
  { id: 'population', label: 'السكان', measures: ['population_total', 'density', 'population_modelled', 'density_modelled'] },
  { id: 'displacement', label: 'النزوح والعودة', measures: ['idps', 'idp_returnees', 'abroad_arrivals', 'idp_share'] },
  { id: 'climate', label: 'المناخ', measures: ['rainfall_season_mm', 'rainfall_pct_normal', 'temperature_now_c', 'us_aqi'] },
  { id: 'admin', label: 'الإدارة', measures: ['admin_units', 'subdistricts', 'area_km2'] },
];

export const DEFAULT_MEASURE = 'population_total';

/** Sources read live through `/api/v1/atlas/environment`, never stored: governorates only. */
const LIVE_SOURCES = new Set(['open-meteo-weather', 'open-meteo-air']);

export function isLive(indicator: Pick<AtlasIndicator, 'source'>): boolean {
  return LIVE_SOURCES.has(indicator.source);
}

export function groupOf(measure: string): MeasureGroup | null {
  return GROUPS.find((group) => group.measures.includes(measure))?.id ?? null;
}

/** The measures a summary can draw, by tab, in the tab's order; a tab with none is left out. */
export function measureGroups(indicators: readonly AtlasIndicator[]) {
  const byKey = new Map(indicators.map((indicator) => [indicator.key, indicator]));
  return GROUPS.map((group) => ({
    ...group,
    indicators: group.measures
      .map((key) => byKey.get(key))
      .filter((indicator): indicator is AtlasIndicator => indicator !== undefined && indicator.breaks !== null),
  })).filter((group) => group.indicators.length > 0);
}

/** The class breaks of a measure at a level: empty for a measure that is no map fill. */
export function breaksOf(indicator: AtlasIndicator, level: AtlasLevel): number[] {
  return indicator.breaks?.[level] ?? [];
}

/**
 * The class a value falls in: how many breaks it reaches. Breaks
 * `[60, 85, 115, 140]` give 5 classes, `< 60` being 0 and `≥ 140` being 4; the
 * US AQI's `[51, 101, 151, 201, 301]` give its 6 categories. Null for no value.
 */
export function classOf(value: number | null | undefined, breaks: readonly number[]): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  let cls = 0;
  for (const edge of breaks) {
    if (value >= edge) cls++;
  }
  return cls;
}

/** One colour class: the same token as a map fill, a swatch or a bar. */
export interface Swatch {
  fill: string;
  bg: string;
}

// Spelled out in full so Tailwind generates every class (app.css § atlas).
const SEQUENTIAL: readonly Swatch[] = [
  { fill: 'fill-atlas-seq-1', bg: 'bg-atlas-seq-1' },
  { fill: 'fill-atlas-seq-2', bg: 'bg-atlas-seq-2' },
  { fill: 'fill-atlas-seq-3', bg: 'bg-atlas-seq-3' },
  { fill: 'fill-atlas-seq-4', bg: 'bg-atlas-seq-4' },
  { fill: 'fill-atlas-seq-5', bg: 'bg-atlas-seq-5' },
];

/** Low to high: dry to wet. */
const DIVERGING: readonly Swatch[] = [
  { fill: 'fill-atlas-div-dry-2', bg: 'bg-atlas-div-dry-2' },
  { fill: 'fill-atlas-div-dry-1', bg: 'bg-atlas-div-dry-1' },
  { fill: 'fill-atlas-div-mid', bg: 'bg-atlas-div-mid' },
  { fill: 'fill-atlas-div-wet-1', bg: 'bg-atlas-div-wet-1' },
  { fill: 'fill-atlas-div-wet-2', bg: 'bg-atlas-div-wet-2' },
];

const AQI: readonly Swatch[] = [
  { fill: 'fill-atlas-aqi-1', bg: 'bg-atlas-aqi-1' },
  { fill: 'fill-atlas-aqi-2', bg: 'bg-atlas-aqi-2' },
  { fill: 'fill-atlas-aqi-3', bg: 'bg-atlas-aqi-3' },
  { fill: 'fill-atlas-aqi-4', bg: 'bg-atlas-aqi-4' },
  { fill: 'fill-atlas-aqi-5', bg: 'bg-atlas-aqi-5' },
  { fill: 'fill-atlas-aqi-6', bg: 'bg-atlas-aqi-6' },
];

/** Slow to fast (/atlas/telecom): warm to the maps hue, so the dots read on the card at both ends. */
const SPEED: readonly Swatch[] = [
  { fill: 'fill-atlas-speed-1', bg: 'bg-atlas-speed-1' },
  { fill: 'fill-atlas-speed-2', bg: 'bg-atlas-speed-2' },
  { fill: 'fill-atlas-speed-3', bg: 'bg-atlas-speed-3' },
  { fill: 'fill-atlas-speed-4', bg: 'bg-atlas-speed-4' },
  { fill: 'fill-atlas-speed-5', bg: 'bg-atlas-speed-5' },
];

/** Vegetation condition, decline to improvement (/atlas/vegetation). */
const VEGETATION: readonly Swatch[] = [
  { fill: 'fill-atlas-veg-1', bg: 'bg-atlas-veg-1' },
  { fill: 'fill-atlas-veg-2', bg: 'bg-atlas-veg-2' },
  { fill: 'fill-atlas-veg-3', bg: 'bg-atlas-veg-3' },
  { fill: 'fill-atlas-veg-4', bg: 'bg-atlas-veg-4' },
  { fill: 'fill-atlas-veg-5', bg: 'bg-atlas-veg-5' },
];

export const NO_DATA: Swatch = { fill: 'fill-atlas-none', bg: 'bg-atlas-none' };

/** The ramp a measure is drawn in, from its lowest class to its highest. */
function rampOf(indicator: AtlasIndicator): readonly Swatch[] {
  if (indicator.kind === 'aqi') return AQI;
  // Cold is the wet end and hot the dry end: the same tokens, read the other way.
  if (indicator.kind === 'celsius_now') return [...DIVERGING].reverse();
  if (indicator.scale === 'diverging') return DIVERGING;
  if (indicator.scale === 'speed') return SPEED;
  // A long wait is the slow end.
  if (indicator.scale === 'latency') return [...SPEED].reverse();
  if (indicator.scale === 'vegetation') return VEGETATION;
  if (indicator.scale === 'vegetation_reverse') return [...VEGETATION].reverse();
  return SEQUENTIAL;
}

/**
 * The swatch of class `cls` out of `count`. A measure with fewer classes than
 * its ramp (a break that rounded onto the one before is dropped) spreads them
 * from the lightest step to the darkest, so its top class is still the strongest.
 */
export function swatchOf(indicator: AtlasIndicator, cls: number | null, count: number): Swatch {
  if (cls === null) return NO_DATA;
  const ramp = rampOf(indicator);
  if (count >= ramp.length || count <= 1) return ramp[Math.min(cls, ramp.length - 1)];
  return ramp[Math.round((cls * (ramp.length - 1)) / (count - 1))];
}

/** The swatch of a value, for a measure at a level. */
export function swatchFor(indicator: AtlasIndicator, level: AtlasLevel, value: number | null | undefined): Swatch {
  const breaks = breaksOf(indicator, level);
  return swatchOf(indicator, classOf(value, breaks), breaks.length + 1);
}

/** A value as written: digits for a `dir="ltr"` island, and the Arabic word that scales them. */
export interface Figure {
  digits: string;
  word: string;
}

const PERCENT_KINDS = new Set(['ratio', 'percent_of_normal']);
const CELSIUS_KINDS = new Set(['celsius', 'celsius_delta', 'celsius_now']);

/**
 * A value of a measure: `compact` scales large counts («5.9 مليون») for the
 * list and the legend; the card and the table give the full figure. Percent
 * and degree signs travel with the digits; the unit (`unit_ar`) does not.
 */
export function figureOf(value: number, indicator: Pick<AtlasIndicator, 'kind' | 'decimals'>, compact = false): Figure {
  if (indicator.kind === 'veg_condition') {
    const label = VEGETATION_CONDITION_NAMES[Math.round(value)] ?? '';
    return { digits: '', word: label };
  }
  if (compact && indicator.kind === 'count' && Math.abs(value) >= 1000) {
    const { value: digits, word } = formatCompact(value);
    return { digits, word };
  }
  const digits = formatNumber(value, indicator.decimals);
  if (PERCENT_KINDS.has(indicator.kind)) return { digits: `${digits}%`, word: '' };
  if (CELSIUS_KINDS.has(indicator.kind)) {
    const signed = indicator.kind === 'celsius_delta' && value > 0 ? `+${digits}` : digits;
    return { digits: `${signed}°`, word: '' };
  }
  return { digits, word: '' };
}

/** `figureOf` as plain text, for labels and screen-reader sentences. */
export function figureText(value: number, indicator: Pick<AtlasIndicator, 'kind' | 'decimals'>, compact = false): string {
  const { digits, word } = figureOf(value, indicator, compact);
  return digits && word ? `${digits} ${word}` : (word || digits);
}

/** The unit written after a value, or nothing where the sign already says it (%, °). */
export function unitOf(indicator: Pick<AtlasIndicator, 'kind' | 'unit_ar'>): string {
  if (PERCENT_KINDS.has(indicator.kind)) return '';
  if (CELSIUS_KINDS.has(indicator.kind)) return 'م';
  if (indicator.kind === 'aqi' || indicator.kind === 'veg_condition') return '';
  return indicator.unit_ar ?? '';
}

/** Rainfall against normal, by class (doc 06 § Words to avoid: no «خطر الجفاف»). */
const RAINFALL_CLASS_NAMES = ['أجفّ بكثير من المعدل', 'أجفّ من المعدل', 'قريب من المعدل', 'أرطب من المعدل', 'أرطب بكثير من المعدل'];

/** The US AQI's categories, in the EPA's order. */
export const AQI_CATEGORY_NAMES = ['جيدة', 'مقبولة', 'غير صحية للفئات الحساسة', 'غير صحية', 'غير صحية جداً', 'خطرة'];

/** FAO GIEWS / ASIS vegetation condition categories, from severe decline to major improvement. */
export const VEGETATION_CONDITION_NAMES = ['تراجع شديد', 'تراجع ملحوظ', 'ضمن المعتاد', 'أفضل من المعتاد', 'تحسن كبير'];

export interface LegendEntry {
  swatch: Swatch;
  /** The class's range, in the measure's own words. */
  label: string;
  /** A name for the class where the scale has one (AQI categories, rainfall against normal). */
  name?: string;
}

/**
 * The legend of a measure at a level: one entry per class, from the same
 * breaks as the fills. Ranges are half-open: a value on a break is in the
 * class above it.
 */
export function legendOf(indicator: AtlasIndicator, level: AtlasLevel): LegendEntry[] {
  const breaks = breaksOf(indicator, level);
  if (breaks.length === 0) return [];
  const count = breaks.length + 1;
  const text = (value: number) => figureText(value, indicator, true);
  const below = (value: number) => (indicator.kind === 'aqi' ? value - 1 : value);

  return Array.from({ length: count }, (_, cls) => {
    if (indicator.kind === 'veg_condition') {
      return { swatch: swatchOf(indicator, cls, count), label: VEGETATION_CONDITION_NAMES[cls] ?? '' };
    }

    let label: string;
    if (indicator.kind === 'aqi') {
      label = cls === 0 ? `0–${below(breaks[0])}` : cls === count - 1 ? `${breaks[cls - 1]} فأكثر` : `${breaks[cls - 1]}–${below(breaks[cls])}`;
    } else if (cls === 0) {
      label = `أقل من ${text(breaks[0])}`;
    } else if (cls === count - 1) {
      label = `${text(breaks[cls - 1])} فأكثر`;
    } else {
      label = `${text(breaks[cls - 1])} – ${text(breaks[cls])}`;
    }

    const name =
      indicator.kind === 'aqi' ? AQI_CATEGORY_NAMES[cls]
        : indicator.kind === 'percent_of_normal' && count === RAINFALL_CLASS_NAMES.length ? RAINFALL_CLASS_NAMES[cls]
          : undefined;

    return { swatch: swatchOf(indicator, cls, count), label, name };
  });
}

/** The AQI category of a reading, or null without one. */
export function aqiCategory(aqi: number | null | undefined): string | null {
  const cls = classOf(aqi, [51, 101, 151, 201, 301]);
  return cls === null ? null : AQI_CATEGORY_NAMES[cls];
}

/**
 * A unit's place among `ids` by a measure, highest first: «3 من 70». Units
 * without a value are not ranked; null when the unit has none.
 */
export function rankOf(unitId: string, ids: readonly string[], values: Readonly<Record<string, number>>): { rank: number; of: number } | null {
  if (values[unitId] === undefined) return null;
  const ranked = ids.filter((id) => values[id] !== undefined).sort((a, b) => values[b] - values[a]);
  return { rank: ranked.indexOf(unitId) + 1, of: ranked.length };
}
