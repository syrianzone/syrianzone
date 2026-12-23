import { formatNumber } from '@/Lib/number';
import { cn } from '@/Lib/utils';
import { NETWORK_LABELS, VALUES, type Network, type TelecomUnit } from '@/Domain/atlas/telecom/measures';

const NETWORKS: readonly Network[] = ['mobile', 'fixed'];
const ROWS = [
  { key: 'download', label: 'التنزيل', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'upload', label: 'الرفع', unit: 'ميغابت/ث', decimals: 1 },
  { key: 'latency', label: 'زمن الاستجابة', unit: 'ملّي ثانية', decimals: 0 },
  { key: 'tests', label: 'عدد الاختبارات', unit: '', decimals: 0 },
] as const;

/** Every figure of one unit, both networks side by side. */
export function NetworkFigures({ unit, className }: { unit: TelecomUnit; className?: string }) {
  return (
    <table className={cn('w-full', className)}>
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
  );
}
