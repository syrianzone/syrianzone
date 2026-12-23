import telecom from '../../../../data/atlas-telecom.json';
import type { AtlasIndicator } from '../indicators';
import type { AtlasLevel, AtlasUnit } from '../units';

/**
 * The speed-test figures of /atlas/telecom: medians per governorate and
 * district from one quarter of Ookla's open data, built by
 * `scripts/atlas/build-telecom.mjs`. They are drawn, listed and written with
 * the atlas's own indicator helpers, so each measure is an `AtlasIndicator`.
 */
export type Network = 'mobile' | 'fixed';
export type TelecomMeasure = 'mobile_download' | 'fixed_download' | 'mobile_latency' | 'fixed_latency';
export type TelecomUnit = Pick<AtlasUnit, 'id' | 'governorate_id' | 'name_ar'> & { level: AtlasLevel };

type Values = Readonly<Record<string, number>>;

export const QUARTER = telecom.quarter;
export const MIN_TESTS = telecom.min_tests;
export const NATIONAL = telecom.national;
export const UNITS = telecom.units as readonly TelecomUnit[];
/** Every column of the data, keyed `<network>_<figure>`, then by unit id. */
export const VALUES = telecom.values as Record<string, Values>;

/** How the map is drawn: the tests themselves, or a figure per unit. */
export type View = 'dots' | AtlasLevel;

export const VIEWS: readonly { id: View; label: string }[] = [
  { id: 'dots', label: 'النقاط' },
  { id: 'governorate', label: 'المحافظات' },
  { id: 'district', label: 'المناطق' },
];

export function isView(value: unknown): value is View {
  return VIEWS.some((view) => view.id === value);
}

export const NETWORK_LABELS: Record<Network, string> = { mobile: 'الشبكة الخلوية', fixed: 'الثابت وWi-Fi' };

function indicator(key: TelecomMeasure, label_ar: string): AtlasIndicator {
  const latency = key.endsWith('latency');
  const breaks = telecom.breaks[key];
  return {
    key,
    group: 'telecom',
    source: 'ookla',
    label_ar,
    unit_ar: latency ? 'ملّي ثانية' : 'ميغابت/ث',
    kind: latency ? 'latency' : 'speed',
    scale: latency ? 'latency' : 'speed',
    // One set of round numbers for every level, so a colour means the same speed in all views.
    breaks: { governorate: breaks, district: breaks },
    decimals: latency ? 0 : 1,
  };
}

export const MEASURES: Record<TelecomMeasure, AtlasIndicator> = {
  mobile_download: indicator('mobile_download', 'سرعة التنزيل: الخلوي'),
  fixed_download: indicator('fixed_download', 'سرعة التنزيل: الثابت وWi-Fi'),
  mobile_latency: indicator('mobile_latency', 'زمن الاستجابة: الخلوي'),
  fixed_latency: indicator('fixed_latency', 'زمن الاستجابة: الثابت وWi-Fi'),
};

export const MEASURE_ORDER = Object.keys(MEASURES) as TelecomMeasure[];
export const DEFAULT_TELECOM_MEASURE: TelecomMeasure = 'mobile_download';

export function isTelecomMeasure(value: unknown): value is TelecomMeasure {
  return typeof value === 'string' && Object.hasOwn(MEASURES, value);
}

export function networkOf(measure: TelecomMeasure): Network {
  return measure.startsWith('mobile') ? 'mobile' : 'fixed';
}

export function isLatency(measure: TelecomMeasure): boolean {
  return measure.endsWith('latency');
}

/** Best first: the highest speed or the shortest wait; units without a figure last. */
export function compareUnits(measure: TelecomMeasure, a: string, b: string): number {
  const values = VALUES[measure];
  const sign = isLatency(measure) ? 1 : -1;
  if (values[a] === undefined || values[b] === undefined) {
    return Number(values[a] === undefined) - Number(values[b] === undefined);
  }
  return sign * (values[a] - values[b]);
}

/** A unit's place among its level, best first: «3 من 14». Null without a figure. */
export function placeOf(measure: TelecomMeasure, unit: TelecomUnit): { rank: number; of: number } | null {
  if (VALUES[measure][unit.id] === undefined) return null;
  const ranked = UNITS.filter((other) => other.level === unit.level && VALUES[measure][other.id] !== undefined)
    .map((other) => other.id)
    .sort((a, b) => compareUnits(measure, a, b));
  return { rank: ranked.indexOf(unit.id) + 1, of: ranked.length };
}
