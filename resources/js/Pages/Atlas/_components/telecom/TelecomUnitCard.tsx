import type { Ref } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, Link2 } from 'lucide-react';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { Button } from '@/Components/ui/button';
import { figureText, swatchFor, unitOf } from '@/Domain/atlas/indicators';
import { MEASURES, MIN_TESTS, VALUES, isLatency, placeOf, type TelecomMeasure, type TelecomUnit } from '@/Domain/atlas/telecom/measures';
import { linksOf } from '@/Domain/atlas/telecom/network';
import { cn } from '@/Lib/utils';
import { Cite } from './Cite';
import { NetworkFigures } from './NetworkFigures';

/** One unit: the measure on the map with its place, both networks side by side, and the links that touch its governorate. */
export function TelecomUnitCard({
  unit,
  governorateName,
  measure,
  headingRef,
  onClose,
  onCopyLink,
}: {
  unit: TelecomUnit;
  governorateName: string;
  measure: TelecomMeasure;
  headingRef: Ref<HTMLHeadingElement>;
  onClose: () => void;
  onCopyLink: () => void;
}) {
  const indicator = MEASURES[measure];
  const value = VALUES[measure][unit.id];
  const place = placeOf(measure, unit);
  const links = linksOf(unit.governorate_id);

  return (
    <div className="px-3 pb-4 pt-2 text-sm sm:px-4 lg:h-full lg:overflow-y-auto">
      <Button variant="ghost" size="sm" className="-ms-2 mb-1 h-11 sm:h-9" onClick={onClose}>
        <ArrowRight aria-hidden="true" />
        العودة إلى القائمة
      </Button>
      <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24 font-display text-xl font-bold leading-snug text-foreground">{unit.name_ar}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{unit.level === 'district' ? `منطقة في محافظة ${governorateName}` : 'محافظة'}</p>

      <div className="mt-3 border-y border-border py-3">
        <p className="text-xs text-muted-foreground">{indicator.label_ar}</p>
        {value === undefined ? (
          <p className="mt-0.5 text-muted-foreground">أقل من {MIN_TESTS} اختباراً، فلا رقم موثوقاً لها.</p>
        ) : (
          <p className="mt-0.5 flex items-center gap-2 text-foreground">
            <span aria-hidden="true" className={cn('size-3 rounded-full', swatchFor(indicator, unit.level, value).bg)} />
            <span dir="ltr" className="font-display text-2xl font-bold tabular-nums">{figureText(value, indicator)}</span>
            <span className="text-muted-foreground">{unitOf(indicator)}</span>
          </p>
        )}
        {place && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            المرتبة {place.rank} من {place.of}، {isLatency(measure) ? 'من الأقصر إلى الأطول' : 'من الأسرع إلى الأبطأ'}
          </p>
        )}
      </div>

      <NetworkFigures unit={unit} className="border-b border-border" />

      <div className="border-b border-border py-3">
        <h3 className="text-xs font-bold text-foreground">الكابلات في محافظة {governorateName}</h3>
        {links.length === 0 ? (
          <p className="mt-1 text-xs text-muted-foreground">لم نجد مساراً منشوراً يمرّ بها. هذا لا يعني أنها بلا ألياف.</p>
        ) : (
          <ul className="mt-1 divide-y divide-border/60">
            {links.map((link) => (
              <li key={link.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <span className="text-foreground">{link.name}<Cite sources={link.sources} datasets={link.datasets} /></span>
                {link.planned && <StatusBadge tone="progress" className="shrink-0">مخطط</StatusBadge>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-3">
        <Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={onCopyLink}>
          <Link2 aria-hidden="true" />
          نسخ الرابط
        </Button>
        <Button asChild variant="ghost" size="sm" className="h-11 sm:h-9">
          <Link href={`/atlas?u=${encodeURIComponent(unit.id)}`}>السكان والمناخ في الأطلس</Link>
        </Button>
      </div>
    </div>
  );
}
