import { PageHeader } from '@/Components/layout';
import { memberCount } from './data';

export default function Hero2026({ total, female, male }: { total: number; female: number; male: number }) {
    return (
        <PageHeader
            title="أعضاء مجلس الشعب السوري 2026: الأسماء حسب المحافظة"
            divider
            actions={
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                    <span className="font-semibold text-foreground">{memberCount(total)}</span>
                    <span aria-hidden="true">·</span>
                    <span>ذكور {male}</span>
                    <span aria-hidden="true">·</span>
                    <span>إناث {female}</span>
                </div>
            }
        />
    );
}
