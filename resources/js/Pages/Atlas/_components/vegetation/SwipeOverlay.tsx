import { useRef, type PointerEvent } from 'react';
import { MoveHorizontal } from 'lucide-react';

export const SWIPE_EDGE_INSET = 2;

/**
 * Interactive vertical swipe divider rendered over the AtlasMap stage in
 * Before/After comparison mode: right side shows the reference ("قبل") frame,
 * left side shows the newer ("بعد") frame, matching `/atlas/nights`.
 */
export function SwipeOverlay({
  split,
  beforeLabel,
  afterLabel,
  onSplit,
}: {
  /** Visual position as a percentage from the left edge of the map. */
  split: number;
  beforeLabel: string;
  afterLabel: string;
  onSplit: (next: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    onSplit(Math.round(Math.max(SWIPE_EDGE_INSET, Math.min(100 - SWIPE_EDGE_INSET, pct))));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromClientX(event.clientX);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    event.preventDefault();
    updateFromClientX(event.clientX);
  };

  return (
    <div ref={containerRef} dir="ltr" className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* Corner date pills */}
      <div dir="rtl" className="absolute right-2.5 top-2.5 rounded-md border border-border/80 bg-card/90 px-2 py-0.5 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur-sm">
        قبل: {beforeLabel}
      </div>
      <div dir="rtl" className="absolute left-2.5 top-2.5 rounded-md border border-border/80 bg-card/90 px-2 py-0.5 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur-sm">
        بعد: {afterLabel}
      </div>

      {/* Draggable vertical divider */}
      <div
        role="presentation"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        style={{ left: `${split}%` }}
        className="pointer-events-auto absolute inset-y-0 -translate-x-1/2 cursor-ew-resize touch-none px-3"
      >
        <div className="mx-auto h-full w-0.5 bg-foreground shadow-[0_0_0_1px_hsl(var(--card))]" />
        <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-card bg-foreground text-card shadow-md">
          <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
