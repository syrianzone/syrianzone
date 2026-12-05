import React from 'react';
import { BookOpen, Check, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import type { DhikrEntry } from '@/Domain/adhkar/data';
import { cn } from '@/Lib/utils';

interface Props {
  entry: DhikrEntry;
  index: number;
  count: number;
  highlighted?: boolean;
  onIncrement: (step: number) => void;
  onReset: () => void;
  onShowInfo: () => void;
  cardRef?: (el: HTMLElement | null) => void;
}

export default function DhikrListCard({
  entry,
  index,
  count,
  highlighted = false,
  onIncrement,
  onReset,
  onShowInfo,
  cardRef,
}: Props) {
  const complete = count >= entry.count;
  const remaining = Math.max(0, entry.count - count);
  const progressPct = entry.count > 0 ? Math.min(100, (count / entry.count) * 100) : 0;
  const hasInfo = Boolean(entry.source || entry.fadl || entry.hadith_text || entry.explanation);

  return (
    <article
      ref={cardRef}
      data-complete={complete || undefined}
      aria-label={`الذكر ${index + 1}`}
      className={cn(
        'relative overflow-hidden rounded-2xl border transition-colors duration-200',
        complete
          ? 'border-success/35 bg-success/5'
          : 'border-border bg-card/70',
        highlighted && !complete && 'border-primary/50 ring-2 ring-primary/25',
      )}
    >
      <div className="p-4 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                'inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2 font-mono text-xs font-bold tabular-nums',
                complete
                  ? 'bg-success/15 text-success'
                  : 'bg-muted text-muted-foreground',
              )}
              aria-hidden="true"
            >
              {complete ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            {entry.count_description && (
              <span className="truncate text-xs font-medium text-muted-foreground">
                {entry.count_description}
              </span>
            )}
          </div>

          {hasInfo && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onShowInfo}
              aria-label={`المصدر والفضل للذكر ${index + 1}`}
              aria-haspopup="dialog"
              className="h-9 shrink-0 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>المصدر والفضل</span>
            </Button>
          )}
        </div>

        <p
          className={cn(
            'whitespace-pre-line text-lg font-medium leading-[2.2] sm:text-[1.25rem] sm:leading-[2.25]',
            complete ? 'text-foreground/80' : 'text-foreground',
          )}
        >
          {entry.content}
        </p>

        {entry.fadl && (
          <p className="mt-3 rounded-xl border border-border/60 bg-background/50 px-3.5 py-2 text-xs leading-6 text-muted-foreground">
            {entry.fadl}
          </p>
        )}

        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            disabled={complete}
            onClick={(event) => onIncrement(event.shiftKey ? 10 : 1)}
            title={!complete && entry.count >= 10 ? 'Shift + ضغط لإضافة 10' : undefined}
            aria-label={
              complete
                ? `اكتمل الذكر ${index + 1}`
                : `احتساب تكرار للذكر ${index + 1}، الحالي ${count} من ${entry.count}`
            }
            className={cn(
              'flex min-h-11 flex-1 touch-manipulation select-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              complete
                ? 'cursor-default border border-success/30 bg-success/10 text-success'
                : 'cursor-pointer bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 motion-safe:active:scale-[0.985]',
            )}
          >
            <span className="flex items-center gap-2">
              {complete ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>اكتمل الذكر</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {entry.count === 1
                      ? 'تمّت القراءة'
                      : count === 0
                        ? 'اضغط للعدّ'
                        : `متبقّي ${remaining}`}
                  </span>
                </>
              )}
            </span>

            <span
              dir="ltr"
              aria-live="polite"
              aria-atomic="true"
              className={cn(
                'rounded-lg px-2.5 py-0.5 font-mono text-sm font-bold tabular-nums',
                complete ? 'bg-success/15 text-success' : 'bg-primary-foreground/15 text-primary-foreground',
              )}
            >
              {count} / {entry.count}
            </span>
          </button>

          {count > 0 && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={onReset}
              aria-label={`تصفير عدّاد الذكر ${index + 1}`}
              title="تصفير العدّاد"
              className="h-11 w-11 shrink-0 rounded-xl"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Bottom progress hairline */}
      <div className="h-1 w-full bg-muted/70" aria-hidden="true">
        <div
          className={cn(
            'h-full transition-[width] duration-200 motion-reduce:transition-none',
            complete ? 'bg-success' : 'bg-primary',
          )}
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </article>
  );
}
