import { memo } from 'react';
import { cn } from '@/Lib/utils';
import { legendOf, unitOf, type AtlasIndicator } from '@/Domain/atlas/indicators';
import type { AtlasLevel } from '@/Domain/atlas/units';

/**
 * The key to the fills: the measure and its unit, one entry per class from
 * the same breaks the map and the list's bars use, and the hatch that marks
 * no data (colour is never the only carrier: every range is written out).
 */
export const AtlasLegend = memo(function AtlasLegend({
  indicator,
  level,
  estimate,
}: {
  indicator: AtlasIndicator;
  level: AtlasLevel;
  /** The measure's dataset is an estimate: the legend says so. */
  estimate: boolean;
}) {
  const entries = legendOf(indicator, level);
  if (entries.length === 0) return null;
  const unit = unitOf(indicator);

  return (
    <div className="px-3 py-3 text-xs leading-snug sm:px-4">
      <p className="mb-2 text-sm font-semibold text-foreground">
        {indicator.label_ar}
        {unit && <span className="font-normal text-muted-foreground"> ({unit})</span>}
      </p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-5">
        {[...entries].reverse().map((entry) => (
          <li key={entry.label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('h-3 w-4 shrink-0 rounded-sm border border-foreground/10', entry.swatch.bg)} />
            <span className="text-foreground">
              {entry.name && <span className="font-semibold">{entry.name} </span>}
              <span className={cn(entry.name && 'text-muted-foreground')}>
                {entry.name ? `(${entry.label})` : entry.label}
              </span>
            </span>
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="sz-atlas-hatch h-3 w-4 shrink-0 rounded-sm border border-foreground/10 bg-atlas-none" />
          <span className="text-muted-foreground">لا بيانات</span>
        </li>
      </ul>
      {estimate && <p className="mt-2 text-muted-foreground">الأرقام تقديرية.</p>}
    </div>
  );
});
