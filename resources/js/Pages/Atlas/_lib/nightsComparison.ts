import type { NightsSeries } from './nights';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import { formatNumber } from '@/Lib/number';
import { LIT_THRESHOLD, thresholdBit, nightsMonthGroup, type NightsMonth, type NightsTimelineEntry } from './nights';

export const NIGHT_CLASSES = ['neither', 'both', 'aOnly', 'bOnly', 'uncertain', 'missing'] as const;
export type NightClass = typeof NIGHT_CLASSES[number];
export type NightIsolation = 'aOnly' | 'bOnly';
export const NO_NIGHT_CATEGORY = 255;

export function thresholdBins(values: readonly number[]) {
  const bins: ('below' | 'above' | 'uncertain')[] = ['below'];
  let lower = 0;
  for (let code = 1; code < 255; code += 1) {
    const upper = code === 254 ? Infinity : Math.sqrt(values[code] * values[code + 1]);
    // A tie on the upper boundary belongs to this bin only for an even code.
    const entirelyBelow = upper < LIT_THRESHOLD || (upper === LIT_THRESHOLD && code % 2 !== 0);
    bins.push(lower >= LIT_THRESHOLD ? 'above' : entirelyBelow ? 'below' : 'uncertain');
    lower = upper;
  }
  return bins;
}

export function classifyNightPair(a: number, b: number, bins: ReturnType<typeof thresholdBins>): NightClass {
  if (a === 255 || b === 255) return 'missing';
  const base = bins[a];
  const selected = bins[b];
  return classifyThresholdPair(base, selected);
}

function classifyThresholdPair(base: string, selected: string): NightClass {
  if (base === 'uncertain' || selected === 'uncertain') return 'uncertain';
  if (base === 'above') return selected === 'above' ? 'both' : 'aOnly';
  return selected === 'above' ? 'bOnly' : 'neither';
}

interface NightFrame {
  codes: Uint8Array;
  threshold?: Uint8Array;
  month: Pick<NightsMonth, 'inside_cells'>;
}

export function compareNights(a: NightFrame, b: NightFrame, bins: ReturnType<typeof thresholdBins>, offsets?: readonly number[]) {
  const total = offsets?.length ?? a.month.inside_cells;
  if (a.month.inside_cells !== b.month.inside_cells || a.codes.length !== b.codes.length) {
    throw new Error('Night lights comparison requires a fixed footprint.');
  }
  const cells = new Uint8Array(a.codes.length).fill(NO_NIGHT_CATEGORY);
  const counts: Record<NightClass, number> = { neither: 0, both: 0, aOnly: 0, bOnly: 0, uncertain: 0, missing: 0 };
  let common = 0;
  let validA = 0;
  let validB = 0;
  const exact = Boolean(a.threshold && b.threshold);
  for (let offset = 0; offset < (offsets?.length ?? cells.length); offset += 1) {
    const i = offsets?.[offset] ?? offset;
    const category = exact && a.codes[i] !== 255 && b.codes[i] !== 255
      ? classifyThresholdPair(thresholdBit(a.threshold!, i) ? 'above' : 'below', thresholdBit(b.threshold!, i) ? 'above' : 'below')
      : classifyNightPair(a.codes[i], b.codes[i], bins);
    if (a.codes[i] !== 255) validA += 1;
    if (b.codes[i] !== 255) validB += 1;
    if (category === 'missing') continue;
    cells[i] = NIGHT_CLASSES.indexOf(category);
    counts[category] += 1;
    common += 1;
  }
  if (common > total) throw new Error('Night lights comparison exceeded its footprint.');
  counts.missing = total - common;
  return { cells, counts, common, total, exact, differentFootprints: common !== validA || common !== validB };
}

export function formatNightsDelta(delta: number, digits = 4) {
  if (delta === 0) return '0';
  const magnitude = Math.abs(delta);
  const precision = Math.min(20, Math.max(digits, Math.ceil(-Math.log10(magnitude)) + 1));
  return (delta < 0 ? '−' : '+') + formatNumber(magnitude, precision);
}

