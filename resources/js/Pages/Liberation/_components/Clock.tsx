import type { CSSProperties } from 'react';
import type { Shares } from '@/Domain/liberation/hours';
import { formatNumber } from '@/Lib/number';
import type { Status } from '../_lib/status';

const SIDES: { key: keyof Shares; label: string; color: string }[] = [
    { key: 'free', label: 'محررة', color: '--side-free' },
    { key: 'regime', label: 'النظام', color: '--side-regime' },
    { key: 'sdf', label: 'قسد', color: '--side-sdf' },
    { key: 'apart', label: 'خارج الدولة', color: '--side-apart' },
];

const fill = (color: string): CSSProperties => ({ backgroundColor: `hsl(var(${color}))` });

/** The hour, and who holds the land at it: the bar is also the map's legend. */
export function Clock({ status }: { status: Status }) {
    const { day, date, hour, shares, freed } = status;
    return (
        <div data-over className="w-[13.5rem] rounded-2xl border border-border/60 bg-background/75 p-3 backdrop-blur-md sm:w-72 sm:p-4">
            <div className="flex min-h-10 items-center justify-between gap-3 sm:min-h-12">
                <div>
                    {day !== null && <p className="font-display text-2xl font-extrabold leading-none sm:text-3xl">اليوم {day}</p>}
                    <p className={day === null ? 'font-display text-xl font-extrabold leading-tight sm:text-2xl' : 'mt-1 text-xs text-muted-foreground sm:text-sm'}>{date}</p>
                </div>
                {hour && <p dir="ltr" className="font-display text-xl font-bold tabular-nums text-muted-foreground sm:text-2xl">{hour}</p>}
            </div>
            <div aria-hidden="true" className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full">
                {SIDES.map(({ key, color }) => (
                    <span key={key} className="h-full rounded-[2px]" style={{ ...fill(color), flexGrow: shares[key], flexBasis: 0 }} />
                ))}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs sm:justify-between sm:gap-x-2">
                {SIDES.filter(({ key }) => shares[key] >= 0.01).map(({ key, label, color }) => (
                    <li key={key} className="flex items-center gap-1.5">
                        <span aria-hidden="true" className="size-2 rounded-[2.5px]" style={fill(color)} />
                        {label}
                        <span className="tabular-nums text-muted-foreground">{Math.round(shares[key] * 100)}%</span>
                    </li>
                ))}
            </ul>
            {hour && freed > 0 && (
                <p className="mt-2 hidden text-xs text-muted-foreground sm:block">
                    <b className="font-display text-base tabular-nums text-foreground">{formatNumber(freed)}</b> بلدة وقرية خرجت من يد النظام
                </p>
            )}
        </div>
    );
}
