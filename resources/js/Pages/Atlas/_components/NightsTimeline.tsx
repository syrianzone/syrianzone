import { useMemo, type CSSProperties, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { formatNumber } from '@/Lib/number';
import { monthName, nearestMonth, radianceTrend, timelineKeyIndex, type NightsTimelineEntry } from '../_lib/nights';

export const nightsControl = 'min-h-11 rounded-lg border border-nights-border bg-nights-raised px-2 text-sm text-nights-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nights-accent disabled:opacity-50';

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
  const trend = useMemo(() => radianceTrend(entries, means), [entries, means]);
  const current = entries[index];
  const last = entries.length - 1;
  const span = entries[last]?.offset ?? 0;
  const active = trend.points[index];
  const basePoint = reference && trend.points[entries.indexOf(reference)];
  const firstYear = entries[0]?.month.year ?? 0;
  const lastYear = entries[last]?.month.year ?? firstYear;
  const years = useMemo(() => new Set(entries.map(({ month }) => month.year)), [entries]);
  const tickStep = Math.max(1, Math.ceil((lastYear - firstYear) / 4));
  const path = trend.points.map((point, position) => {
    if (!point) return '';
    const { x, y, beginsSegment } = point;
    const command = beginsSegment ? 'M' : 'L';
    const solitary = beginsSegment && (trend.points[position + 1]?.beginsSegment ?? true);
    return `${command}${x * 1000},${5 + y * 60}${solitary ? 'h0.01' : ''}`;
  }).join(' ');

  function scrubPlot(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const entry = nearestMonth(entries, span * (rect.right - event.clientX) / rect.width);
    if (entry) onSelect(entry);
  }

  return (
    <div className="min-w-0 border-t border-nights-border pt-3" dir="rtl">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${nightsControl} inline-flex items-center gap-1.5`} onClick={onPlay} disabled={!canPlay}>
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {playing ? 'إيقاف مؤقت' : 'تشغيل'}
        </button>
        <button type="button" className={nightsControl + ' min-w-11'} aria-label="الشهر السابق" title="الشهر السابق"
          disabled={index <= 0} onClick={() => onSelect(entries[index - 1], true)}>
          <ChevronRight className="mx-auto size-4" aria-hidden="true" />
        </button>
        <button type="button" className={nightsControl + ' min-w-11'} aria-label="الشهر التالي" title="الشهر التالي"
          disabled={index >= last} onClick={() => onSelect(entries[index + 1], true)}>
          <ChevronLeft className="mx-auto size-4" aria-hidden="true" />
        </button>
        <div className="ms-auto flex items-center gap-1.5 text-sm text-nights-muted">
          <label htmlFor="nights-year">السنة</label>
          <select id="nights-year" className={nightsControl + ' tabular-nums'} value={current?.month.year ?? ''} disabled={years.size < 2}
            onChange={(event) => {
              const year = Number(event.target.value);
              const entry = nearestMonth(entries, year * 12 + current.month.month - 1 - entries[0].calendar, year);
              if (entry) onSelect(entry, true);
            }}>
            {!current && <option value="">—</option>}
            {current && Array.from({ length: lastYear - firstYear + 1 }, (_, step) => {
              const year = firstYear + step;
              return <option key={year} value={year} disabled={!years.has(year)}>{year}</option>;
            })}
          </select>
        </div>
      </div>
      {current && (
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-nights-muted">
          <span>متوسط الإشعاع عبر الزمن</span>
          <bdi dir="ltr" className="tabular-nums">{trend.points.some(Boolean) && `${formatNumber(trend.ceiling)} ${units}`}</bdi>
        </div>
      )}
      <div className="sz-nights-plot relative min-w-0 touch-pan-y" aria-hidden="true" hidden={!current}
        onPointerDown={(event) => {
          if (entries.length < 2 || event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          scrubPlot(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) scrubPlot(event);
        }}>
        <span className="absolute bottom-1 end-1 text-xs text-nights-muted">0</span>
        <svg viewBox="0 0 1000 65" preserveAspectRatio="none" className="block h-[65px] w-full overflow-visible">
          <path d="M0,65H1000" className="stroke-nights-muted" vectorEffect="non-scaling-stroke" />
          <path d={path} fill="none" strokeLinecap="round" className="stroke-nights-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
        {basePoint && <div className="absolute inset-y-0 w-px bg-nights-muted" style={{ insetInlineStart: `${(1 - basePoint.x) * 100}%` }}>
          <span className="absolute start-1/2 size-2.5 rounded-full border-2 border-nights-ink bg-nights-bg" style={{ top: 5 + basePoint.y * 60, transform: 'translate(50%, -50%)' }} />
        </div>}
        {active && <div className="absolute inset-y-0 w-px bg-nights-accent" style={{ insetInlineStart: `${(1 - active.x) * 100}%` }}>
          <span className="absolute start-1/2 size-2.5 rounded-full bg-nights-accent" style={{ top: 5 + active.y * 60, transform: 'translate(50%, -50%)' }} />
        </div>}
      </div>
      <label htmlFor="nights-month-slider" className="sr-only">{reference ? 'الشهر المختار على المخطط' : 'الشهر'}</label>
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
