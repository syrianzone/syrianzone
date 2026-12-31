import type { ReactNode } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowUpLeft } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/Components/ui/card';
import { cn } from '@/Lib/utils';
import { formatCompact, formatNumber } from '@/Lib/number';

/** Renders a Western-digit number inside an explicit LTR island with tabular alignment. */
export function StatNumber({
    value,
    compact = false,
    suffix,
    maximumFractionDigits = 1,
    className,
}: {
    value: number | null | undefined;
    compact?: boolean;
    suffix?: string;
    maximumFractionDigits?: number;
    className?: string;
}) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
        return <span className={cn('text-muted-foreground', className)}>—</span>;
    }

    if (compact) {
        const { value: digits, word } = formatCompact(value);
        return (
            <span className={cn('inline-flex items-baseline gap-1', className)}>
                <span dir="ltr" className="tabular-nums">
                    {digits}
                    {suffix ?? ''}
                </span>
                {word ? <span className="text-[0.65em] font-semibold text-muted-foreground">{word}</span> : null}
            </span>
        );
    }

    return (
        <span dir="ltr" className={cn('tabular-nums', className)}>
            {formatNumber(value, maximumFractionDigits)}
            {suffix ?? ''}
        </span>
    );
}

/** Single-level Card section — reuses Components/ui/card with zero nested boxes inside. */
export function StatsSection({
    icon,
    title,
    description,
    action,
    children,
    className,
}: {
    icon?: ReactNode;
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <Card className={cn('border-border bg-card', className)}>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-4">
                <div className="flex items-start gap-2.5">
                    {icon ? <span className="mt-0.5 shrink-0">{icon}</span> : null}
                    <div className="space-y-0.5">
                        <CardTitle className="font-display text-base font-extrabold tracking-tight sm:text-lg">
                            <h2 className="text-inherit font-inherit leading-inherit">{title}</h2>
                        </CardTitle>
                        {description ? (
                            <CardDescription className="text-xs">{description}</CardDescription>
                        ) : null}
                    </div>
                </div>
                {action ? <div className="shrink-0">{action}</div> : null}
            </CardHeader>
            <CardContent className="space-y-5">{children}</CardContent>
        </Card>
    );
}

/** Borderless typographic metric strip — replaces boxes-inside-boxes with clean hairlines. */
export function MetricStrip({
    items,
    className,
}: {
    items: {
        label: ReactNode;
        value: ReactNode;
        hint?: ReactNode;
        tone?: 'default' | 'primary' | 'success' | 'warning' | 'destructive';
    }[];
    className?: string;
}) {
    const toneClass = {
        default: 'text-foreground',
        primary: 'text-primary',
        success: 'text-success',
        warning: 'text-warning',
        destructive: 'text-destructive',
    } as const;

    return (
        <dl
            className={cn(
                'grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4',
                items.length === 3 && 'sm:grid-cols-3',
                items.length === 2 && 'sm:grid-cols-2',
                className,
            )}
        >
            {items.map((item, idx) => (
                <div key={idx} className="min-w-0 border-s-2 border-border/80 ps-3">
                    <dt className="text-xs text-muted-foreground">{item.label}</dt>
                    <dd
                        className={cn(
                            'mt-1 font-display text-2xl font-extrabold leading-none',
                            toneClass[item.tone ?? 'default'],
                        )}
                    >
                        {item.value}
                    </dd>
                    {item.hint ? (
                        <dd className="mt-1 text-[11px] text-muted-foreground">{item.hint}</dd>
                    ) : null}
                </div>
            ))}
        </dl>
    );
}

export interface StackedSegment {
    key: string;
    label: string;
    count: number;
    barClass: string;
    dotClass: string;
}

