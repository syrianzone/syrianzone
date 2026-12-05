import React, { useEffect, useRef } from 'react';
import { CheckCircle2, Moon, RotateCcw, Sun } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { getPeriodMeta, type AdhkarPeriod } from '@/Domain/adhkar/data';

interface Props {
  period: AdhkarPeriod;
  onDismiss: () => void;
  onSwitchPeriod: (next: AdhkarPeriod) => void;
  onResetPeriod: () => void;
}

export default function AdhkarCompletionCard({
  period,
  onDismiss,
  onSwitchPeriod,
  onResetPeriod,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const meta = getPeriodMeta(period);
  const otherPeriod: AdhkarPeriod = period === 'morning' ? 'evening' : 'morning';
  const otherMeta = getPeriodMeta(otherPeriod);
  const OtherIcon = otherPeriod === 'morning' ? Sun : Moon;

  useEffect(() => {
    containerRef.current?.focus({ preventScroll: false });
  }, [period]);

  return (
    <section
      ref={containerRef}
      tabIndex={-1}
      role="status"
      aria-labelledby="adhkar-completion-title"
      className="rounded-2xl border border-success/35 bg-success/10 px-6 py-10 text-center outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-300 sm:px-10 sm:py-12"
    >
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success">
        <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
      </div>

      <h2 id="adhkar-completion-title" className="text-2xl font-bold text-success sm:text-3xl">
        تقبّل الله منك
      </h2>

      <p className="mx-auto mt-4 max-w-lg text-base font-medium leading-9 text-foreground sm:text-lg">
        {meta.completionPrayer}
      </p>

      <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-muted-foreground">
        {meta.completionWish}
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <Button type="button" onClick={() => onSwitchPeriod(otherPeriod)} className="gap-2">
          <OtherIcon className="h-4 w-4" aria-hidden="true" />
          <span>الانتقال إلى {otherMeta.label}</span>
        </Button>

        <Button type="button" variant="outline" onClick={onDismiss}>
          استعراض الأذكار
        </Button>

        <Button type="button" variant="ghost" onClick={onResetPeriod} className="gap-1.5 text-muted-foreground">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>إعادة من البداية</span>
        </Button>
      </div>
    </section>
  );
}
