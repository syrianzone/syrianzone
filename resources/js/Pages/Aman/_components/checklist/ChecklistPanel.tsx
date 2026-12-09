import React from 'react';
import { Link } from '@inertiajs/react';
import { CheckCircle2, ChevronLeft, Clock, RotateCcw, Share2, Users } from 'lucide-react';
import BdiText from '@/Components/BdiText';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { ARABIC_COUNTS, formatArabicCount } from '@/Domain/aman/plural';
import type { AmanChecklist } from '@/Domain/aman/types';
import { cn } from '@/Lib/utils';

interface ChecklistPanelProps {
  checklist: AmanChecklist;
  checked: Record<string, boolean>;
  onToggleItem: (itemId: string) => void;
  onResetChecklist: () => void;
  onOpenShare: () => void;
  panelProps: React.HTMLAttributes<HTMLDivElement>;
  comfortMode?: boolean;
}

export default function ChecklistPanel({
  checklist,
  checked,
  onToggleItem,
  onResetChecklist,
  onOpenShare,
  panelProps,
  comfortMode = false,
}: ChecklistPanelProps) {
  const total = checklist.items.length;
  const completedCount = checklist.items.filter((item) => Boolean(checked[item.id])).length;
  const isComplete = completedCount === total && total > 0;

  return (
    <div {...panelProps} className="space-y-4 focus:outline-none">
      {/* Section Title & Concise Context */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-extrabold text-foreground">
            {checklist.title}
          </h2>
          <span
            dir="ltr"
            className="shrink-0 font-mono text-xs font-bold text-muted-foreground tabular-nums"
          >
            {completedCount}/{total}
          </span>
        </div>
        <p
          className={cn(
            'text-muted-foreground',
            comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm',
          )}
        >
          {checklist.subtitle}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Badge variant="secondary" className="gap-1.5 text-[11px] font-semibold">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{formatArabicCount(checklist.estimatedMinutes, ARABIC_COUNTS.minute)}</span>
          </Badge>
          {checklist.audienceHint && (
            <Badge variant="outline" className="gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{checklist.audienceHint}</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Flat Standard Syrian Zone Card List */}
      <div className="overflow-hidden rounded-[calc(var(--radius)+4px)] border border-border bg-card divide-y divide-border">
        {checklist.items.map((item, index) => {
          const isDone = Boolean(checked[item.id]);
          const inputId = `aman-check-${item.id}`;

          return (
            <div
              key={item.id}
              className={cn(
                'transition-colors',
                isDone ? 'bg-success/[0.05]' : 'bg-card hover:bg-muted/25',
              )}
            >
              <label
                htmlFor={inputId}
                className="flex cursor-pointer items-start gap-3 p-3.5 select-none sm:gap-3.5 sm:p-4"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center pt-0.5">
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={isDone}
                    onChange={() => onToggleItem(item.id)}
                    className="h-5 w-5 cursor-pointer rounded border-border accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                </span>

                <span className="min-w-0 flex-1 space-y-1.5">
                  <span
                    className={cn(
                      'block font-bold text-foreground',
                      isDone && 'text-foreground/75 line-through decoration-muted-foreground/60',
                      comfortMode ? 'text-base leading-snug' : 'text-sm leading-snug sm:text-[15px]',
                    )}
                  >
                    <span className="me-1.5 font-mono text-xs font-bold text-muted-foreground tabular-nums">
                      {index + 1}.
                    </span>
                    <BdiText text={item.title} />
                  </span>

                  <span
                    className={cn(
                      'block text-muted-foreground',
                      comfortMode ? 'text-base leading-7' : 'text-xs leading-relaxed sm:text-sm',
                    )}
                  >
                    <BdiText text={item.howTo} />
                  </span>

                  <span
                    className={cn(
                      'block border-s-2 border-border ps-2.5 text-muted-foreground',
                      comfortMode ? 'text-sm leading-7' : 'text-xs leading-relaxed',
                    )}
                  >
                    <BdiText text={item.whyItMatters} />
                  </span>
                </span>
              </label>

              {item.relatedLink && (
                <div className="px-3.5 pb-3.5 ps-12 sm:px-4 sm:pb-4 sm:ps-[3.25rem]">
                  <Link
                    href={item.relatedLink.href}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{item.relatedLink.label}</span>
                    <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Completion Strip */}
      {isComplete && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col justify-between gap-3 rounded-[calc(var(--radius)+4px)] border border-success/35 bg-success/[0.07] p-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-success"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-foreground">
                أحسنت! أنهيت قائمة «{checklist.title}» بالكامل
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                شارك نتيجتك الآن مع أهلك لتشجيعهم على تحصين هواتفهم.
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={onOpenShare}
            className="h-9 shrink-0 gap-1.5 self-start sm:self-center"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>مشاركة القائمة مع العائلة</span>
          </Button>
        </div>
      )}

      {/* Subtle Reset Row */}
      {completedCount > 0 && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetChecklist}
            className="h-9 gap-1.5 text-muted-foreground"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>إعادة ضبط هذه القائمة</span>
          </Button>
        </div>
      )}
    </div>
  );
}
