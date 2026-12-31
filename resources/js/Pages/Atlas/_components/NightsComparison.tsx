import { Fragment } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { LIT_THRESHOLD, monthName, type NightsTimelineEntry } from '../_lib/nights';
import { formatNightsDelta, type compareNights, type NightClass, type NightIsolation } from '../_lib/nightsComparison';
import type { RecurrenceClass } from '../_lib/nightsRecurrence';
import { shareDelta, type NightsReading } from '../_lib/nightsPlaces';
import { nightsControl } from './NightsTimeline';

export function NightsDateSelect({ id, label, entries, value, disabledMonth, onSelect }: {
  id: string;
  label: string;
  entries: NightsTimelineEntry[];
  value: string;
  disabledMonth?: string;
  onSelect: (date: NightsTimelineEntry) => void;
}) {
  const years = [...new Set(entries.map(({ month }) => month.year))];

  function select(nextValue: string) {
    const entry = entries.find(({ month }) => month.ym === nextValue);
    if (entry && entry.month.ym !== disabledMonth) onSelect(entry);
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-nights-muted">
      <label htmlFor={id}>{label}</label>
      <Select value={value} onValueChange={select}>
        <SelectTrigger id={id} className="h-11 w-auto min-w-[9.5rem] max-w-full border-nights-border bg-nights-raised tabular-nums text-nights-ink focus:ring-nights-accent sm:h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((year) => (
            <SelectGroup key={year}>
              <SelectLabel>{String(year)}</SelectLabel>
              {entries.filter(({ month }) => month.year === year).map(({ month }) => (
                <SelectItem key={month.ym} value={month.ym} disabled={month.ym === disabledMonth}>{monthName(month)}</SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function NightsSplitControls({ split, onSplit, onDragging }: {
  split: number;
  onSplit: (split: number) => void;
  onDragging: (dragging: boolean) => void;
}) {
  return (
    <div className="mt-2">
      <label htmlFor="nights-split" className="text-sm text-nights-muted">{nightsCopy.splitLabel}</label>
      <input id="nights-split" type="range" dir="rtl" min={0} max={100} step={1} value={split}
        aria-valuetext={fillNightsCopy(nightsCopy.splitValueText, { split, rest: 100 - split })}
        className="sz-nights-range block touch-pan-y"
        onChange={(event) => onSplit(Number(event.target.value))}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          onDragging(true);
        }}
        onPointerUp={() => onDragging(false)} onPointerCancel={() => onDragging(false)} onLostPointerCapture={() => onDragging(false)} />
    </div>
  );
}

/** Change classes name the dates instead of "reference/selected" so swapping stays truthful. */
export function nightClassLabel(category: NightClass, baseLabel: string, selectedLabel: string) {
  switch (category) {
    case 'aOnly': return fillNightsCopy(nightsCopy.classAOnly, { date: baseLabel });
    case 'bOnly': return fillNightsCopy(nightsCopy.classBOnly, { date: selectedLabel });
    case 'both': return nightsCopy.classBoth;
    case 'neither': return nightsCopy.classNeither;
    case 'uncertain': return nightsCopy.classUncertain;
    case 'missing': return nightsCopy.classMissing;
  }
}
export const NIGHT_LEGEND_ORDER: NightClass[] = ['aOnly', 'bOnly', 'both', 'neither', 'uncertain', 'missing'];

export function NightsClassSwatch({ category }: { category: NightClass | RecurrenceClass }) {
  return (
    <span aria-hidden="true" data-category={category}
          className={`sz-nights-swatch size-3 shrink-0 rounded-sm ${category === 'missing' ? 'sz-nights-hatch' : ''}`}
          style={category === 'missing' || category === 'uncertain' ? undefined : { backgroundColor: `hsl(var(--nights-${category.toLowerCase()}))` }} />
  );
}

export function NightsChangeLegend({ result, units, isolation, onIsolate, place, baseLabel, selectedLabel }: {
  result?: ReturnType<typeof compareNights>;
  units: string;
  isolation?: NightIsolation;
  onIsolate: (isolation?: NightIsolation) => void;
  place?: string;
  baseLabel: string;
  selectedLabel: string;
}) {
  function entry(category: NightClass) {
    return (
      <>
        <NightsClassSwatch category={category} />
        <span>{nightClassLabel(category, baseLabel, selectedLabel)}</span>
        <bdi dir="ltr" className="font-semibold tabular-nums">{formatNumber(result?.counts[category], 0)}</bdi>
      </>
    );
  }

  return (
    <div className="mt-2 space-y-2 text-sm">
      <p className="text-nights-muted">
        {fillNightsCopy(nightsCopy.thresholdLine, { threshold: LIT_THRESHOLD, units })}
      </p>
      {!result && <p>{nightsCopy.changeNoData}</p>}
      {result && (
        <>
          {place && result.common > 0 && (
            <>
              <p>
                {result.counts.bOnly || result.counts.aOnly
                  ? fillNightsCopy(nightsCopy.changePlaceSummary, {
                      place,
                      lit: formatNumber(result.counts.bOnly, 0),
                      dark: formatNumber(result.counts.aOnly, 0),
                    })
                  : fillNightsCopy(nightsCopy.changePlaceNone, { place })}
              </p>
              {!result.exact && (
                <p className="text-xs text-nights-muted">
                  {fillNightsCopy(nightsCopy.changeUncertain, { count: formatNumber(result.counts.uncertain, 0) })}
                </p>
              )}
            </>
          )}
          <p>{fillNightsCopy(nightsCopy.changeCommon, { common: formatNumber(result.common, 0), total: formatNumber(result.total, 0) })}</p>
          {result.common === 0 ? <p>{nightsCopy.changeNoneCommon}</p> : (
            <>
              <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {NIGHT_LEGEND_ORDER.filter((category) => !result.exact || category !== 'uncertain').map((category) => (
                  <li key={category} className="flex min-h-8 items-center gap-2">
                    {category === 'aOnly' || category === 'bOnly' ? (
                      <button type="button" className={nightsControl + ' flex items-center gap-2 aria-pressed:border-nights-accent'}
                        aria-pressed={isolation === category} onClick={() => onIsolate(isolation === category ? undefined : category)}>
                        {entry(category)}
                      </button>
                    ) : entry(category)}
                  </li>
                ))}
              </ul>
              <p className="text-xs leading-relaxed text-nights-muted">
                {result.exact ? nightsCopy.changeExactNote : nightsCopy.changeApproxNote}
              </p>
              <p className="text-xs leading-relaxed text-nights-muted">{nightsCopy.changeMeaning}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function formatLitShare(lit: NightsReading['lit'], digits = 2) {
  if (!lit) return '';
  const low = formatNumber(lit[0] * 100, digits);
  const high = formatNumber(lit[1] * 100, digits);
  return low === high ? `${low}%` : `${low}% – ${high}%`;
}

export function formatCoverage(reading: NightsReading | undefined, regional: boolean, digits = 0) {
  if (!reading) return '';
  return regional
    ? `${formatNumber(reading.valid, 0)} / ${formatNumber(reading.total, 0)}`
    : `${formatNumber(reading.coverage * 100, digits)}%`;
}

export function NightsPairReadings({ a, b, units, differentFootprints, regional, baseLabel, selectedLabel }: {
  a?: NightsReading;
  b?: NightsReading;
  units: string;
  differentFootprints: boolean;
  regional: boolean;
  baseLabel: string;
  selectedLabel: string;
}) {
  const numeric = (a: number | null | undefined, b: number | null | undefined, digits: number, unit: string) => ({
    a: a == null ? '' : `${formatNumber(a, digits)} ${unit}`.trim(),
    b: b == null ? '' : `${formatNumber(b, digits)} ${unit}`.trim(),
    delta: a == null || b == null ? '' : formatNightsDelta(b - a, digits),
  });
  const shares = a?.lit && b?.lit ? shareDelta(a.lit, b.lit) : undefined;
  const litDelta = shares?.map((value) => formatNightsDelta(value, 1));
  const coverageA = a && a.coverage * 100;
  const coverageB = b && b.coverage * 100;
  const readings = [
    { label: nightsCopy.readoutLabel, ...numeric(a?.mean, b?.mean, regional ? 3 : 2, units), deltaUnit: units },
    {
      label: nightsCopy.litShare,
      a: formatLitShare(a?.lit ?? null), b: formatLitShare(b?.lit ?? null),
      delta: litDelta ? (litDelta[0] === litDelta[1] ? litDelta[0] : `${litDelta[0]} … ${litDelta[1]}`) : '',
      deltaUnit: nightsCopy.percentagePoint,
    },
    { label: nightsCopy.maxLabel, ...numeric(a?.max, b?.max, regional ? 2 : 0, units), deltaUnit: units },
    {
      label: nightsCopy.coverageLabel,
      a: formatCoverage(a, regional, 0), b: formatCoverage(b, regional, 0),
      delta: regional ? '' : numeric(coverageA, coverageB, 1, '').delta,
      deltaUnit: nightsCopy.percentagePoint,
    },
  ];

  return (
    <dl className="space-y-2 text-sm">
      {regional && (a || b) && (
        <div>
          <dt className="sr-only">{nightsCopy.pairMethod}</dt>
          <dd className="text-xs text-muted-foreground">
            {a && `${baseLabel} · ${a.method ? nightsCopy.placeMethodExact : nightsCopy.placeMethodApprox}`}
            {a && b && ' | '}
            {b && `${selectedLabel} · ${b.method ? nightsCopy.placeMethodExact : nightsCopy.placeMethodApprox}`}
          </dd>
        </div>
      )}
      {readings.map((row) => (
        <Fragment key={row.label}>
          <dt className="font-semibold text-foreground">{row.label}</dt>
          <dd className="space-y-0.5 border-s border-border ps-2 text-muted-foreground">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span>{baseLabel}</span>
              <bdi dir="ltr" className="tabular-nums text-foreground">{row.a}</bdi>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span>{selectedLabel}</span>
              <bdi dir="ltr" className="tabular-nums text-foreground">{row.b}</bdi>
            </div>
            {row.delta && (
              <div className="text-xs">
                {nightsCopy.diffLabel} <bdi dir="ltr" className="tabular-nums">{row.delta}</bdi> {row.deltaUnit}
              </div>
            )}
          </dd>
        </Fragment>
      ))}
      {differentFootprints && (
        <div>
          <dt className="sr-only">{nightsCopy.coverageDifference}</dt>
          <dd className="text-xs text-muted-foreground">{nightsCopy.differentFootprintsNote}</dd>
        </div>
      )}
    </dl>
  );
}
