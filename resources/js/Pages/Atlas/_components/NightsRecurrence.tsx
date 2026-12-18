import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { formatNumber } from '@/Lib/number';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { LIT_THRESHOLD, type NightsManifest } from '../_lib/nights';
import { recurrenceLegend, type NightsMonthGroup, type RecurrenceClass, type recurrenceCounts } from '../_lib/nightsRecurrence';
import { NightsClassSwatch } from './NightsComparison';
import { nightsControl } from './NightsTimeline';

export interface NightsRecurrenceReading {
  month: number;
  group: NightsMonthGroup;
  exact?: boolean;
  counts?: ReturnType<typeof recurrenceCounts>;
}

export function nightsYearSpan(group: NightsMonthGroup) {
  return `من ${group[0].year} إلى ${group[group.length - 1].year}`;
}

export function NightsRecurrenceSummary({ reading, source }: {
  reading: NightsRecurrenceReading;
  source: NightsManifest['source'];
}) {
  const { month, group, counts } = reading;
  const available = group.filter(({ entry }) => entry).length;
  return (
    <div className="space-y-2 text-sm">
      {counts && <p role="status" className="text-base font-semibold">
        في {formatNumber(counts.all, 0)} خلية، بلغ الإشعاع العتبة في كل شهر {SYRIAN_MONTHS_AR[month - 1]} {nightsYearSpan(group)}.
      </p>}
      <p>عتبة الإضاءة <bdi dir="ltr">≥ {LIT_THRESHOLD} {source.units}</bdi></p>
      <p className="text-nights-muted">السنوات التي تتوفر بياناتها {available} من {group.length} · <bdi>{source.name_ar}</bdi></p>
      {counts && <p className="text-xs text-nights-muted">
        {reading.exact ? 'حُدّد بلوغ العتبة من متوسط كل خلية قبل ترميزها.' : 'تكرار تقريبي محسوب من الشبكة المخزّنة.'}
      </p>}
      <p className="text-xs leading-relaxed text-nights-muted">
        تشمل البيانات قياسات ضعيفة الجودة وعينات عُوّضت فيها الفجوات. لا تثبت القراءات الشهرية استمرار الإضاءة أو عدد ساعات وصول الكهرباء.
      </p>
    </div>
  );
}

export function NightsRecurrenceLegend({ reading, isolation, onIsolate }: {
  reading: NightsRecurrenceReading;
  isolation?: RecurrenceClass;
  onIsolate: (isolation?: RecurrenceClass) => void;
}) {
  if (!reading.counts) return <p className="mt-2 text-sm text-nights-muted">تتطلب أعداد الخلايا شبكة صالحة.</p>;
  const counts = reading.counts;
  return (
    <div className="mt-2 space-y-2 text-sm">
      <Table regionLabel="فئات تكرار الضوء وأعداد الخلايا">
        <TableHeader>
          <TableRow className="border-nights-border hover:bg-transparent">
            <TableHead scope="col" className="whitespace-normal px-1 text-nights-muted">عدد سنوات بلوغ العتبة</TableHead>
            <TableHead scope="col" className="whitespace-normal px-1 text-nights-muted">الخلايا</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {recurrenceLegend(reading.group.length).filter(({ category }) => !reading.exact || category !== 'uncertain').map(({ category, label, numeric }) => (
            <TableRow key={category} className="border-nights-border hover:bg-transparent">
              <TableHead scope="row" className="whitespace-normal p-1 text-nights-ink">
                <button type="button" className={nightsControl + ' inline-flex items-center gap-2 text-start aria-pressed:border-nights-accent'}
                  aria-label={`إبراز فئة ${label}`} aria-pressed={isolation === category}
                  onClick={() => onIsolate(isolation === category ? undefined : category)}>
                  <NightsClassSwatch category={category} />
                  <bdi dir={numeric ? "ltr" : undefined}>{label}</bdi>
                </button>
              </TableHead>
              <TableCell className="p-1"><bdi dir="ltr" className="font-semibold tabular-nums">{formatNumber(counts[category], 0)}</bdi></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-xs leading-relaxed text-nights-muted">
        {!reading.exact && 'النقاط تعني أن قرب القيم من العتبة يترك احتمال فئتين. '}الخطوط المائلة تعني غياب قراءة مطلوبة.
      </p>
    </div>
  );
}
