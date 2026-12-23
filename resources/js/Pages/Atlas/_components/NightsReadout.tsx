import { formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from '../_lib/nightsCopy';
import { LIT_THRESHOLD, type NightsManifest } from '../_lib/nights';
import type { NightsReading } from '../_lib/nightsPlaces';
import type { TopRegion } from '../_lib/nightsTop';
import { formatLitShare } from './NightsComparison';
import { nightsControl } from './NightsTimeline';
import type { NightClass } from '../_lib/nightsComparison';

export interface NightsYearlyChange {
  percent: number;
  month: string;
}

export interface NightsStory {
  from: string;
  to: string;
  counts: Record<NightClass, number>;
  exact: boolean;
}

const percentText = (percent: number) => formatNumber(Math.abs(percent), Math.abs(percent) >= 10 ? 0 : 1);

export function NightsReadout({
  reading, scopeLabel, units, gov, yearly, story, storyLoading, storyReady, onOpenComparison,
  top, topHint, onPickRegion, loading,
}: {
  reading?: NightsReading;
  scopeLabel: string;
  units: string;
  gov: boolean;
  yearly?: NightsYearlyChange;
  story?: NightsStory;
  storyLoading: boolean;
  storyReady: boolean;
  onOpenComparison: () => void;
  top: TopRegion[];
  topHint: boolean;
  onPickRegion: (slug: string) => void;
  loading: boolean;
}) {
  const mean = reading?.mean;
  return (
    <section aria-labelledby="nights-readout-title" className="min-w-0 space-y-3">
      <div>
        <h2 id="nights-readout-title" className="text-sm font-semibold text-nights-muted">
          {nightsCopy.readoutLabel}
        </h2>
        <p className="text-xs text-nights-muted">
          {scopeLabel} · {nightsCopy.readoutUnitNote}
        </p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <bdi dir="ltr" className="sz-nights-date text-4xl font-bold leading-none tabular-nums text-nights-ink sm:text-5xl">
            {mean === null || mean === undefined ? '—' : formatNumber(mean, gov ? 3 : 2)}
          </bdi>
          {mean !== null && mean !== undefined && (
            <bdi dir="ltr" className="text-sm text-nights-muted">{units}</bdi>
          )}
        </p>
        {yearly ? (
          <p className="mt-1 text-sm font-semibold text-nights-accent">
            {fillNightsCopy(
              yearly.percent >= 0.05 ? nightsCopy.yoyUp : yearly.percent <= -0.05 ? nightsCopy.yoyDown : nightsCopy.yoyFlat,
              { percent: percentText(yearly.percent), month: yearly.month },
            )}
          </p>
        ) : !loading && mean !== undefined ? (
          <p className="mt-1 text-xs text-nights-muted">{nightsCopy.yoyNoData}</p>
        ) : null}
      </div>

      <div className="space-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-nights-muted">{nightsCopy.litShare}</span>
          <bdi dir="ltr" className="font-semibold tabular-nums text-nights-ink">
            {reading?.lit ? formatLitShare(reading.lit, gov ? 2 : 1) : '—'}
          </bdi>
        </p>
        <p className="text-xs text-nights-muted">
          {fillNightsCopy(nightsCopy.litRule, { threshold: LIT_THRESHOLD, units })}
        </p>
      </div>

      {story && (
        <div className="rounded-xl border border-nights-border bg-nights-raised/70 p-3">
          <h3 className="text-sm font-semibold text-nights-ink">
            {fillNightsCopy(nightsCopy.storyTitle, { from: story.from })}
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-nights-muted">{nightsCopy.storyLead}</p>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-nights-muted">
            <li>
              <bdi dir="ltr" className="font-semibold text-nights-accent">{formatNumber(story.counts.bOnly, 0)}</bdi>{' '}
              {nightsCopy.storyLit}
            </li>
            <li>
              <bdi dir="ltr" className="font-semibold text-nights-accent">{formatNumber(story.counts.aOnly, 0)}</bdi>{' '}
              {nightsCopy.storyExtinguished}
            </li>
            <li>
              <bdi dir="ltr" className="font-semibold text-nights-accent">{formatNumber(story.counts.both, 0)}</bdi>{' '}
              {nightsCopy.storyStayedLit}
            </li>
          </ul>
          <p className="mt-1 text-[0.65rem] text-nights-muted">
            {fillNightsCopy(nightsCopy.storyWindow, { from: story.from, to: story.to })}
            {' · '}
            {story.exact ? nightsCopy.changeExactNote : nightsCopy.changeApproxNote}
          </p>
          <button type="button" className={nightsControl + ' mt-2 w-full'} onClick={onOpenComparison}>
            {nightsCopy.storyCta}
          </button>
        </div>
      )}
      {!story && storyReady && (
        <div className="rounded-xl border border-dashed border-nights-border p-3 text-xs text-nights-muted">
          <p>{storyLoading ? nightsCopy.storyLoading : nightsCopy.storyUnavailable}</p>
        </div>
      )}

      {top.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-nights-ink">{nightsCopy.topTitle}</h3>
          {topHint && <p className="text-xs text-nights-muted">{nightsCopy.topHint}</p>}
          <ol className="mt-1 space-y-0.5">
            {top.map((row) => (
              <li key={row.slug}>
                <button
                  type="button"
                  className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2 text-start text-sm text-nights-ink hover:bg-nights-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent"
                  onClick={() => onPickRegion(row.slug)}
                >
                  <span>{row.nameAr}</span>
                  <bdi dir="ltr" className="shrink-0 tabular-nums text-nights-accent">
                    {formatNumber(row.mean, 2)}
                    <span className="ms-1 text-[0.65rem] text-nights-muted">{units}</span>
                  </bdi>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="text-xs leading-relaxed text-nights-muted">{nightsCopy.notHours}</p>

      <details className="border-t border-nights-border">
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-nights-ink focus-visible:outline-2 focus-visible:outline-nights-accent">
          {nightsCopy.readoutDetails}
        </summary>
        <dl className="space-y-2 pb-1 text-sm">
          <div className="flex flex-wrap justify-between gap-x-2">
            <dt className="text-nights-muted">{nightsCopy.maxLabel}</dt>
            <dd className="text-nights-ink">
              <bdi dir="ltr" className="tabular-nums">
                {formatNumber(reading?.max, gov ? 2 : 0)}
                {reading?.max !== null && reading?.max !== undefined && ` ${units}`}
              </bdi>
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-2">
            <dt className="text-nights-muted">{nightsCopy.coverageLabel}</dt>
            <dd className="text-nights-ink">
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
        <p className="pb-1 text-xs text-nights-muted">{nightsCopy.notArea}</p>
      </details>
    </section>
  );
}
