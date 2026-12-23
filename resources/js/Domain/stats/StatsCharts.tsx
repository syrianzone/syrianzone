import { useId } from 'react';
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    LabelList,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { formatNumber } from '@/Lib/number';

/**
 * Shared Recharts theme styling — strictly CSS variables so all 14 Al-Madar
 * themes (light + dark) render with crisp contrast and zero hardcoded hex.
 */
const AXIS_TICK = { fill: 'hsl(var(--muted-foreground))', fontSize: 11 };

const TOOLTIP_STYLE = {
    contentStyle: {
        backgroundColor: 'hsl(var(--popover))',
        borderColor: 'hsl(var(--border))',
        color: 'hsl(var(--popover-foreground))',
        borderRadius: '10px',
        fontSize: '12px',
        direction: 'rtl' as const,
        textAlign: 'right' as const,
        boxShadow: '0 8px 24px -8px hsl(var(--foreground) / 0.14)',
    },
    itemStyle: { color: 'hsl(var(--popover-foreground))' },
    labelStyle: { color: 'hsl(var(--foreground))', fontWeight: 700, marginBottom: '4px' },
};

/** Ordered semantic palette using theme tokens (works in light + dark across all 14 themes). */
export const CHART_PALETTE = [
    'hsl(var(--primary))',
    'hsl(var(--info))',
    'hsl(var(--success))',
    'hsl(var(--warning))',
    'hsl(var(--destructive))',
    'hsl(var(--primary) / 0.55)',
    'hsl(var(--muted-foreground))',
] as const;

