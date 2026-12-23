import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { formatNumber } from '@/Lib/number';
import { monthName, type NightsManifest, type NightsMonth, type NightsTimelineEntry } from '../_lib/nights';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import type { nightsMonthlyRows } from '../_lib/nightsCsv';
import { nightsMethodology } from '../_lib/nightsMethodology';
import { formatCoverage, formatLitShare } from './NightsComparison';
import { NightsQuality } from './NightsQuality';
import { NightsYears } from './NightsYears';

const SUMMARY = 'flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-3 font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden';
const CHEVRON = <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />;

/** Everything a reader can check behind the lights tabs, folded under one heading. */
export function NightsMore({ manifest, rows, place, current, hasDetail, canDownload, onDownload, onSelectMonth, years, quality }: {
  manifest: NightsManifest;
  rows: ReturnType<typeof nightsMonthlyRows>;
  place?: string;
  current?: NightsMonth;
  hasDetail: boolean;
  canDownload: boolean;
  onDownload: () => void;
  onSelectMonth: (entry: NightsTimelineEntry) => void;
  years?: Omit<ComponentProps<typeof NightsYears>, 'className' | 'manifest'>;
  quality?: Omit<ComponentProps<typeof NightsQuality>, 'className'>;
}) {
  const { source, grid, display } = manifest;
  const regional = place !== undefined;
  return (
    <section aria-labelledby="nights-more" className="mt-10">
      <h2 id="nights-more" className="scroll-mt-24 border-b border-border pb-2 font-display text-xl font-bold text-foreground">{nightsCopy.moreTitle}</h2>
      {years && <NightsYears {...years} className={SUMMARY} manifest={manifest} />}
      {quality && <NightsQuality {...quality} className={SUMMARY} />}
      {current && (
        <details className="group border-b border-border">
          <summary className={SUMMARY}>{nightsCopy.dataMonths}{CHEVRON}</summary>
          {regional && <p className="pb-2 text-sm text-muted-foreground">{fillNightsCopy(nightsCopy.dataGovNote, { place })}</p>}
          <div className="pb-2">
            <Button type="button" variant="outline" disabled={!canDownload} onClick={onDownload}>{nightsCopy.downloadCsv}</Button>
          </div>
          <Table regionLabel={nightsCopy.monthsTableLabel}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{nightsCopy.colMonth}</TableHead>
                <TableHead scope="col">{nightsCopy.colMean} <bdi dir="ltr">({source.units})</bdi></TableHead>
                <TableHead scope="col">{nightsCopy.colLit}</TableHead>
                <TableHead scope="col">{nightsCopy.colMax} <bdi dir="ltr">({source.units})</bdi></TableHead>
                <TableHead scope="col">{nightsCopy.colCoverage}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ entry, reading }) => (
                <TableRow key={entry.month.ym} className={entry.month === current ? 'bg-muted/35' : undefined}>
                  <TableHead scope="row">
                    <button type="button" className="min-h-11 whitespace-nowrap text-primary underline underline-offset-4"
                      aria-current={entry.month === current ? 'date' : undefined} onClick={() => onSelectMonth(entry)}>{monthName(entry.month)}</button>
                  </TableHead>
                  <TableCell>
                    <bdi dir="ltr">{formatNumber(reading?.mean, regional ? 4 : 2)}</bdi>
                    {regional && reading?.mean != null && !reading.method && <span className="ms-2 text-xs text-muted-foreground">{nightsCopy.approximate}</span>}
                  </TableCell>
                  <TableCell><bdi dir="ltr">{formatLitShare(reading?.lit ?? null, regional ? 2 : 1)}</bdi></TableCell>
                  <TableCell><bdi dir="ltr">{formatNumber(reading?.max, regional ? 3 : 0)}</bdi></TableCell>
                  <TableCell><bdi dir="ltr">{formatCoverage(reading, regional)}</bdi></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </details>
      )}
      <details className="group border-b border-border">
        <summary className={SUMMARY}>{nightsCopy.sourceTitle}{CHEVRON}</summary>
        <div className="max-w-prose space-y-2 pb-4 text-sm leading-relaxed text-muted-foreground">
          <p>
            <a href={source.url} className="font-semibold text-primary underline underline-offset-4">{source.name_ar}</a>
            {' · '}<bdi dir="ltr">DOI: {source.doi}</bdi>{' · '}{source.licence_ar}
          </p>
          <p>{nightsCopy.sourceSatellite} <bdi dir="ltr">{source.satellite ?? 'Suomi NPP'}</bdi> · {nightsCopy.sourceInstrument} <bdi dir="ltr">{source.instrument ?? 'VIIRS'}</bdi></p>
          <p>{manifest.method_ar}</p>
          {manifest.report && <a className="inline-flex min-h-11 items-center text-primary underline underline-offset-4" href={manifest.report.asset} download>{nightsCopy.sourceReport}</a>}
          <p>
            {fillNightsCopy(nightsMethodology.resolutionLead, { resolution: source.resolution })}{' '}
            <bdi dir="ltr">{formatNumber(grid.cell_lon, 2)}° × {formatNumber(grid.cell_lat, 2)}°</bdi>.
            {hasDetail && nightsMethodology.detailNote}
            {nightsMethodology.resolutionRest}
          </p>
          <p>{nightsMethodology.regionalNote}</p>
          <p>{nightsMethodology.scaleLead} <bdi dir="ltr">{display.min}–{display.max} {source.units}</bdi> {nightsMethodology.scaleTail}</p>
        </div>
      </details>
    </section>
  );
}
