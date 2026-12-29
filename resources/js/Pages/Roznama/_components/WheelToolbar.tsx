import { Minus, Plus } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { VIEWS, type ViewId } from '../_lib/yearWheel';
import type { WheelZoom } from '../_lib/useWheelZoom';

/** The strip under the wheel: the period, the day and the zoom. */
export default function WheelToolbar({ view, onView, onPrevious, onToday, onNext, zoom }: {
  view: ViewId;
  onView: (view: ViewId) => void;
  /** Null at the first and last day. */
  onPrevious: (() => void) | null;
  onToday: () => void;
  onNext: (() => void) | null;
  zoom: WheelZoom;
}) {
  const day = 'h-11 px-3 sm:px-4 font-bold';
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-xl border border-border bg-card p-2">
      <div role="group" aria-label="الفترة المعروضة" className="inline-flex rounded-lg bg-muted p-1">
        {(Object.keys(VIEWS) as ViewId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => onView(id)}
            className={cn(
              'min-h-11 rounded-md px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              view === id ? 'bg-card text-foreground shadow-sm' : 'text-foreground hover:bg-card/60',
            )}
          >
            {VIEWS[id].label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="التنقل بين الأيام" className="flex gap-1.5">
        <Button type="button" variant="outline" className={day} disabled={!onPrevious} onClick={() => onPrevious?.()}>اليوم السابق</Button>
        <Button type="button" variant="outline" className={day} onClick={onToday}>اليوم</Button>
        <Button type="button" variant="outline" className={day} disabled={!onNext} onClick={() => onNext?.()}>اليوم التالي</Button>
      </div>
      <div role="group" aria-label="تكبير الدائرة وتصغيرها" className="flex gap-1.5">
        <Button type="button" variant="outline" className="h-11 w-11 px-0" aria-label="تكبير" disabled={!zoom.canZoomIn} onClick={zoom.zoomIn}>
          <Plus aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" className="h-11 min-w-16 px-2 font-bold tabular-nums" title="الحجم الأصلي" disabled={!zoom.canZoomOut} onClick={zoom.reset}>
          <span dir="ltr">{Math.round(zoom.zoom * 100)}%</span>
        </Button>
        <Button type="button" variant="outline" className="h-11 w-11 px-0" aria-label="تصغير" disabled={!zoom.canZoomOut} onClick={zoom.zoomOut}>
          <Minus aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