/** Screen-reader accessible fallback table paired with every SVG chart. */
function SrChartTable({
    caption,
    rows,
    valueHeader = 'القيمة',
}: {
    caption: string;
    rows: { label: string; value: string | number }[];
    valueHeader?: string;
}) {
    return (
        <div className="sr-only">
            <table>
                <caption>{caption}</caption>
                <thead>
                    <tr>
                        <th scope="col">الفئة</th>
                        <th scope="col">{valueHeader}</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.label}>
                            <th scope="row">{row.label}</th>
                            <td>{row.value}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export interface DonutDatum {
    key: string;
    label: string;
    value: number;
    color: string;
}

/** Interactive Donut / Pie chart with center metric callout + clean legend. */
export function DonutBreakdownChart({
    data,
    centerValue,
    centerLabel,
    caption,
    emptyLabel = 'لا توجد بيانات بعد.',
    valueSuffix = '',
}: {
    data: readonly DonutDatum[];
    centerValue: string;
    centerLabel: string;
    caption: string;
    emptyLabel?: string;
    valueSuffix?: string;
}) {
    const visible = data.filter((d) => d.value > 0);
    const total = visible.reduce((sum, d) => sum + d.value, 0);

    if (total === 0) {
        return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    return (
        <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-[200px_minmax(0,1fr)]">
            <SrChartTable
                caption={caption}
                rows={visible.map((d) => ({
                    label: d.label,
                    value: `${formatNumber(d.value, 0)}${valueSuffix}`,
                }))}
            />

            <div className="relative mx-auto h-[200px] w-[200px]" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart accessibilityLayer={false}>
                        <Pie
                            data={visible}
                            dataKey="value"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            innerRadius={62}
                            outerRadius={88}
                            paddingAngle={visible.length > 1 ? 2 : 0}
                            stroke="hsl(var(--background))"
                            strokeWidth={2}
                            rootTabIndex={-1}
                            isAnimationActive={false}
                        >
                            {visible.map((entry) => (
                                <Cell key={entry.key} fill={entry.color} />
                            ))}
                        </Pie>
                        <Tooltip
                            {...TOOLTIP_STYLE}
                            formatter={(val: unknown) => [
                                `${formatNumber(Number(val), 0)}${valueSuffix}`,
                                '',
                            ]}
                        />
                    </PieChart>
                </ResponsiveContainer>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span
                        dir="ltr"
                        className="font-display text-2xl font-extrabold leading-none text-foreground tabular-nums"
                    >
                        {centerValue}
                    </span>
                    <span className="mt-1 text-[11px] font-medium text-muted-foreground">{centerLabel}</span>
                </div>
            </div>

            <ul className="space-y-2.5 text-sm">
                {visible.map((item) => {
                    const pct = Math.round((item.value / total) * 100);
                    return (
                        <li key={item.key} className="flex items-center justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-2">
                                <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: item.color }}
                                    aria-hidden="true"
                                />
                                <span className="truncate text-foreground">{item.label}</span>
                            </span>
                            <span className="shrink-0 text-xs font-bold text-foreground">
                                <span dir="ltr" className="tabular-nums">
                                    {formatNumber(item.value, 0)}
                                    {valueSuffix}
                                </span>
                                <span className="ms-1.5 font-normal text-muted-foreground">
                                    (<span dir="ltr" className="tabular-nums">{pct}%</span>)
                                </span>
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export interface TrendDatum {
    day: string;
    votes: number;
}

/** Smooth gradient AreaChart for daily voting activity. */
export function VotingTrendAreaChart({
    data,
    caption,
    emptyLabel = 'لا توجد بيانات يومية مسجّلة بعد.',
    seriesLabel = 'التصويت اليومي',
    unitLabel = 'صوت',
}: {
    data: readonly TrendDatum[];
    caption: string;
    emptyLabel?: string;
    seriesLabel?: string;
    unitLabel?: string;
}) {
    const gradientId = useId().replace(/:/g, '');

    if (data.length === 0) {
        return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    const formatted = data.map((d) => {
        const cleanDate = d.day.slice(0, 10);
        const parts = cleanDate.split('-');
        const shortDay = parts.length === 3 ? `${parts[2]}/${parts[1]}` : cleanDate;
        return {
            ...d,
            cleanDate,
            shortDay,
        };
    });

    return (
        <div>
            <SrChartTable
                caption={caption}
                rows={formatted.map((d) => ({ label: d.cleanDate, value: formatNumber(d.votes, 0) }))}
                valueHeader="الأصوات"
            />
            <div className="h-[220px] w-full" dir="ltr" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart accessibilityLayer={false} data={formatted} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                        <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.32} />
                                <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="hsl(var(--border))"
                        />
                        <XAxis
                            dataKey="shortDay"
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            minTickGap={24}
                        />
                        <YAxis
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            width={48}
                            allowDecimals={false}
                            tickFormatter={(v: number) => formatNumber(v, 0)}
                        />
                        <Tooltip
                            {...TOOLTIP_STYLE}
                            labelFormatter={(_label, payload) =>
                                payload?.[0]?.payload?.cleanDate ? String(payload[0].payload.cleanDate) : ''
                            }
                            formatter={(val: unknown) => [
                                `${formatNumber(Number(val), 0)} ${unitLabel}`,
                                seriesLabel,
                            ]}
                        />
                        <Area
                            type="monotone"
                            dataKey="votes"
                            stroke="hsl(var(--primary))"
                            strokeWidth={2.5}
                            fill={`url(#${gradientId})`}
                            activeDot={{ r: 5, fill: 'hsl(var(--primary))', stroke: 'hsl(var(--background))', strokeWidth: 2 }}
                            isAnimationActive={false}
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

export interface CategoryBarDatum {
    key: string;
    label: string;
    value: number;
    meta?: string;
}

/** Vertical BarChart for comparing sectors, cities, governorates, or tiers. */
export function CategoryColumnChart({
    data,
    caption,
    valueLabel = 'العدد',
    valueSuffix = '',
    color = 'hsl(var(--primary))',
    emptyLabel = 'لا توجد بيانات بعد.',
    height = 230,
}: {
    data: readonly CategoryBarDatum[];
    caption: string;
    valueLabel?: string;
    valueSuffix?: string;
    color?: string;
    emptyLabel?: string;
    height?: number;
}) {
    if (data.length === 0) {
        return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    return (
        <div>
            <SrChartTable
                caption={caption}
                rows={data.map((d) => ({
                    label: d.label,
                    value: `${formatNumber(d.value, 1)}${valueSuffix}`,
                }))}
                valueHeader={valueLabel}
            />
            <div style={{ height }} className="w-full" dir="ltr" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart accessibilityLayer={false} data={[...data]} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                        <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="hsl(var(--border))"
                        />
                        <XAxis
                            dataKey="label"
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            interval={0}
                            tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)}
                        />
                        <YAxis
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            width={36}
                            allowDecimals={false}
                        />
                        <Tooltip
                            {...TOOLTIP_STYLE}
                            cursor={{ fill: 'hsl(var(--muted) / 0.5)' }}
                            formatter={(val: unknown) => [
                                `${formatNumber(Number(val), 1)}${valueSuffix}`,
                                valueLabel,
                            ]}
                        />
                        <Bar
                            dataKey="value"
                            fill={color}
                            radius={[6, 6, 0, 0]}
                            maxBarSize={42}
                            isAnimationActive={false}
                        />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

/** Horizontal BarChart for ranked people, places, or long Arabic labels. */
export function HorizontalRankChart({
    data,
    caption,
    valueLabel = 'القيمة',
    valueSuffix = '',
    color = 'hsl(var(--primary))',
    maxDomain,
    emptyLabel = 'لا توجد بيانات بعد.',
}: {
    data: readonly CategoryBarDatum[];
    caption: string;
    valueLabel?: string;
    valueSuffix?: string;
    color?: string;
    maxDomain?: number;
    emptyLabel?: string;
}) {
    if (data.length === 0) {
        return <p className="py-10 text-center text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    const height = Math.max(176, data.length * 40 + 20);

    return (
        <div>
            <SrChartTable
                caption={caption}
                rows={data.map((d) => ({
                    label: d.label,
                    value: `${formatNumber(d.value, 1)}${valueSuffix}`,
                }))}
                valueHeader={valueLabel}
            />
            <div style={{ height }} className="w-full" dir="ltr" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                        accessibilityLayer={false}
                        data={[...data]}
                        layout="vertical"
                        margin={{ top: 4, right: 8, left: 36, bottom: 4 }}
                    >
                        <CartesianGrid
                            strokeDasharray="3 3"
                            horizontal={false}
                            stroke="hsl(var(--border))"
                        />
                        <XAxis
                            type="number"
                            reversed
                            tick={AXIS_TICK}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(v: number) => formatNumber(v, 0)}
                            domain={maxDomain ? [0, maxDomain] : [0, 'auto']}
                        />
                        <YAxis
                            type="category"
                            orientation="right"
                            dataKey="label"
                            tick={{ fill: 'hsl(var(--foreground))', fontSize: 12 }}
                            tickLine={false}
                            axisLine={false}
                            width={142}
                            tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)}
                        />
                        <Tooltip
                            {...TOOLTIP_STYLE}
                            cursor={{ fill: 'hsl(var(--muted) / 0.5)' }}
                            formatter={(val: unknown, _name: unknown, props: { payload?: CategoryBarDatum }) => {
                                const meta = props?.payload?.meta ? ` · ${props.payload.meta}` : '';
                                return [`${formatNumber(Number(val), 1)}${valueSuffix}${meta}`, valueLabel];
                            }}
                        />
                        <Bar
                            dataKey="value"
                            fill={color}
                            radius={[6, 0, 0, 6]}
                            barSize={20}
                            isAnimationActive={false}
                        >
                            <LabelList
                                dataKey="value"
                                content={(props) => {
                                    const x = Number(props.x ?? 0);
                                    const y = Number(props.y ?? 0);
                                    const w = Number(props.width ?? 0);
                                    const h = Number(props.height ?? 0);
                                    const val = props.value;
                                    if (val === undefined || val === null) return null;
                                    // With XAxis reversed, the bar's tip is the leftmost edge (min(x, x + w)).
                                    const tipX = Math.min(x, x + w) - 6;
                                    return (
                                        <text
                                            x={tipX}
                                            y={y + h / 2}
                                            dy={4}
                                            textAnchor="end"
                                            fill="hsl(var(--muted-foreground))"
                                            fontSize={11}
                                            fontWeight={700}
                                        >
                                            {`${formatNumber(Number(val), 1)}${valueSuffix}`}
                                        </text>
                                    );
                                }}
                            />
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

/** Compact ring gauge for quiz scores & accuracy rates (0–100%). */
export function ScoreRingGauge({
    percentage,
    centerText,
    label,
    sublabel,
    color = 'hsl(var(--primary))',
}: {
    percentage: number | null;
    centerText: string;
    label: string;
    sublabel?: string;
    color?: string;
}) {
    const safePct = percentage === null || !Number.isFinite(percentage) ? 0 : Math.max(0, Math.min(100, percentage));
    const ringData = [
        { name: 'filled', value: safePct },
        { name: 'rest', value: Math.max(0, 100 - safePct) },
    ];

    return (
        <div className="flex items-center gap-4">
            <div className="relative h-[92px] w-[92px] shrink-0" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart accessibilityLayer={false}>
                        <Pie
                            data={ringData}
                            dataKey="value"
                            cx="50%"
                            cy="50%"
                            startAngle={90}
                            endAngle={-270}
                            innerRadius={32}
                            outerRadius={42}
                            stroke="none"
                            rootTabIndex={-1}
                            isAnimationActive={false}
                        >
                            <Cell fill={percentage === null ? 'hsl(var(--muted))' : color} />
                            <Cell fill="hsl(var(--muted))" />
                        </Pie>
                    </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span
                        dir="ltr"
                        className="font-display text-base font-extrabold text-foreground tabular-nums"
                    >
                        {centerText}
                    </span>
                </div>
            </div>
            <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">
                    {label}
                    <span className="sr-only"> — {centerText}</span>
                </p>
                {sublabel ? <p className="mt-0.5 text-xs text-muted-foreground">{sublabel}</p> : null}
            </div>
        </div>
    );
}