export const NIGHTS_COMPARISON_VIEWS = ['swipe', 'change'] as const;
export type NightsComparisonView = typeof NIGHTS_COMPARISON_VIEWS[number];

export interface NightsSelection {
  series?: NightsSeries;
  month?: string;
  base?: string;
  view: 'single' | 'recurrence' | NightsComparisonView;
  split: number;
  gov?: string;
}

export const NIGHTS_DEFAULT_SPLIT = 50;
const PATH = '/atlas/nights';
const SELECTION_PARAMS = ['series', 'month', 'base', 'view', 'split', 'gov'] as const;

export function defaultReference(entries: readonly NightsTimelineEntry[], selected: NightsTimelineEntry) {
  return entries.find(({ calendar }) => calendar === selected.calendar - 12) ??
    entries.findLast(({ calendar }) => calendar < selected.calendar) ??
    entries.find(({ calendar }) => calendar > selected.calendar);
}

export function restoreNightsSelection(params: URLSearchParams, entries: readonly NightsTimelineEntry[], skipped?: readonly { ym: string }[], series?: NightsSeries) {
  const requested = params.get('month');
  const current = entries.find(({ month }) => month.ym === requested);
  const unavailable = requested !== null && !current;
  const selected = current ?? entries.at(-1);
  const month = selected?.month.ym;
  const base = entries.find((entry) => entry.month.ym === params.get('base') && entry.month.ym !== month)?.month.ym;
  const view = params.get('view');
  const gov = GOVERNORATES.find(({ id }) => id === params.get('gov'))?.id;
  const rawSplit = params.get('split')?.trim() ?? '';
  const split = /^[-+]?\d+$/.test(rawSplit) && Number.isFinite(Number(rawSplit))
    ? Math.max(0, Math.min(100, Number(rawSplit))) : NIGHTS_DEFAULT_SPLIT;
  const selection: NightsSelection = !unavailable && base && (view === 'swipe' || view === 'change')
    ? { month, base, view, split: view === 'swipe' ? split : NIGHTS_DEFAULT_SPLIT }
    : { month, view: 'single', split: NIGHTS_DEFAULT_SPLIT };
  if (!unavailable && view === 'recurrence' && selected && nightsMonthGroup(entries, selected.month.month, skipped).length >= 2) {
    selection.view = 'recurrence';
  }
  if (gov) selection.gov = gov;
  if (series) selection.series = series;
  return { selection, unavailable, hasSelection: SELECTION_PARAMS.some((key) => params.has(key)) };
}

export function shareNightsParams(selection: NightsSelection) {
  const params = new URLSearchParams();
  if (selection.series) params.set('series', selection.series);
  if (selection.month) params.set('month', selection.month);
  if (selection.view === 'recurrence') params.set('view', selection.view);
  if (selection.base && (selection.view === 'change' || selection.view === 'swipe')) {
    params.set('base', selection.base);
    params.set('view', selection.view);
    if (selection.view === 'swipe') params.set('split', String(selection.split));
  }
  if (selection.gov) params.set('gov', selection.gov);
  return params;
}

export function nightsShareUrl(origin: string, selection: NightsSelection) {
  const url = new URL(PATH, origin);
  url.search = shareNightsParams(selection).toString();
  return url.href;
}

export function updateNightsUrl(href: string, selection: NightsSelection) {
  const url = new URL(href);
  const desired = shareNightsParams(selection);
  for (const key of SELECTION_PARAMS) {
    const value = desired.get(key);
    const previous = url.searchParams.getAll(key);
    if (value === null && previous.length) url.searchParams.delete(key);
    else if (value !== null && (previous.length !== 1 || previous[0] !== value)) url.searchParams.set(key, value);
  }
  return url.href;
}
