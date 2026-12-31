import { useMemo, useRef, type KeyboardEvent, type PointerEvent, type MouseEvent, type RefObject } from 'react';
import {
  SEASON_LABELS, addMonths, gregorianText, hijriText, seasonOf, utc, viewRange, weekdayName,
  type WheelEvent, type WheelState,
} from '../_lib/yearWheel';
import { WHEEL_FONT, WHEEL_VIEW_BOX, dayAtPoint, dayPath, wheelMarkup } from '../_lib/yearWheelSvg';
import type { WheelZoom } from '../_lib/useWheelZoom';

/** The interactive wheel: tap, drag or use the keys to choose a day. */
export default function WheelStage({ stageRef, state, events, ramadan, selected, today, onSelect, zoom }: {
  stageRef: RefObject<HTMLDivElement | null>;
  state: WheelState;
  /** The dates to draw, hidden categories left out. */
  events: WheelEvent[];
  ramadan: boolean;
  selected: number;
  today: number;
  onSelect: (day: number) => void;
  zoom: WheelZoom;
}) {
  const range = viewRange(state.v);
  const [from, to] = range;
  const markup = useMemo(() => wheelMarkup(state, events, { ramadan }), [state, events, ramadan]);
  // How far the mouse dragged a zoomed wheel: a drag is not a choice of a day.
  const dragged = useRef(0);

  const dayUnder = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return dayAtPoint((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.width, range);
  };
  const choose = (e: MouseEvent<SVGSVGElement>) => {
    const day = dayUnder(e);
    if (day !== null && day !== selected) onSelect(day);
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!e.buttons) return;
    if (zoom.zoom === 1) return choose(e);
    if (e.pointerType !== 'mouse') return;
    dragged.current += Math.abs(e.movementX) + Math.abs(e.movementY);
    stageRef.current?.scrollBy(-e.movementX, -e.movementY);
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const zoomKeys: Record<string, () => void> = { '+': zoom.zoomIn, '=': zoom.zoomIn, '-': zoom.zoomOut, 0: zoom.reset };
    const days: Record<string, number> = {
      ArrowLeft: selected + 1, ArrowUp: selected + 1, ArrowRight: selected - 1, ArrowDown: selected - 1,
      PageUp: addMonths(selected, 1), PageDown: addMonths(selected, -1), Home: from, End: to,
    };
    if (e.key in zoomKeys) zoomKeys[e.key]();
    else if (e.key in days) onSelect(Math.min(to, Math.max(from, days[e.key])));
    else return;
    e.preventDefault();
  };

  const onDay = events.filter((e) => e.start <= selected && e.end >= selected);
  const caption = onDay.length
    ? onDay[0].name + (onDay.length > 1 ? ` +${onDay.length - 1}` : '')
    : `فصل ${SEASON_LABELS[seasonOf(selected)]}`;
  const spoken = [
    `${weekdayName(selected)} ${gregorianText(selected)} ${utc(selected).getUTCFullYear()}`,
    `${hijriText(selected, state.off, true)} هـ`,
    ...onDay.map((e) => e.name),
  ].join('، ');

  return (
    <div className="grid gap-1.5">
      <div ref={stageRef} className="yw yw-stage mx-auto w-full max-w-[min(860px,62vh)] rounded-xl">
        <svg
          viewBox={WHEEL_VIEW_BOX}
          fontFamily={WHEEL_FONT}
          textAnchor="middle"
          direction="rtl"
          role="slider"
          tabIndex={0}
          aria-label="اختر يوماً من السنة"
          aria-valuemin={1}
          aria-valuemax={to - from + 1}
          aria-valuenow={selected - from + 1}
          aria-valuetext={spoken}
          className="rounded-xl focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-4 focus-visible:outline-ring"
          onPointerDown={() => { dragged.current = 0; }}
          onPointerMove={onPointerMove}
          onClick={(e) => { if (dragged.current <= 6) choose(e); }}
          onDoubleClick={() => (zoom.canZoomOut ? zoom.reset() : zoom.zoomIn())}
          onKeyDown={onKeyDown}
        >
          <g dangerouslySetInnerHTML={{ __html: markup }} />
          {today >= from && today <= to && (
            <path d={dayPath(today, range)} fill="none" stroke="hsl(var(--primary))" strokeWidth={2.5} />
          )}
          <path d={dayPath(selected, range, 497)} fill="hsl(var(--foreground) / .14)" stroke="hsl(var(--foreground))" strokeWidth={3} />
          <rect x={315} y={504} width={370} height={126} rx={22} fill="hsl(var(--secondary))" />
          <g fill="hsl(var(--secondary-foreground))">
            <text x={500} y={546} fontSize={32} fontWeight={700}>{`${weekdayName(selected)} ${gregorianText(selected)}`}</text>
            <text x={500} y={581} fontSize={27} fontWeight={700}>{hijriText(selected, state.off)}</text>
            <text x={500} y={614} fontSize={Math.min(23, 640 / caption.length)}>{caption}</text>
          </g>
        </svg>
      </div>
      <p className="text-center text-xs text-muted-foreground sm:hidden">
        اضغط أي يوم للتفاصيل، أو قرّب بأصبعين / زر التكبير لقراءة الأيام.
      </p>
    </div>
  );
}
