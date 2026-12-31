import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { LIT_THRESHOLD, type NightsManifest, type NightsTimelineEntry } from './nights';
import type { NightsReading } from './nightsPlaces';

export function nightsMonthlyRows(entries: NightsTimelineEntry[], readings?: NightsReading[]) {
  return entries.map((entry) => ({ entry, reading: readings?.[entry.gridIndex] }));
}

const columns = [
  'scope', 'ym', 'method', 'mean_nw_cm2_sr', 'max_nw_cm2_sr',
  'lit_share', 'lit_share_low', 'lit_share_high', 'threshold_nw_cm2_sr',
  'inside_cells', 'valid_share', 'source_doi', 'generated_at', 'grid_digest', 'series', 'satellite', 'instrument', 'source_product', 'source_collection',
];

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

export function nightsCsv(rows: ReturnType<typeof nightsMonthlyRows>, manifest: NightsManifest, gov?: string) {
  if (!rows.length || rows.some(({ reading }) => !reading) || (gov && !Object.hasOwn(GOVERNORATES_BY_ID, gov))) return;
  const scope = gov ?? 'syria';
  const lines = rows.map(({ entry: { month }, reading }) => [
    scope, month.ym, reading?.method ?? (gov ? 'decoded_grid' : 'manifest'), reading?.mean, reading?.max,
    !gov || reading?.method ? reading?.lit?.[0] : null, gov && !reading?.method ? reading?.lit?.[0] : null,
    gov && !reading?.method ? reading?.lit?.[1] : null,
    LIT_THRESHOLD, reading?.total, reading?.coverage, manifest.source.doi, manifest.generated_at, manifest.grid.sha256 ?? manifest.grid.packed_sha256,
    manifest.series, manifest.source.satellite, manifest.source.instrument, manifest.source.product, manifest.source.collection,
  ].map(csvCell).join(','));

  return {
    filename: `atlas-nights-${manifest.series ? manifest.series + '-' : ''}${scope}-${rows[0].entry.month.ym}-${rows.at(-1)?.entry.month.ym}.csv`,
    contents: '\uFEFF' + [columns.join(','), ...lines, ''].join('\r\n'),
  };
}

export function downloadNightsCsv(file: NonNullable<ReturnType<typeof nightsCsv>>) {
  const href = URL.createObjectURL(new Blob([file.contents], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  try {
    link.href = href;
    link.download = file.filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 0);
  }
}
