import { memo, useMemo, useRef, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { formatNumber } from '@/Lib/number';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { cellCalendar, cellIntensity, cellOffset, cellValue, nightsCellColor } from '../_lib/nightsHistory';
import { monthName, type NightsManifest, type NightsTimelineEntry } from '../_lib/nights';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { themedControl } from './NightsStage';
import { nightsControl } from './NightsTimeline';

export function NightsCellReading({ label, code, manifest, current, offset, mask, anchors, onChoose }: {
  label: string;
  code: number;
  manifest: NightsManifest;
  current: NightsTimelineEntry;
  offset: number;
  mask: ReadonlySet<number>;
  anchors: { id: string; nameAr: string; offset?: number }[];
  onChoose: (offset: number) => void;
}) {
  const { grid } = manifest;
  const col = offset % grid.cols;
  const row = Math.floor(offset / grid.cols);
  const intensity = cellIntensity(code, manifest);
  const anchor = anchors.find((item) => item.offset === offset);
  const directions = [
    { name: nightsCopy.cellNorth, aria: nightsCopy.cellMoveNorth, dx: 0, dy: -1 },
    { name: nightsCopy.cellEast, aria: nightsCopy.cellMoveEast, dx: 1, dy: 0 },
    { name: nightsCopy.cellSouth, aria: nightsCopy.cellMoveSouth, dx: 0, dy: 1 },
    { name: nightsCopy.cellWest, aria: nightsCopy.cellMoveWest, dx: -1, dy: 0 },
  ];

  return (
    <section aria-labelledby="nights-cell-title" className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-foreground">
      <h3 id="nights-cell-title" className="font-semibold">{label}</h3>
      <p className="text-sm text-muted-foreground">{monthName(current.month)} · {nightsCopy.cellNear}</p>
      <p className="text-lg font-semibold">
        {cellValue(code, manifest)}{intensity !== null && <> <bdi dir="ltr" className="text-sm">{manifest.source.units}</bdi></>}
      </p>
      {intensity !== null && (
        <div className="relative my-2" dir="ltr" aria-hidden="true">
          <div className="sz-nights-ramp h-2 rounded-sm" />
          <span className="absolute -top-0.5 h-3 w-1 -translate-x-1/2 rounded-sm border border-background bg-foreground"
            style={{ insetInlineStart: `${intensity * 100}%` }} />
        </div>
      )}
      <p className="text-xs text-muted-foreground">{nightsCopy.cellMeanNote}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <label htmlFor="nights-cell-anchor">{nightsCopy.cellPickAnchor}</label>
        <Select
          value={anchor?.id}
          onValueChange={(value) => {
            const next = anchors.find(({ id }) => id === value)?.offset;
            if (next !== undefined) onChoose(next);
          }}
        >
          <SelectTrigger id="nights-cell-anchor" className="h-11 w-auto min-w-[9rem] bg-card sm:h-9">
            <SelectValue placeholder={nightsCopy.cellSelected} />
          </SelectTrigger>
          <SelectContent>
            {anchors.map(({ id, nameAr, offset: anchorOffset }) => (
              <SelectItem key={id} value={id} disabled={anchorOffset === undefined}>{nameAr}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div role="group" aria-label={nightsCopy.cellMoveGroup} className="flex flex-wrap gap-1">
        {directions.map(({ name, aria, dx, dy }) => {
          const next = cellOffset(grid, col + dx, row + dy, mask);
          return <button key={name} type="button" className={themedControl} aria-label={aria}
            disabled={next === undefined} onClick={() => { if (next !== undefined) onChoose(next); }}>{name}</button>;
        })}
      </div>
    </section>
  );
}

const MISSING = nightsCopy.cellValueMissing;
const calendarArrows: Record<string, number> = { ArrowLeft: 12, ArrowRight: -12, ArrowUp: -1, ArrowDown: 1 };

export const NightsHistory = memo(function NightsHistory({ manifest, entries, codes, current, onSelect, onCompare }: {
  manifest: NightsManifest;
  entries: NightsTimelineEntry[];
  codes: readonly number[];
  current: NightsTimelineEntry;
  onSelect: (entry: NightsTimelineEntry) => void;
  onCompare: (entry: NightsTimelineEntry) => void;
}) {
  const { years, rows } = useMemo(() => cellCalendar(entries, codes), [entries, codes]);
  const ref = useRef<HTMLTableElement>(null);
  const [reference, setReference] = useState<{ date: number; year: number }>();
  const selectedRow = rows[current.month.month - 1];
  const referenceEntry = reference?.date === current.calendar ? selectedRow.find(({ year, code }) =>
    year === reference.year && code !== undefined && code !== manifest.lut.nodata && year !== current.month.year)?.entry : undefined;

  return (
    <section aria-labelledby="nights-history-title" className="min-w-0 space-y-3 lg:col-span-2">
      <h3 id="nights-history-title" className="text-xl font-semibold">{nightsCopy.cellTitle}</h3>
      <p className="text-sm text-nights-muted">{fillNightsCopy(nightsCopy.cellApprox, { units: manifest.source.units })}</p>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-nights-muted">
        <span><span aria-hidden="true">／ </span>{nightsCopy.cellOutside}</span>
        <span><span aria-hidden="true">– </span>{nightsCopy.cellGap}</span>
        <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="sz-nights-hatch size-3" />{MISSING}</span>
      </p>
      <Table ref={ref} aria-label={nightsCopy.cellCalendarLabel} className="table-fixed border-separate border-spacing-0 text-xs lg:table-auto">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="h-auto w-12 whitespace-normal px-0.5 text-nights-ink sm:w-20">{nightsCopy.cellMonth}</TableHead>
            {years.map((year) => <TableHead key={year} scope="col" className="h-auto px-0 py-1 text-center text-[0.625rem] text-nights-muted lg:text-xs">
              <bdi className="hidden sm:inline">{year}</bdi><bdi aria-hidden="true" className="sm:hidden">{String(year).slice(-2)}</bdi>
              <span className="sr-only sm:hidden">{year}</span>
            </TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((dates, index) => (
            <TableRow key={index} className={current.month.month === index + 1 ? 'bg-nights-raised hover:bg-nights-raised' : 'hover:bg-transparent'}>
              <TableHead scope="row" className="whitespace-normal px-0.5 py-0.5 text-nights-ink">{SYRIAN_MONTHS_AR[index]}</TableHead>
              {dates.map(({ year, entry, code, outside }) => {
                const value = code !== undefined ? cellValue(code, manifest) : outside ? nightsCopy.cellOutside : nightsCopy.cellGap;
                const intensity = code === undefined ? null : cellIntensity(code, manifest);
                const active = entry?.calendar === current.calendar;
                const swatch = <span aria-hidden="true" className={`mx-auto grid aspect-square w-full max-w-4 place-items-center rounded-sm text-[0.625rem] leading-none lg:max-w-5 ${code === manifest.lut.nodata ? 'sz-nights-hatch' : ''} ${active ? 'outline outline-nights-ink' : ''}`}
                  style={intensity === null ? undefined : { backgroundColor: nightsCellColor(intensity) }}>
                  {code === undefined && (outside ? '／' : '–')}
                </span>;
                return (
                  <TableCell key={year} className="px-px py-1 align-top">
                    {entry ? <>
                      <span className="block lg:hidden">{swatch}<span className="sr-only">{value}</span></span>
                      <button type="button" data-calendar={entry.calendar} tabIndex={active ? 0 : -1} aria-current={active ? 'date' : undefined}
                        aria-label={fillNightsCopy(nightsCopy.cellReadingAria, { date: monthName(entry.month), value })}
                        className="hidden w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent lg:block"
                        onClick={() => onSelect(entry)}
                        onKeyDown={(event) => {
                          const step = calendarArrows[event.key];
                          if (!step) return;
                          event.preventDefault();
                          // Vertical keys stay in the same year, horizontal keys in the same month.
                          if ((step === -1 && index === 0) || (step === 1 && index === 11)) return;
                          const next = ref.current?.querySelector<HTMLButtonElement>(`[data-calendar="${entry.calendar + step}"]`);
                          next?.focus();
                          next?.click();
                        }}>
                        {swatch}
                        {intensity !== null && <span className="block bg-nights-surface px-0.5 text-[0.625rem] text-nights-ink">
                          <bdi>{code === 0 ? nightsCopy.cellValueZero : intensity === 0 ? `< ${manifest.display.min}` : formatNumber(code === undefined ? null : manifest.lut.values[code], 1)}</bdi>
                        </span>}
                      </button>
                    </> : <>{swatch}<span className="sr-only">{value}</span></>}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ul aria-label={fillNightsCopy(nightsCopy.yearsToggle, { month: SYRIAN_MONTHS_AR[current.month.month - 1] })}
        className="grid gap-1 sm:grid-cols-3 lg:hidden">
        {selectedRow.map(({ year, entry, code, outside }) => (
          <li key={year}>
            {entry && code !== undefined ? (
              <button type="button" className={nightsControl + ' flex w-full items-center justify-between gap-2 aria-[current=date]:border-nights-accent'}
                aria-current={entry.calendar === current.calendar ? 'date' : undefined} onClick={() => onSelect(entry)}>
                <bdi>{year}</bdi><span>{cellValue(code, manifest)}</span>
              </button>
            ) : <p className="px-2 py-2 text-sm text-nights-muted"><bdi>{year}</bdi> · {outside ? nightsCopy.cellOutside : nightsCopy.cellGap}</p>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="nights-cell-reference">{nightsCopy.cellReferenceYear}</label>
          <Select
            value={referenceEntry ? String(referenceEntry.month.year) : undefined}
            onValueChange={(value) => setReference({ date: current.calendar, year: Number(value) })}
          >
            <SelectTrigger id="nights-cell-reference" className="h-11 w-auto min-w-[7rem] border-nights-border bg-nights-raised text-nights-ink focus:ring-nights-accent sm:h-9">
              <SelectValue placeholder={nightsCopy.cellChooseYear} />
            </SelectTrigger>
            <SelectContent>
              {selectedRow.map(({ year, code }) => (
                <SelectItem key={year} value={String(year)}
                  disabled={year === current.month.year || code === undefined || code === manifest.lut.nodata}>{year}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <button type="button" className={nightsControl} disabled={!referenceEntry} onClick={() => { if (referenceEntry) onCompare(referenceEntry); }}>
          {nightsCopy.cellCompare}
        </button>
        <p className="text-sm text-nights-muted">{nightsCopy.cellCompareNote}</p>
      </div>
    </section>
  );
});
