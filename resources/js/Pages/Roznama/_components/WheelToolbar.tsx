import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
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
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-x-5">
      <div role="group" aria-label="الفترة المعروضة" className="flex w-full rounded-lg bg-muted p-1 sm:inline-flex sm:w-auto">
        {(Object.keys(VIEWS) as ViewId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => onView(id)}
            className={cn(
              'min-h-11 flex-auto whitespace-nowrap rounded-md px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none',
              view === id ? 'bg-card text-foreground shadow-sm' : 'text-foreground hover:bg-card/60',
            )}
          >
            {VIEWS[id].label}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 sm:contents">
        <div role="group" aria-label="التنقل بين الأيام" className="flex gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-11 px-0 font-bold sm:w-auto sm:px-4"
            aria-label="اليوم السابق"
            disabled={!onPrevious}
            onClick={() => onPrevious?.()}
          >
            <ChevronRight className="h-4 w-4 sm:hidden" aria-hidden="true" />
            <span className="hidden sm:inline">اليوم السابق</span>
          </Button>
          <Button type="button" variant="outline" className={day} onClick={onToday}>اليوم</Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-11 px-0 font-bold sm:w-auto sm:px-4"
            aria-label="اليوم التالي"
            disabled={!onNext}
            onClick={() => onNext?.()}
          >
            <ChevronLeft className="h-4 w-4 sm:hidden" aria-hidden="true" />
            <span className="hidden sm:inline">اليوم التالي</span>
          </Button>
        </div>
        <div role="group" aria-label="تكبير الدائرة وتصغيرها" className="flex gap-1.5">
          <Button type="button" variant="outline" className="h-11 w-11 px-0" aria-label="تكبير" disabled={!zoom.canZoomIn} onClick={zoom.zoomIn}>
            <Plus aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" className="h-11 min-w-14 px-2 font-bold tabular-nums sm:min-w-16" title="الحجم الأصلي" disabled={!zoom.canZoomOut} onClick={zoom.reset}>
            <span dir="ltr">{Math.round(zoom.zoom * 100)}%</span>
          </Button>
          <Button type="button" variant="outline" className="h-11 w-11 px-0" aria-label="تصغير" disabled={!zoom.canZoomOut} onClick={zoom.zoomOut}>
            <Minus aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
