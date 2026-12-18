import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/Components/ui/table';
import { GOVERNORATES_BY_ID, governorateOptions } from '@/Domain/geography/governorates';
import { formatNumber } from '@/Lib/number';
import type { loadQuality } from '../_lib/nightsEvidence';
import { nightsControl } from './NightsTimeline';

const classes = ['جيدة', 'ضعيفة', 'من رصد سابق', 'مفقودة', 'رمز جودة غير معروف'];
const places = governorateOptions();

export function NightsQuality({ date, data, gov, open, loading, affectedCount, playing, canMark, marked, onOpen, onMark }: {
  date: string;
  data?: Awaited<ReturnType<typeof loadQuality>>;
  gov?: string;
  open: boolean;
  loading: boolean;
  affectedCount?: number;
  playing: boolean;
  canMark: boolean;
  marked: boolean;
  onOpen: (open: boolean) => void;
  onMark: () => void;
}) {
  const values = gov ? data?.regional.get(gov) : data?.total;
  const accepted = values ? values[0] + values[1] + values[2] : 0;
  return (
    <details open={open} className="border-t border-nights-border" onToggle={(event) => onOpen(event.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold focus-visible:outline-2 focus-visible:outline-nights-accent">ما جودة الرصد؟</summary>
      <div className="space-y-2 pb-2 text-sm text-nights-muted">
        <p>{date}{gov && ` · محافظة ${GOVERNORATES_BY_ID[gov].nameAr}`}</p>
        {!values && <p role="status">{playing ? 'أوقف التشغيل لعرض جودة الرصد.' : loading ? 'جارٍ تحميل بيانات جودة الرصد…' : 'بيانات جودة الرصد غير متاحة لهذا الشهر.'}</p>}
        {data && values && (
          <>
            {accepted ? <dl className="grid gap-x-3 gap-y-1">
              {classes.slice(0, 3).map((label, index) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <dt>{label}</dt>
                  <dd><bdi dir="ltr">{formatNumber(values[index] / accepted * 100, 2)}%</bdi></dd>
                </div>
              ))}
            </dl> : <p>لا توجد عيّنات مقبولة في هذا النطاق.</p>}
            <p>تحسب النسب من {formatNumber(accepted, 0)} عيّنة مقبولة. تعني الجودة الجيدة أكثر من 3 عمليات رصد، والضعيفة 3 أو أقل.</p>
            {values[2] > 0 && <p>استُكملت بعض القيم من رصد سابق.</p>}
            <p>في كل سوريا، وسيط عدد عمليات الرصد لكل عيّنة هو <bdi dir="ltr">{formatNumber(data.numMedian, 1)}</bdi> من {formatNumber(data.numEligible, 0)} عيّنة لها عدد مسجّل.</p>
            <p>وسيط الانحراف المعياري الزمني للإشعاع <bdi dir="ltr">{formatNumber(data.stdMedian, 2)} nW/cm²/sr</bdi>، من {formatNumber(data.stdEligible, 0)} عيّنة لها قيمة مسجّلة.</p>
            <p>الخلايا ذات العيّنات المقبولة التي تخلو من رصد جيد: {formatNumber(affectedCount, 0)}</p>
            {canMark && Boolean(affectedCount) && <button type="button" className={nightsControl} aria-pressed={marked} onClick={onMark}>إبراز الخلايا بلا رصد جيد</button>}
            {marked && <p>الإطار المتقطّع يحدّد الخلايا ذات العيّنات المقبولة التي تخلو من رصد جيد.</p>}
            <Table regionLabel="أعداد عيّنات جودة الرصد حسب المحافظة">
              <TableHeader>
                <TableRow className="border-nights-border hover:bg-transparent">
                  <TableHead scope="col" className="text-nights-ink">المحافظة</TableHead>
                  {classes.map((label) => <TableHead key={label} scope="col" className="text-nights-ink">{label}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {places.map(({ value, label }) => (
                  <TableRow key={value} className="border-nights-border hover:bg-transparent">
                    <TableHead scope="row" className="text-nights-ink">{label}</TableHead>
                    {data.regional.get(value)?.map((number, index) => <TableCell key={classes[index]}><bdi dir="ltr">{formatNumber(number, 0)}</bdi></TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </div>
    </details>
  );
}
