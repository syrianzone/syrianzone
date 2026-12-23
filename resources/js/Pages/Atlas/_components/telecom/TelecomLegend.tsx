import { memo } from 'react';
import { cn } from '@/Lib/utils';
import { legendOf, unitOf } from '@/Domain/atlas/indicators';
import { MEASURES, MIN_TESTS, isLatency, type TelecomMeasure, type View } from '@/Domain/atlas/telecom/measures';
import { STATUS, type LinkStatus } from '@/Domain/atlas/telecom/network';
import { LINE_STYLE } from './Cables';

const STATUSES: readonly LinkStatus[] = ['operating', 'repair', 'unconfirmed', 'planned'];

/** The key to the map: the speed classes, best first, what a dot's size says, and the cables' line patterns. */
export const TelecomLegend = memo(function TelecomLegend({ measure, view, cables }: { measure: TelecomMeasure; view: View; cables: boolean }) {
  const indicator = MEASURES[measure];
  const classes = legendOf(indicator, 'governorate');
  const entries = isLatency(measure) ? classes : [...classes].reverse();
  const dots = view === 'dots';

  return (
    <div className="grid gap-x-8 gap-y-4 px-3 py-3 text-xs leading-snug sm:px-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <p className="mb-2 text-sm font-semibold text-foreground">
          {indicator.label_ar} <span className="font-normal text-muted-foreground">({unitOf(indicator)})</span>
        </p>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {entries.map((entry) => (
            <li key={entry.label} className="flex items-center gap-1.5 text-foreground">
              <span aria-hidden="true" className={cn('shrink-0', dots ? 'size-2.5 rounded-full' : 'h-3 w-4 rounded-sm border border-foreground/10', entry.swatch.bg)} />
              {entry.label}
            </li>
          ))}
          {!dots && (
            <li className="flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden="true" className="sz-atlas-hatch h-3 w-4 shrink-0 rounded-sm border border-foreground/10 bg-atlas-none" />
              أقل من {MIN_TESTS} اختباراً
            </li>
          )}
        </ul>
        <p className="mt-2 text-muted-foreground">
          {dots
            ? 'كل نقطة مربع ضلعه نحو كيلومترين أجرى فيه الناس اختبارات سرعة، وتكبر مع عددها. المكان الخالي بلا اختبارات، وقد تكون فيه تغطية.'
            : 'رقم كل وحدة وسيط سرعات مربعاتها، مرجّحاً بعدد الاختبارات.'}
        </p>
      </div>
      {cables && (
        <div>
          <p className="mb-2 text-sm font-semibold text-foreground">الكابلات <span className="font-normal text-muted-foreground">(رسم تخطيطي)</span></p>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {STATUSES.map((status) => (
              <li key={status} className="flex items-center gap-1.5 text-foreground">
                <svg aria-hidden="true" focusable="false" width="28" height="4" viewBox="0 0 28 4" className="shrink-0">
                  <line x1="0" y1="2" x2="28" y2="2" strokeWidth="1.8" strokeDasharray={LINE_STYLE[status].dash} className={LINE_STYLE[status].className} />
                </svg>
                {STATUS[status].label}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-muted-foreground">تصل الخطوط بين المدن المذكورة في المصادر، ولا تتبع مسار الحفر الفعلي.</p>
        </div>
      )}
    </div>
  );
});
