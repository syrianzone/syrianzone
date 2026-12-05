import React from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { dhikrId, type AdhkarPeriod, type DhikrEntry } from '@/Domain/adhkar/data';
import { cn } from '@/Lib/utils';

interface Props {
  cardRef: React.Ref<HTMLElement>;
  period: AdhkarPeriod;
  entries: readonly DhikrEntry[];
  activeIndex: number;
  counts: Readonly<Record<string, number>>;
  onSelectIndex: (index: number) => void;
  onIncrement: (entry: DhikrEntry, step: number) => void;
  onReset: (entry: DhikrEntry) => void;
  onShowInfo: (entry: DhikrEntry) => void;
}

const RING_RADIUS = 56;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function DhikrFocusView({
  cardRef,
  period,
  entries,
  activeIndex,
  counts,
  onSelectIndex,
  onIncrement,
  onReset,
  onShowInfo,
}: Props) {
  const safeIndex = Math.max(0, Math.min(entries.length - 1, activeIndex));
  const entry = entries[safeIndex];
  if (!entry) return null;

  const id = dhikrId(period, entry.order);
  const count = Math.min(entry.count, counts[id] ?? 0);
  const complete = count >= entry.count;
  const remaining = Math.max(0, entry.count - count);
  const ratio = entry.count > 0 ? Math.min(1, count / entry.count) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
  const hasInfo = Boolean(entry.source || entry.fadl || entry.hadith_text || entry.explanation);

  const canPrev = safeIndex > 0;
  const canNext = safeIndex < entries.length - 1;

  return (
    <div className="space-y-4">
      {/* Compact step pills so the user can see their journey and jump anywhere */}
      <div
        className="flex flex-wrap items-center justify-center gap-0.5"
        role="group"
        aria-label="التنقّل بين الأذكار"
      >
        {entries.map((item, idx) => {
          const itemCount = counts[dhikrId(period, item.order)] ?? 0;
          const itemDone = itemCount >= item.count;
          const isCurrent = idx === safeIndex;
          return (
            <button
              key={item.order}
              type="button"
              onClick={() => onSelectIndex(idx)}
              aria-label={`الذكر ${idx + 1}${itemDone ? '، مكتمل' : ''}`}
              aria-current={isCurrent ? 'step' : undefined}
              className="group inline-flex h-8 min-w-6 cursor-pointer items-center justify-center rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-2.5 rounded-full transition-all',
                  isCurrent ? 'w-7' : 'w-2.5 group-hover:opacity-80',
                  itemDone
                    ? 'bg-success'
                    : isCurrent
                      ? 'bg-primary'
                      : itemCount > 0
                        ? 'bg-primary/45'
                        : 'bg-muted-foreground/25',
                )}
              />
            </button>
          );
        })}
      </div>

      <article
        ref={cardRef}
        data-complete={complete || undefined}
        aria-label={`الذكر ${safeIndex + 1} من ${entries.length}`}
        className={cn(
          'rounded-2xl border p-5 transition-colors duration-200 sm:p-8',
          complete ? 'border-success/35 bg-success/5' : 'border-border bg-card/80',
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono font-bold tabular-nums text-foreground">
              {safeIndex + 1} / {entries.length}
            </span>
            {entry.count_description && (
              <span className="font-medium text-muted-foreground">{entry.count_description}</span>
            )}
          </div>

          {hasInfo && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onShowInfo(entry)}
              aria-label={`المصدر والفضل للذكر ${safeIndex + 1}`}
              aria-haspopup="dialog"
              className="h-9 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>المصدر والفضل</span>
            </Button>
          )}
        </div>

        <p className="whitespace-pre-line text-center text-xl font-medium leading-[2.3] text-foreground sm:text-2xl sm:leading-[2.35]">
          {entry.content}
        </p>

        {entry.fadl && (
          <p className="mx-auto mt-4 max-w-xl rounded-xl border border-border/60 bg-background/60 px-4 py-2.5 text-center text-xs leading-6 text-muted-foreground">
            {entry.fadl}
          </p>
        )}

        {/* Centerpiece circular counter ring */}
        <div className="mt-7 flex flex-col items-center gap-3">
          <button
            type="button"
            disabled={complete}
            onClick={(event) => onIncrement(entry, event.shiftKey ? 10 : 1)}
            title={!complete && entry.count >= 10 ? 'Shift + ضغط لإضافة 10' : undefined}
            aria-label={
              complete
                ? `اكتمل الذكر ${safeIndex + 1}`
                : `احتساب تكرار للذكر ${safeIndex + 1}، الحالي ${count} من ${entry.count}`
            }
            className={cn(
              'group relative inline-flex h-36 w-36 touch-manipulation select-none items-center justify-center rounded-full transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4',
              complete
                ? 'cursor-default bg-success/10 text-success'
                : 'cursor-pointer bg-primary/5 text-foreground hover:bg-primary/10 motion-safe:active:scale-95',
            )}
          >
            <svg
              viewBox="0 0 128 128"
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="64"
                cy="64"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="7"
                className="stroke-muted/70"
              />
              <circle
                cx="64"
                cy="64"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                className={cn(
                  'transition-[stroke-dashoffset] duration-200 motion-reduce:transition-none',
                  complete ? 'stroke-success' : 'stroke-primary',
                )}
              />
            </svg>

            <span className="relative flex flex-col items-center" aria-live="polite" aria-atomic="true">
              {complete ? (
                <>
                  <Check className="h-9 w-9 text-success" aria-hidden="true" />
                  <span dir="ltr" className="mt-1 font-mono text-sm font-bold tabular-nums text-success">
                    {count} / {entry.count}
                  </span>
                </>
              ) : (
                <>
                  <span dir="ltr" className="font-mono text-4xl font-bold leading-none tabular-nums text-primary">
                    {count}
                  </span>
                  <span dir="ltr" className="mt-1.5 font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                    من {entry.count}
                  </span>
                </>
              )}
            </span>
          </button>

          <p className="text-xs font-medium text-muted-foreground">
            {complete
              ? 'اكتمل هذا الذكر'
              : entry.count === 1
                ? 'اضغط على الدائرة عند إتمام القراءة'
                : `اضغط للعدّ · المتبقّي ${remaining}`}
          </p>
        </div>

        {/* Navigation footer */}
        <div className="mt-7 flex items-center justify-between gap-2 border-t border-border/60 pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canPrev}
            onClick={() => onSelectIndex(safeIndex - 1)}
            className="h-10 gap-1.5 px-3"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
            <span>السابق</span>
          </Button>

          {count > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onReset(entry)}
              aria-label={`تصفير عدّاد الذكر ${safeIndex + 1}`}
              className="h-10 gap-1.5 px-3 text-xs text-muted-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تصفير</span>
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground" aria-hidden="true" />
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canNext}
            onClick={() => onSelectIndex(safeIndex + 1)}
            className="h-10 gap-1.5 px-3"
          >
            <span>التالي</span>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </article>
    </div>
  );
}
