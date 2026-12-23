import { ChevronDown } from 'lucide-react';
import { formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { LIT_THRESHOLD } from '../_lib/nights';
import type { NightsReading } from '../_lib/nightsPlaces';
import type { TopRegion } from '../_lib/nightsTop';
import { formatLitShare } from './NightsComparison';

export interface NightsYearlyChange {
  percent: number;
  month: string;
}

const percentText = (percent: number) => formatNumber(Math.abs(percent), Math.abs(percent) >= 10 ? 0 : 1);

export function NightsReadout({
  reading, scopeLabel, units, gov, yearly,
  top, onPickRegion, loading,
}: {
  reading?: NightsReading;
  scopeLabel: string;
  units: string;
  gov: boolean;
  yearly?: NightsYearlyChange;
  top: TopRegion[];
  onPickRegion: (slug: string) => void;
  loading: boolean;
}) {
  const mean = reading?.mean;
  return (
    <section aria-labelledby="nights-readout-title" className="min-w-0 space-y-3">
      <div>
        <h2 id="nights-readout-title" className="text-sm font-semibold text-muted-foreground">
          {nightsCopy.readoutLabel}
        </h2>
        <p className="text-xs text-muted-foreground">
          {scopeLabel} · {nightsCopy.readoutUnitNote}
        </p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <bdi dir="ltr" className="sz-nights-date text-4xl font-bold leading-none tabular-nums text-foreground sm:text-5xl">
            {mean === null || mean === undefined ? '—' : formatNumber(mean, gov ? 3 : 2)}
          </bdi>
          {mean !== null && mean !== undefined && (
            <bdi dir="ltr" className="text-sm text-muted-foreground">{units}</bdi>
          )}
        </p>
        {yearly ? (
          <p className="mt-1 text-sm font-semibold text-primary">
            {fillNightsCopy(
              yearly.percent >= 0.05 ? nightsCopy.yoyUp : yearly.percent <= -0.05 ? nightsCopy.yoyDown : nightsCopy.yoyFlat,
              { percent: percentText(yearly.percent), month: yearly.month },
            )}
          </p>
        ) : !loading && mean !== undefined ? (
          <p className="mt-1 text-xs text-muted-foreground">{nightsCopy.yoyNoData}</p>
        ) : null}
      </div>

      <div className="space-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-muted-foreground">{nightsCopy.litShare}</span>
          <bdi dir="ltr" className="font-semibold tabular-nums text-foreground">
            {reading?.lit ? formatLitShare(reading.lit, gov ? 2 : 1) : '—'}
          </bdi>
        </p>
        <p className="text-xs text-muted-foreground">
          {fillNightsCopy(nightsCopy.litRule, { threshold: LIT_THRESHOLD, units })}
        </p>
      </div>

      {top.length > 0 && (
        <div className="border-t border-border pt-3">
          <h3 className="font-semibold text-foreground">{nightsCopy.topTitle}</h3>
          <p className="text-xs text-muted-foreground">{nightsCopy.topHint} <bdi dir="ltr">{units}</bdi></p>
          <ol className="mt-1.5 space-y-0.5">
            {top.map((row) => (
              <li key={row.slug}>
                <button
                  type="button"
                  className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-1.5 text-start text-sm text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onPickRegion(row.slug)}
                >
                  <span>{row.nameAr}</span>
                  <bdi dir="ltr" className="shrink-0 font-semibold tabular-nums text-primary">
                    {formatNumber(row.mean, 2)}
                  </bdi>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">{nightsCopy.notHours}</p>

      <details className="group border-t border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-2 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          {nightsCopy.readoutDetails}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <dl className="space-y-2 pb-1 text-sm">
          <div className="flex flex-wrap justify-between gap-x-2">
            <dt className="text-muted-foreground">{nightsCopy.maxLabel}</dt>
            <dd className="text-foreground">
              <bdi dir="ltr" className="tabular-nums">
                {formatNumber(reading?.max, gov ? 2 : 0)}
                {reading?.max !== null && reading?.max !== undefined && ` ${units}`}
              </bdi>
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-2">
            <dt className="text-muted-foreground">{nightsCopy.coverageLabel}</dt>
            <dd className="text-foreground">
              <bdi dir="ltr" className="tabular-nums">
                {reading
                  ? gov
                    ? fillNightsCopy(nightsCopy.coverageRegional, { valid: formatNumber(reading.valid, 0), total: formatNumber(reading.total, 0) })
                    : fillNightsCopy(nightsCopy.coverageOf, { valid: formatNumber(reading.valid, 0), total: formatNumber(reading.total, 0) })
                  : '—'}
              </bdi>
            </dd>
          </div>
        </dl>
        <p className="pb-1 text-xs text-muted-foreground">{nightsCopy.notArea}</p>
      </details>
    </section>
  );
}
