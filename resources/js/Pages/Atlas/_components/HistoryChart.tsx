import { useId } from 'react';
import { useUnitHistory, type AtlasRelease } from '@/Domain/atlas/api';
import { figureText, type AtlasIndicator } from '@/Domain/atlas/indicators';
import { periodAr } from '@/Domain/atlas/datasets';

/** The DTM measures every round from round 2 reports (AtlasData::HISTORY_INDICATORS). */
export const HISTORY_MEASURES = ['population_total', 'idps', 'idp_returnees', 'abroad_arrivals'] as const;

const WIDTH = 320;
const HEIGHT = 88;
const PAD_X = 6;
const PAD_Y = 10;

/** The points of a series in the chart's box, oldest on the right (the page reads right to left). */
export function chartPoints(values: readonly number[]): { x: number; y: number }[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? (WIDTH - PAD_X * 2) / (values.length - 1) : 0;
  return values.map((value, i) => ({
    x: values.length > 1 ? WIDTH - PAD_X - i * step : WIDTH / 2,
    y: PAD_Y + (1 - (value - min) / span) * (HEIGHT - PAD_Y * 2),
  }));
}

/**
 * How one DTM measure of a unit moved across the rounds: a small line, the
 * first and the newest figure in words, and every round in a table behind a
 * disclosure. The line is decoration (`aria-hidden`); the sentence and the
 * table carry the figures. Loads when the card opens; a failure says so in
 * place and nothing else.
 */
export function HistoryChart({ unitId, indicator }: { unitId: string; indicator: AtlasIndicator }) {
  const query = useUnitHistory(unitId);
  const captionId = useId();

  if (query.isPending) {
    return (
      <div>
        <p role="status" className="sr-only">جارٍ تحميل الأرقام عبر الجولات…</p>
        <div aria-hidden="true" className="h-24 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      </div>
    );
  }
  if (query.isError) {
    return <p className="text-xs text-muted-foreground">تعذّر تحميل الأرقام عبر الجولات.</p>;
  }

  const rounds = query.data.releases.filter((release) => release.values[indicator.key] !== undefined);
  if (rounds.length < 2) return null;

  const values = rounds.map((release) => release.values[indicator.key]);
  const points = chartPoints(values);
  const first = rounds[0];
  const last = rounds[rounds.length - 1];
  const change = values[0] === 0 ? null : ((values[values.length - 1] - values[0]) / values[0]) * 100;
  const roundLabel = (release: AtlasRelease) => `الجولة ${release.version.replace('round-', '')}`;

  return (
    <figure aria-labelledby={captionId}>
      <figcaption id={captionId} className="text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{indicator.label_ar} عبر جولات المسح</span>
        <span className="mt-0.5 block">
          من <span dir="ltr" className="tabular-nums">{figureText(values[0], indicator, true)}</span> في {periodAr(first.reference_period)} إلى{' '}
          <span dir="ltr" className="tabular-nums">{figureText(values[values.length - 1], indicator, true)}</span> في {periodAr(last.reference_period)}
          {change !== null && (
            <>
              {' '}(<span dir="ltr" className="tabular-nums">{`${change > 0 ? '+' : ''}${change.toFixed(1)}%`}</span>)
            </>
          )}
        </span>
      </figcaption>

      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="mt-2 h-20 w-full" aria-hidden="true" focusable="false">
        <line x1={PAD_X} x2={WIDTH - PAD_X} y1={HEIGHT - PAD_Y} y2={HEIGHT - PAD_Y} className="stroke-border" strokeWidth={1} />
        <polyline
          points={points.map((point) => `${point.x},${point.y}`).join(' ')}
          fill="none"
          className="stroke-primary"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {points.map((point, i) => (
          <circle key={rounds[i].version} cx={point.x} cy={point.y} r={i === points.length - 1 ? 3.5 : 2} className={i === points.length - 1 ? 'fill-primary' : 'fill-card stroke-primary'} strokeWidth={1.5} />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{roundLabel(first)}</span>
        <span>{roundLabel(last)}</span>
      </div>

      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-primary hover:underline">الأرقام لكل جولة</summary>
        <table className="mt-2 w-full text-start">
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="py-1 text-start font-normal">الجولة</th>
              <th scope="col" className="py-1 text-start font-normal">الشهر</th>
              <th scope="col" className="py-1 text-end font-normal">{indicator.label_ar}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {[...rounds].reverse().map((release) => (
              <tr key={release.version}>
                <td className="py-1 tabular-nums">{release.version.replace('round-', '')}</td>
                <td className="py-1">{periodAr(release.reference_period)}</td>
                <td className="py-1 text-end">
                  <span dir="ltr" className="tabular-nums">{figureText(release.values[indicator.key], indicator)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <p className="mt-2 text-[11px] text-muted-foreground">
        تغيّرت قائمة المواقع بين الجولات، فالفرق بين جولتين لا يعني حركة سكان بالضرورة. الجولة 1 استبيان مختلف فلا تُقارن.
      </p>
    </figure>
  );
}
