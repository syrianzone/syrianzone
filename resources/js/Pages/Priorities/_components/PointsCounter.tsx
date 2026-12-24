import type { ReactNode } from 'react';
import { cn } from '@/Lib/utils';
import { BUDGET_LIMIT } from '../data';
import { remaining, type Plan } from '../_lib/plan';
import Rosette from './Rosette';

/** What is left of the budget beside the rosette it fills, or what to do next once given. */
export default function PointsCounter({ plan, className, children }: { plan: Plan; className?: string; children?: ReactNode }) {
  const left = remaining(plan);

  return (
    <div className={cn('items-center gap-3 rounded-xl p-2 pe-3', className)}>
      <Rosette plan={plan} className={cn('size-16 shrink-0', left === 0 && 'sz-rosette-complete')} />
      {children || <p>
        <span className="block text-[13px] font-semibold text-muted-foreground">النقاط المتبقية</span>
        <span className="sz-display text-2xl tabular-nums leading-tight text-foreground">{left}</span>
        <span className="text-sm font-semibold text-muted-foreground"> / {BUDGET_LIMIT}</span>
      </p>}
    </div>
  );
}
