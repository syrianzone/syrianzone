import type { Ref } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight, Link2 } from 'lucide-react';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { Button } from '@/Components/ui/button';
import { formatNumber } from '@/Lib/number';
import { figureText, swatchFor, unitOf } from '@/Domain/atlas/indicators';
import { MEASURES, MIN_TESTS, NETWORK_LABELS, VALUES, isLatency, placeOf, type Network, type TelecomMeasure, type TelecomUnit } from '@/Domain/atlas/telecom/measures';
import { STATUS, linksOf } from '@/Domain/atlas/telecom/network';
import { cn } from '@/Lib/utils';
import { Cite } from './Cite';

const NETWORKS: readonly Network[] = ['mobile', 'fixed'];
const ROWS = [
  { key: 'download', label: 'التنزيل', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'upload', label: 'الرفع', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'latency', label: 'زمن الاستجابة', unit: 'ملّي ثانية', decimals: 0 },
  { key: 'tests', label: 'عدد الاختبارات', unit: '', decimals: 0 },
] as const;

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

      <table className="w-full border-b border-border">
        <caption className="sr-only">قياسات الشبكتين في {unit.name_ar}</caption>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="py-2 text-start font-normal"><span className="sr-only">القياس</span></th>
            {NETWORKS.map((network) => <th key={network} scope="col" className="py-2 text-end font-medium">{NETWORK_LABELS[network]}</th>)}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key} className="border-t border-border/60">
              <th scope="row" className="py-1.5 text-start text-xs font-normal text-muted-foreground">
                {row.label}
                {row.unit && <span className="block text-[11px]">{row.unit}</span>}
              </th>
              {NETWORKS.map((network) => {
                const figure = VALUES[`${network}_${row.key}`][unit.id];
                return (
                  <td key={network} className="py-1.5 text-end font-semibold text-foreground">
                    <span dir="ltr" className="tabular-nums">{figure === undefined ? '—' : formatNumber(figure, row.decimals)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-b border-border py-3">
        <h3 className="text-xs font-bold text-foreground">الكابلات في محافظة {governorateName}</h3>
        {links.length === 0 ? (
          <p className="mt-1 text-xs text-muted-foreground">لم نجد مساراً منشوراً يمرّ بها. هذا لا يعني أنها بلا ألياف.</p>
        ) : (
          <ul className="mt-1 divide-y divide-border/60">
            {links.map((link) => (
              <li key={link.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <span className="text-foreground">{link.name}<Cite sources={link.sources} datasets={link.datasets} /></span>
                <StatusBadge tone={STATUS[link.status].tone} className="shrink-0">{STATUS[link.status].label}</StatusBadge>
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
