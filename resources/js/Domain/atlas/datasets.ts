import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import type { AtlasDataset } from './units';

/**
 * The releases behind the atlas's figures, and how the page cites them: each
 * gets an entry in the sources section (anchored `#source-<source>`) and a
 * number that every figure from it carries, so values and sources match one
 * to one.
 */

/** The order sources are listed and numbered in: population first, then climate, then administration. */
const SOURCE_ORDER = ['dtm-baseline', 'worldpop', 'wfp-rainfall', 'era5-climate', 'admin-divisions'];

/** The live layer's sources: fetched, never stored, so they are not datasets (AtlasLive). */
export const LIVE_SOURCES = [
  {
    source: 'open-meteo-weather',
    publisher_ar: 'Open-Meteo',
    title_ar: 'الطقس الآن وتوقعات الغد عند مراكز المحافظات',
    landing_url: 'https://open-meteo.com/en/docs',
    licence: 'CC BY 4.0',
    method_ar: 'قراءة نموذجية للطقس الحالي، تُحدَّث كل 10 دقائق، عند مركز كل محافظة، أو عند أكبر تجمع سكاني في المنطقة عند فتح بطاقتها.',
    caveat_ar: 'قراءة من نماذج الطقس العددية وليست من محطة رصد.',
  },
  {
    source: 'open-meteo-air',
    publisher_ar: 'Open-Meteo، اعتماداً على خدمة كوبرنيكوس لمراقبة الغلاف الجوي (CAMS)',
    title_ar: 'جودة الهواء الآن عند مراكز المحافظات',
    landing_url: 'https://open-meteo.com/en/docs/air-quality-api',
    licence: 'CC BY 4.0',
    method_ar: 'مؤشر جودة الهواء الأمريكي (US AQI) وتركيز الجسيمات الدقيقة والغبار، تُحدَّث كل ساعة.',
    caveat_ar: 'تقدير نموذجي (CAMS) وليس قياساً من محطة أرضية.',
  },
] as const;

export type LiveSource = (typeof LIVE_SOURCES)[number];

/** A source's anchor in the sources section. */
export function sourceAnchor(source: string): string {
  return `source-${source}`;
}

/** The datasets in citation order, then any source the order does not name. */
export function orderedDatasets(datasets: readonly AtlasDataset[]): AtlasDataset[] {
  const rank = (source: string) => {
    const index = SOURCE_ORDER.indexOf(source);
    return index === -1 ? SOURCE_ORDER.length : index;
  };
  return [...datasets].sort((a, b) => rank(a.source) - rank(b.source) || a.source.localeCompare(b.source));
}

/** Each source's citation number: the datasets in order, then the live sources. */
export function citationNumbers(datasets: readonly AtlasDataset[]): Map<string, number> {
  const sources = [...orderedDatasets(datasets).map((dataset) => dataset.source), ...LIVE_SOURCES.map((live) => live.source)];
  return new Map(sources.map((source, index) => [source, index + 1]));
}

/** Figures that are estimates by their method, not counts: the legend, the card and the table say «تقدير». */
export const ESTIMATE_SOURCES = new Set(['dtm-baseline', 'worldpop']);

/** One sentence on how an estimated source's figures were made, under the measure picker. */
export const ESTIMATE_NOTES: Record<string, string> = {
  'dtm-baseline': 'أرقام تقديرية جمعتها المنظمة الدولية للهجرة من مخبرين رئيسيين، وليست تعداداً سكانياً.',
  worldpop: 'تقدير نموذجي من WorldPop يوزّع السكان بحسب المباني المرصودة، مستقل عن تقديرات المنظمة الدولية للهجرة ولا يرصد النزوح والعودة الأخيرة.',
};

function monthYear(part: string): string | null {
  const match = part.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!match) return null;
  const [, year, month, day] = match;
  const name = SYRIAN_MONTHS_AR[Number(month) - 1];
  if (!name) return null;
  return day ? `${Number(day)} ${name} ${year}` : `${name} ${year}`;
}

/**
 * A reference period in Arabic: «أيلول 2026», «30 تموز 2025», or a range
 * «1 أيلول 2026 – 30 تشرين الثاني 2026». Anything else is returned as it is.
 */
export function periodAr(period: string | null | undefined): string {
  if (!period) return '';
  const parts = period.split('/').map(monthYear);
  if (parts.some((part) => part === null)) return period;
  return parts.join(' – ');
}
