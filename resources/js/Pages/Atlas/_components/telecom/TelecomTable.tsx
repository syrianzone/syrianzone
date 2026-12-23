import { memo } from 'react';
import { ChevronDown } from 'lucide-react';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';
import { UNITS, VALUES, type TelecomUnit } from '@/Domain/atlas/telecom/measures';
import { NetworkFigures } from './NetworkFigures';

const COLUMNS = [
  { key: 'mobile_download', label: 'تنزيل الخلوي', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'mobile_upload', label: 'رفع الخلوي', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'mobile_latency', label: 'استجابة الخلوي', unit: 'ملّي ثانية', decimals: 0 },
  { key: 'mobile_tests', label: 'اختبارات الخلوي', unit: '', decimals: 0 },
  { key: 'fixed_download', label: 'تنزيل الثابت', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'fixed_upload', label: 'رفع الثابت', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'fixed_latency', label: 'استجابة الثابت', unit: 'ملّي ثانية', decimals: 0 },
  { key: 'fixed_tests', label: 'اختبارات الثابت', unit: '', decimals: 0 },
];
// A phone row shows these three and opens to all eight.
const MOBILE_COLUMNS = COLUMNS.filter((column) => column.key.endsWith('download') || column.key === 'mobile_latency');

// Damascus's one district repeats the governorate.
const ROWS = UNITS.filter((unit) => unit.id !== 'dist:damascus');

const cell = (unit: TelecomUnit, column: (typeof COLUMNS)[number]) => {
  const value = VALUES[column.key][unit.id];
  return value === undefined ? '—' : formatNumber(value, column.decimals);
};
const nameClass = (unit: TelecomUnit) => (unit.level === 'governorate' ? 'font-bold text-foreground' : 'ps-3 text-foreground');

/** Every figure of the map as text: the governorates in the official order, each followed by its districts. */
export const TelecomTable = memo(function TelecomTable() {
  return (
    <ResponsiveTable
      items={ROWS}
      getKey={(unit) => unit.id}
      mobileLabel="سرعات المحافظات والمناطق"
      regionLabel="جدول سرعات المحافظات والمناطق"
      scrollClassName="max-h-[calc(100dvh-6rem)] print:max-h-none"
      desktopHeader={
        <TableRow>
          <TableHead scope="col" className="sticky start-0 top-0 z-20 bg-muted">الوحدة</TableHead>
          {COLUMNS.map((column) => (
            <TableHead key={column.key} scope="col" className="sticky top-0 z-10 h-auto whitespace-nowrap bg-muted py-2 text-end text-xs">
              {column.label}
              {column.unit && <span className="block font-normal">{column.unit}</span>}
            </TableHead>
          ))}
        </TableRow>
      }
      renderDesktopRow={(unit) => (
        <TableRow key={unit.id} className={cn(unit.level === 'governorate' && 'bg-muted/40')}>
          <TableHead scope="row" className={cn('sticky start-0 h-auto whitespace-nowrap py-2 font-normal', unit.level === 'governorate' ? 'bg-muted' : 'bg-card')}>
            <span className={nameClass(unit)}>{unit.name_ar}</span>
          </TableHead>
          {COLUMNS.map((column) => (
            <TableCell key={column.key} className="whitespace-nowrap px-3 py-2 text-end">
              <span dir="ltr" className="tabular-nums">{cell(unit, column)}</span>
            </TableCell>
          ))}
        </TableRow>
      )}
      renderMobileItem={(unit) => (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 space-y-2">
              <span className={cn('block', nameClass(unit))}>{unit.name_ar}</span>
              <span className={cn('flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground', unit.level === 'district' && 'ps-3')}>
                {MOBILE_COLUMNS.map((column) => (
                  <span key={column.key}>{column.label}: <span dir="ltr" className="font-semibold tabular-nums text-foreground">{cell(unit, column)}</span></span>
                ))}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <NetworkFigures unit={unit} className="mt-2 border-t border-border text-sm" />
        </details>
      )}
    />
  );
});
