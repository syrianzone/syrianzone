import { cn } from '@/Lib/utils';
import type { SeatGroup } from './dimensions';

interface Props {
    groups: readonly SeatGroup[];
    chosen: string | null;
    onChoose: (key: string | null) => void;
    /** The whole map leaves its south-east corner free; every other picture keeps its foot free instead. */
    corner: boolean;
}

/** What each colour means and how many seats wear it; pressing one keeps only those. */
export function SeatLegend({ groups, chosen, onChoose, corner }: Props) {
    if (groups.length === 0) return null;
    return (
        <div
            role="group"
            aria-label="تصفية الأعضاء"
            className={cn('flex flex-wrap justify-center gap-x-1 gap-y-0.5 px-3 pb-3 sm:absolute sm:p-0', corner ? 'sm:bottom-4 sm:start-4 sm:flex-col sm:items-start' : 'sm:inset-x-3 sm:bottom-3')}
        >
            {groups.map(({ key, label, count, color }) => (
                <button
                    key={key}
                    type="button"
                    aria-pressed={chosen === key}
                    onClick={() => onChoose(chosen === key ? null : key)}
                    className={cn('inline-flex min-h-8 items-center gap-2 rounded-md px-2.5 text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', chosen === key && 'bg-muted ring-1 ring-primary')}
                >
                    <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
                    <span className="font-semibold">{label}</span>
                    <span className="tabular-nums text-muted-foreground">{count}</span>
                </button>
            ))}
        </div>
    );
}
