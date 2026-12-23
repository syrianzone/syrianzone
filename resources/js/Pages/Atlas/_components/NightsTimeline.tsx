import { useMemo, useState, type CSSProperties, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { formatNumber } from '@/Lib/number';
import { nightsCopy } from '../_lib/nightsCopy';
import { monthName, nearestMonth, radianceTrend, timelineKeyIndex, type NightsTimelineEntry } from '../_lib/nights';

export const nightsControl = 'min-h-11 rounded-lg border border-nights-border bg-nights-raised px-2 text-sm text-nights-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent disabled:opacity-50';

const CHART_HEIGHT = 110;
const CHART_TOP = 14;
const CHART_PLOT = CHART_HEIGHT - CHART_TOP - 14;

export function NightsTimeline({ entries, index, reference, means, units, playing, canPlay, onSelect, onPlay, onScrub }: {
  entries: NightsTimelineEntry[];
  index: number;
  reference?: NightsTimelineEntry;
  means?: readonly (number | null)[];
  units: string;
  playing: boolean;
  canPlay: boolean;
  onSelect: (entry: NightsTimelineEntry, announce?: boolean) => void;
  onPlay: () => void;
  onScrub: () => void;
}) {
  const [hover, setHover] = useState<number>();
  const trend = useMemo(() => radianceTrend(entries, means), [entries, means]);
  const current = entries[index];
  const last = entries.length - 1;
  const span = entries[last]?.offset ?? 0;
  const active = trend.points[index];
  const hovered = hover !== undefined ? entries[hover] : undefined;
  const hoverPoint = hover !== undefined ? trend.points[hover] : undefined;
  const measure = (position: number) => (means ? means[position] ?? entries[position]?.month.mean_radiance : entries[position]?.month.mean_radiance);
  const activeValue = measure(index);
  const basePoint = reference && trend.points[entries.indexOf(reference)];
  const firstYear = entries[0]?.month.year ?? 0;
  const lastYear = entries[last]?.month.year ?? firstYear;
  const years = useMemo(() => new Set(entries.map(({ month }) => month.year)), [entries]);
  const tickStep = Math.max(1, Math.ceil((lastYear - firstYear) / 4));
  const y = (point: number | undefined) => point === undefined ? 0 : CHART_TOP + point * CHART_PLOT;
  const path = trend.points.map((point, position) => {
    if (!point) return '';
    const { x, y: vertical, beginsSegment } = point;
    const command = beginsSegment ? 'M' : 'L';
    const solitary = beginsSegment && (trend.points[position + 1]?.beginsSegment ?? true);
    return `${command}${x * 1000},${y(vertical)}${solitary ? 'h0.01' : ''}`;
  }).join(' ');

  function entryAt(clientX: number, element: HTMLDivElement) {
    const rect = element.getBoundingClientRect();
    return nearestMonth(entries, span * (rect.right - clientX) / rect.width);
  }

  function scrubPlot(event: PointerEvent<HTMLDivElement>) {
    const entry = entryAt(event.clientX, event.currentTarget);
    if (entry) onSelect(entry);
  }

  return (
    <div className="min-w-0 border-t border-nights-border pt-3" dir="rtl">
      <div className="flex flex-wrap items-center gap-2">
        {!reference && (
          <button type="button" className={`${nightsControl} inline-flex items-center gap-1.5 px-3`} onClick={onPlay} disabled={!canPlay}>
            {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            {playing ? nightsCopy.timelinePause : nightsCopy.timelinePlay}
          </button>
        )}
        <button type="button" className={nightsControl + ' min-w-11'} aria-label={nightsCopy.timelinePrev} title={nightsCopy.timelinePrev}
          disabled={index <= 0} onClick={() => onSelect(entries[index - 1], true)}>
          <ChevronRight className="mx-auto size-4" aria-hidden="true" />
        </button>
        <button type="button" className={nightsControl + ' min-w-11'} aria-label={nightsCopy.timelineNext} title={nightsCopy.timelineNext}
          disabled={index >= last} onClick={() => onSelect(entries[index + 1], true)}>
          <ChevronLeft className="mx-auto size-4" aria-hidden="true" />
        </button>
        <div className="ms-auto flex items-center gap-1.5 text-sm text-nights-muted">
          <label htmlFor="nights-year">{nightsCopy.timelineYear}</label>
          <Select
            value={current ? String(current.month.year) : undefined}
            disabled={years.size < 2}
            onValueChange={(value) => {
              if (!current) return;
              const year = Number(value);
              const entry = nearestMonth(entries, year * 12 + current.month.month - 1 - entries[0].calendar, year);
              if (entry) onSelect(entry, true);
            }}
          >
            <SelectTrigger
              id="nights-year"
              className="h-11 w-auto min-w-[5.5rem] border-nights-border bg-nights-raised tabular-nums text-nights-ink focus:ring-nights-accent sm:h-9"
            >
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent>
              {current && Array.from({ length: lastYear - firstYear + 1 }, (_, step) => {
                const year = firstYear + step;
                return <SelectItem key={year} value={String(year)} disabled={!years.has(year)}>{year}</SelectItem>;
              })}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs text-nights-muted">
        <span>{nightsCopy.timelineChartTitle}</span>
        <span className="tabular-nums">
          {hovered
            ? <>{monthName(hovered.month)} · <bdi dir="ltr">{formatNumber(hover === undefined ? null : measure(hover), 2)} {units}</bdi></>
            : activeValue != null
              ? <>{monthName(current.month)} · <bdi dir="ltr">{formatNumber(activeValue, 2)} {units}</bdi></>
              : <bdi dir="ltr">{trend.points.some(Boolean) && `${formatNumber(trend.ceiling)} ${units}`}</bdi>}
        </span>
      </div>

      <div className="sz-nights-plot relative min-w-0 touch-pan-y" aria-hidden="true" hidden={!current}
        onPointerDown={(event) => {
          if (entries.length < 2 || event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          scrubPlot(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            scrubPlot(event);
            return;
          }
          if (event.pointerType === 'touch' || entries.length < 2) return;
          const entry = entryAt(event.clientX, event.currentTarget);
          setHover(entry ? entries.indexOf(entry) : undefined);
        }}
        onPointerLeave={() => setHover(undefined)}>
        <span className="absolute bottom-0 end-1 text-xs text-nights-muted">0</span>
        <svg viewBox={`0 0 1000 ${CHART_HEIGHT}`} preserveAspectRatio="none" className="block w-full overflow-visible" style={{ height: CHART_HEIGHT }}>
          <path d={`M0,${CHART_TOP + CHART_PLOT}H1000`} className="stroke-nights-muted" vectorEffect="non-scaling-stroke" />
          <path d={path} fill="none" strokeLinecap="round" className="stroke-nights-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
        {basePoint && (
          <div className="absolute inset-y-0 w-px bg-nights-muted" style={{ insetInlineStart: `${(1 - basePoint.x) * 100}%` }}>
            <span className="absolute start-1/2 size-2.5 rounded-full border-2 border-nights-ink bg-nights-bg"
              style={{ top: y(basePoint.y), transform: 'translate(50%, -50%)' }} />
          </div>
        )}
        {hovered && hoverPoint && hover !== index && (
          <div className="absolute inset-y-0 w-px bg-nights-muted/70" style={{ insetInlineStart: `${(1 - hoverPoint.x) * 100}%` }}>
            <span className="absolute start-1/2 size-2 rounded-full bg-nights-muted"
              style={{ top: y(hoverPoint.y), transform: 'translate(50%, -50%)' }} />
          </div>
        )}
        {active && (
          <div className="absolute inset-y-0 w-px bg-nights-accent" style={{ insetInlineStart: `${(1 - active.x) * 100}%` }}>
            <span className="absolute start-1/2 size-2.5 rounded-full bg-nights-accent"
              style={{ top: y(active.y), transform: 'translate(50%, -50%)' }} />
          </div>
        )}
      </div>
      <label htmlFor="nights-month-slider" className="sr-only">
        {reference ? nightsCopy.timelineSliderLabelCompare : nightsCopy.timelineSliderLabel}
      </label>
      <input id="nights-month-slider" type="range" dir="rtl" min={0} max={span || 1} step={1}
        disabled={entries.length < 2} value={current?.offset ?? 0} aria-valuetext={current && monthName(current.month)}
        className="sz-nights-range block" style={{ '--sz-range-progress': `${span > 0 ? current.offset / span * 100 : 0}%` } as CSSProperties}
        onPointerDown={onScrub}
        onKeyDown={(event) => {
          const next = timelineKeyIndex(event.key, index, last);
          if (next === undefined) return;
          event.preventDefault();
          onSelect(entries[next], true);
        }}
        onChange={(event) => {
          const entry = nearestMonth(entries, Number(event.target.value));
          if (entry) onSelect(entry);
        }}
      />
      {current && (
        <div className="sz-nights-plot relative h-4 text-xs tabular-nums text-nights-muted" aria-hidden="true">
          {entries.filter((entry, pos) =>
            pos === 0 || pos === last ||
            (entry.month.month === 1 && (entry.month.year - firstYear) % tickStep === 0 &&
              entry.offset > span * 0.13 && entry.offset < span * 0.87),
          ).filter((entry, pos) => pos === 0 || entry.month.year !== firstYear).map((entry) => (
            <span key={entry.month.ym} className="absolute top-0" style={{
              insetInlineStart: `${span ? entry.offset / span * 100 : 0}%`,
              transform: entry.offset === 0 ? undefined : entry.offset === span ? 'translateX(100%)' : 'translateX(50%)',
            }}>{entry.month.year}</span>
          ))}
        </div>
      )}
    </div>
  );
}
