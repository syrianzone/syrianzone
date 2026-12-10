import React from 'react';
import { Check, Play, RotateCcw, X } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { FAKE_NEWS_CLAIMS, ROUND_SIZE } from '@/Domain/fakenewstest/claims';
import type { FakeNewsStats } from '@/Domain/fakenewstest/types';

interface OpeningViewProps {
  stats: FakeNewsStats | null;
  resumableCount: number | null;
  onStart: () => void;
  onResume: () => void;
}

export default function OpeningView({
  stats,
  resumableCount,
  onStart,
  onResume,
}: OpeningViewProps) {
  const roundSize = ROUND_SIZE;
  const poolSize = FAKE_NEWS_CLAIMS.length;

  return (
    <section
      className="mx-auto flex max-w-md flex-col items-center py-4 sm:py-6 text-center"
      aria-label="بدء اختبار هل تميّزها؟"
    >
      {/* Clean stacked cards previewing the swipe mechanic */}
      <div className="relative mb-6 flex h-36 w-56 items-center justify-center select-none" aria-hidden="true">
        <div className="absolute h-28 w-44 -rotate-6 rounded-xl border border-border/60 bg-muted/60" />
        <div className="absolute h-28 w-44 rotate-6 rounded-xl border border-border/80 bg-card" />
        <div className="relative z-10 flex h-28 w-44 flex-col items-center justify-center gap-2 rounded-xl border border-border bg-card p-3.5 shadow-sm">
          <div className="h-2 w-20 rounded-full bg-muted" />
          <div className="h-2 w-28 rounded-full bg-muted-foreground/20" />
          <div className="h-2 w-16 rounded-full bg-muted-foreground/15" />
          <Badge variant="secondary" className="mt-0.5 text-[11px] font-semibold">
            <bdi dir="ltr">{roundSize}</bdi>&nbsp;بطاقة
          </Badge>
        </div>

        <div className="absolute -end-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-destructive/40 bg-background text-destructive shadow-sm">
          <X className="h-4 w-4" />
        </div>
        <div className="absolute -start-3 top-1/2 z-20 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-success/40 bg-background text-success shadow-sm">
          <Check className="h-4 w-4" />
        </div>
      </div>

      <div className="w-full rounded-xl bg-muted/35 p-4 space-y-2.5">
        <Button size="lg" onClick={onStart} className="w-full gap-2 font-bold">
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          <span>{resumableCount ? 'جولة جديدة' : 'ابدأ الاختبار'}</span>
        </Button>

        {resumableCount !== null && resumableCount > 0 && (
          <Button
            size="lg"
            variant="outline"
            onClick={onResume}
            className="w-full gap-2 font-semibold"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>
              أكمل الجولة السابقة (<bdi dir="ltr">{resumableCount}/{roundSize}</bdi>)
            </span>
          </Button>
        )}
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        {stats && stats.total_runs > 0 ? (
          <>
            <bdi dir="ltr" className="font-semibold text-foreground">
              {stats.total_runs.toLocaleString('en-US')}
            </bdi>{' '}
            جولة
            {stats.average_score !== null && (
              <>
                {' '}· المتوسّط{' '}
                <bdi dir="ltr" className="font-semibold text-foreground">
                  {stats.average_score.toFixed(1)}/{roundSize}
                </bdi>
              </>
            )}
          </>
        ) : (
          <>
            <bdi dir="ltr" className="font-semibold text-foreground">{roundSize}</bdi> بطاقة عشوائية من أصل{' '}
            <bdi dir="ltr" className="font-semibold text-foreground">{poolSize}</bdi> · موثّق بالمصادر
          </>
        )}
      </p>
    </section>
  );
}