/** Proportional multi-segment progress bar with accessible legend using theme tokens. */
export function StackedDistributionBar({
    segments,
    emptyLabel = 'لا توجد بيانات بعد.',
    ariaLabel,
    compact = false,
}: {
    segments: readonly StackedSegment[];
    emptyLabel?: string;
    ariaLabel: string;
    compact?: boolean;
}) {
    const visible = segments.filter((s) => s.count > 0);
    const total = visible.reduce((sum, s) => sum + s.count, 0);

    if (total === 0) {
        return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    return (
        <div className="space-y-3">
            <div
                className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={ariaLabel}
            >
                {visible.map((seg) => {
                    const pct = (seg.count / total) * 100;
                    return (
                        <div
                            key={seg.key}
                            className={cn('h-full transition-all', seg.barClass)}
                            style={{ width: `${pct}%` }}
                            title={`${seg.label}: ${formatNumber(seg.count, 0)} (${formatNumber(pct, 1)}%)`}
                        />
                    );
                })}
            </div>

            <ul
                className={cn(
                    'text-xs',
                    compact ? 'space-y-1.5' : 'grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3',
                )}
            >
                {visible.map((seg) => {
                    const pct = Math.round((seg.count / total) * 100);
                    return (
                        <li key={seg.key} className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1.5">
                                <span
                                    className={cn('h-2.5 w-2.5 shrink-0 rounded-full', seg.dotClass)}
                                    aria-hidden="true"
                                />
                                <span className="truncate text-muted-foreground">{seg.label}</span>
                            </span>
                            <span className="shrink-0 font-semibold text-foreground">
                                <StatNumber value={seg.count} maximumFractionDigits={0} />
                                <span className="ms-1 font-normal text-muted-foreground">
                                    (<StatNumber value={pct} suffix="%" maximumFractionDigits={0} />)
                                </span>
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export interface RankedBarItem {
    key: string;
    label: string;
    sublabel?: string | null;
    href?: string | null;
    value: number;
    maxOverride?: number;
    displayValue?: ReactNode;
    share?: number;
}

/** Horizontal ranked bar list — SSR-safe, RTL-native, supports clickable links and log-scale widths for skewed data. */
export function RankedBarList({
    items,
    emptyLabel = 'لا توجد بيانات بعد.',
    barClass = 'bg-primary',
    logScale = false,
}: {
    items: readonly RankedBarItem[];
    emptyLabel?: string;
    barClass?: string;
    logScale?: boolean;
}) {
    if (items.length === 0) {
        return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    const max = Math.max(1, ...items.map((item) => item.maxOverride ?? item.value));

    return (
        <ul className="space-y-3">
            {items.map((item) => {
                const ratio = logScale
                    ? Math.log10(Math.max(1, item.value) + 1) / Math.log10(max + 1)
                    : item.value / max;
                const widthPct = Math.max(5, Math.min(100, Math.round(ratio * 100)));
                return (
                    <li key={item.key} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                            <div className="min-w-0">
                                {item.href ? (
                                    <Link
                                        href={item.href}
                                        className="font-semibold text-foreground transition-colors hover:text-primary hover:underline"
                                    >
                                        {item.label}
                                    </Link>
                                ) : (
                                    <span className="font-medium text-foreground">{item.label}</span>
                                )}
                                {item.sublabel ? (
                                    <span className="ms-1.5 text-xs text-muted-foreground">{item.sublabel}</span>
                                ) : null}
                            </div>
                            <span className="shrink-0 text-xs font-bold text-foreground">
                                {item.displayValue ?? <StatNumber value={item.value} maximumFractionDigits={0} />}
                                {item.share !== undefined ? (
                                    <span className="ms-1 font-normal text-muted-foreground">
                                        (<StatNumber value={item.share} suffix="%" maximumFractionDigits={1} />)
                                    </span>
                                ) : null}
                            </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                                className={cn('h-full rounded-full transition-all', barClass)}
                                style={{ width: `${widthPct}%` }}
                            />
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

/** Compact inline link to jump from a stats section into its module. */
export function ModuleDeepLink({ href, label }: { href: string; label: string }) {
    return (
        <Link
            href={href}
            className="inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
            <span>{label}</span>
            <ArrowUpLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
    );
}
