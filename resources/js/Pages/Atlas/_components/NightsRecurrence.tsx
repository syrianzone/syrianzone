import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { formatNumber } from '@/Lib/number';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { LIT_THRESHOLD, type NightsManifest } from '../_lib/nights';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { recurrenceLegend, type NightsMonthGroup, type RecurrenceClass, type recurrenceCounts } from '../_lib/nightsRecurrence';
import { NightsClassSwatch } from './NightsComparison';
import { themedControl } from './NightsStage';

export interface NightsRecurrenceReading {
  month: number;
  group: NightsMonthGroup;
  exact?: boolean;
  counts?: ReturnType<typeof recurrenceCounts>;
}

export function nightsYearSpan(group: NightsMonthGroup) {
  return fillNightsCopy(nightsCopy.recurrenceSpan, {
    from: String(group[0].year), to: String(group[group.length - 1].year),
  });
}

export function NightsRecurrenceSummary({ reading, source }: {
  reading: NightsRecurrenceReading;
  source: NightsManifest['source'];
}) {
  const { month, group, counts } = reading;
  const available = group.filter(({ entry }) => entry).length;
  return (
    <div className="space-y-2 text-sm text-foreground">
      {counts && <p role="status" className="text-base font-semibold">
        {fillNightsCopy(nightsCopy.recurrenceHeadline, {
          count: formatNumber(counts.all, 0),
          month: SYRIAN_MONTHS_AR[month - 1],
          span: nightsYearSpan(group),
        })}
      </p>}
      <p>{fillNightsCopy(nightsCopy.thresholdLine, { threshold: LIT_THRESHOLD, units: source.units })}</p>
      <p className="text-muted-foreground">
        {fillNightsCopy(nightsCopy.recurrenceYearsAvailable, {
          available: formatNumber(available, 0), total: formatNumber(group.length, 0),
        })} · <bdi>{source.name_ar}</bdi>
      </p>
      {counts && <p className="text-xs text-muted-foreground">
        {reading.exact ? nightsCopy.recurrenceExactNote : nightsCopy.recurrenceApproxNote}
      </p>}
      <p className="text-xs leading-relaxed text-muted-foreground">{nightsCopy.recurrenceCaveat}</p>
    </div>
  );
}

export function NightsRecurrenceLegend({ reading, isolation, onIsolate }: {
  reading: NightsRecurrenceReading;
  isolation?: RecurrenceClass;
  onIsolate: (isolation?: RecurrenceClass) => void;
}) {
  if (!reading.counts) return <p className="mt-2 text-sm text-muted-foreground">{nightsCopy.recurrenceNoCounts}</p>;
  const counts = reading.counts;
  return (
    <div className="mt-2 space-y-2 text-sm">
      <Table regionLabel={nightsCopy.recurrenceTableLabel}>
        <TableHeader>
          <TableRow className="border-border hover:bg-transparent">
            <TableHead scope="col" className="whitespace-normal px-1 text-muted-foreground">{nightsCopy.recurrenceLegendHead}</TableHead>
            <TableHead scope="col" className="whitespace-normal px-1 text-muted-foreground">{nightsCopy.recurrenceLegendCells}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {recurrenceLegend(reading.group.length).filter(({ category }) => !reading.exact || category !== 'uncertain').map(({ category, label, numeric }) => (
            <TableRow key={category} className="border-border hover:bg-transparent">
              <TableHead scope="row" className="whitespace-normal p-1 text-foreground">
                <button type="button" className={themedControl + ' inline-flex items-center gap-2 text-start aria-pressed:border-primary aria-pressed:bg-primary/10'}
                  aria-label={fillNightsCopy(nightsCopy.recurrenceIsolate, { label })}
                  aria-pressed={isolation === category}
                  onClick={() => onIsolate(isolation === category ? undefined : category)}>
                  <NightsClassSwatch category={category} />
                  <bdi dir={numeric ? 'ltr' : undefined}>{label}</bdi>
                </button>
              </TableHead>
              <TableCell className="p-1"><bdi dir="ltr" className="font-semibold tabular-nums text-foreground">{formatNumber(counts[category], 0)}</bdi></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {reading.exact ? nightsCopy.recurrenceLegendNoteExact : nightsCopy.recurrenceLegendNote}
      </p>
    </div>
  );
}
