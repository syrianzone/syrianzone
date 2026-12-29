import { useId } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowLeft, GitBranch } from 'lucide-react';
import { formatGovtDate, officialInitials } from '@/Domain/govtcvs/constants';
import {
    MINISTRY_STATUS_LABELS,
    type MinistrySummary,
} from '@/Domain/ministries/types';
import { smoothConnectorPath } from '../_lib/timelineModel';

interface MinistryLineageDiagramProps {
    ministry: MinistrySummary;
}

function shortName(name: string): string {
    return name.replace(/^وزارة\s+/, '');
}

/**
 * Compact architectural SVG flow strip rendered inside a single ministry page (`/ministries/{slug}`),
 * illustrating predecessors, successors, and chronological minister succession along one smooth rail.
 */
export function MinistryLineageDiagram({ ministry }: MinistryLineageDiagramProps) {
    const uid = useId().replace(/:/g, '');
    const chronologicalHolders = [...ministry.holders].sort((a, b) =>
        (a.start_date ?? '').localeCompare(b.start_date ?? ''),
    );

    const hasPredecessors = ministry.predecessors.length > 0;
    const hasSuccessors = ministry.successors.length > 0;
    const hasMultipleHolders = chronologicalHolders.length > 1;

    if (!hasPredecessors && !hasSuccessors && !hasMultipleHolders) {
        return null;
    }

    const svgW = 860;
    const svgH = Math.max(
        152,
        Math.max(ministry.predecessors.length, ministry.successors.length, 1) * 48 + 48,
    );
    const centerY = svgH / 2;
    const railRight = hasPredecessors ? 610 : 790;
    const railLeft = hasSuccessors ? 250 : 70;
    const span = Math.max(120, railRight - railLeft);

    return (
        <div className="sz-ministries-stage overflow-hidden rounded-xl border border-border/80 bg-card p-4 text-card-foreground sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                    <GitBranch className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>المسار المؤسسي وتعاقب المسؤولين</span>
                </span>
                <span className="text-muted-foreground">
                    من الأقدم (يمين) إلى الأحدث (يسار)
                </span>
            </div>

            <div className="overflow-x-auto overscroll-x-contain">
                <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    role="img"
                    aria-label={`المسار الزمني والمؤسسي لـ ${ministry.name_ar}`}
                    className="block h-auto min-w-[600px] w-full"
                >
                    <defs>
                        {chronologicalHolders.map((h, i) => {
                            const ratio =
                                chronologicalHolders.length === 1
                                    ? 0.5
                                    : i / (chronologicalHolders.length - 1);
                            const cx = railRight - ratio * span;
                            return (
                                <clipPath key={`mclip-${i}`} id={`${uid}-h-${i}`}>
                                    <circle cx={cx} cy={centerY} r={16} />
                                </clipPath>
                            );
                        })}
                    </defs>

                    {/* Predecessor converging Bézier paths (right side) */}
                    {ministry.predecessors.map((pred, idx) => {
                        const y1 =
                            ((idx + 0.5) / ministry.predecessors.length) * (svgH - 28) + 14;
                        const d = smoothConnectorPath(695, y1, railRight + 18, centerY);
                        return (
                            <g key={`pred-path-${pred.slug}`}>
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="hsl(var(--min-track-merge))"
                                    strokeWidth={7}
                                    strokeOpacity={0.2}
                                    strokeLinecap="round"
                                />
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="hsl(var(--min-track-merge))"
                                    strokeWidth={2.2}
                                    strokeLinecap="round"
                                />
                                <rect
                                    x={698}
                                    y={y1 - 15}
                                    width={152}
                                    height={30}
                                    rx={8}
                                    fill="hsl(var(--card))"
                                    stroke="hsl(var(--border))"
                                />
                                <text
                                    x={774}
                                    y={y1 + 4}
                                    textAnchor="middle"
                                    direction="rtl"
                                    fill="hsl(var(--foreground))"
                                    fontSize={11}
                                    fontWeight={700}
                                >
                                    {shortName(pred.name_ar)}
                                </text>
                            </g>
                        );
                    })}

                    {/* Successor diverging Bézier paths (left side) */}
                    {ministry.successors.map((succ, idx) => {
                        const y2 =
                            ((idx + 0.5) / ministry.successors.length) * (svgH - 28) + 14;
                        const d = smoothConnectorPath(railLeft - 18, centerY, 165, y2);
                        return (
                            <g key={`succ-path-${succ.slug}`}>
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="hsl(var(--min-track-split))"
                                    strokeWidth={7}
                                    strokeOpacity={0.2}
                                    strokeLinecap="round"
                                />
                                <path
                                    d={d}
                                    fill="none"
                                    stroke="hsl(var(--min-track-split))"
                                    strokeWidth={2.2}
                                    strokeLinecap="round"
                                />
                                <rect
                                    x={10}
                                    y={y2 - 15}
                                    width={152}
                                    height={30}
                                    rx={8}
                                    fill="hsl(var(--card))"
                                    stroke="hsl(var(--min-track-split))"
                                    strokeWidth={1.3}
                                />
                                <text
                                    x={86}
                                    y={y2 + 4}
                                    textAnchor="middle"
                                    direction="rtl"
                                    fill="hsl(var(--foreground))"
                                    fontSize={11}
                                    fontWeight={700}
                                >
                                    {shortName(succ.name_ar)}
                                </text>
                            </g>
                        );
                    })}

                    {/* Central ministry rail */}
                    <line
                        x1={railRight}
                        y1={centerY}
                        x2={railLeft}
                        y2={centerY}
                        stroke="hsl(var(--min-track-steady))"
                        strokeWidth={8}
                        strokeOpacity={0.22}
                        strokeLinecap="round"
                    />
                    <line
                        x1={railRight}
                        y1={centerY}
                        x2={railLeft}
                        y2={centerY}
                        stroke="hsl(var(--min-track-steady))"
                        strokeWidth={3}
                        strokeLinecap="round"
                    />

                    {/* Chronological holder nodes */}
                    {chronologicalHolders.map((h, i) => {
                        const ratio =
                            chronologicalHolders.length === 1
                                ? 0.5
                                : i / (chronologicalHolders.length - 1);
                        const cx = railRight - ratio * span;
                        const ringVar = h.is_current
                            ? 'var(--min-track-merge)'
                            : 'var(--min-track-steady)';

                        return (
                            <g key={`holder-node-${h.name}-${i}`}>
                                <circle
                                    cx={cx}
                                    cy={centerY}
                                    r={18.5}
                                    fill="hsl(var(--background))"
                                    stroke={`hsl(${ringVar})`}
                                    strokeWidth={h.is_current ? 2.6 : 1.8}
                                />
                                {h.portrait_url ? (
                                    <image
                                        href={h.portrait_url}
                                        x={cx - 16}
                                        y={centerY - 16}
                                        width={32}
                                        height={32}
                                        preserveAspectRatio="xMidYMid slice"
                                        clipPath={`url(#${uid}-h-${i})`}
                                    />
                                ) : (
                                    <>
                                        <circle cx={cx} cy={centerY} r={16} fill="hsl(var(--card))" />
                                        <text
                                            x={cx}
                                            y={centerY + 4}
                                            textAnchor="middle"
                                            fill="hsl(var(--foreground))"
                                            fontSize={10.5}
                                            fontWeight={700}
                                        >
                                            {officialInitials(h.name)}
                                        </text>
                                    </>
                                )}
                                <text
                                    x={cx}
                                    y={centerY - 26}
                                    textAnchor="middle"
                                    fill="hsl(var(--foreground))"
                                    fontSize={11}
                                    fontWeight={h.is_current ? 800 : 600}
                                >
                                    {h.name}
                                </text>
                                {h.start_date && (
                                    <text
                                        x={cx}
                                        y={centerY + 36}
                                        textAnchor="middle"
                                        fill="hsl(var(--muted-foreground))"
                                        fontSize={10}
                                    >
                                        {formatGovtDate(h.start_date)}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>

            {(hasPredecessors || hasSuccessors) && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3 text-xs">
                    {ministry.predecessors.map((p) => (
                        <Link
                            key={`p-link-${p.slug}`}
                            href={`/ministries/${p.slug}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-border/70 bg-card px-2.5 font-medium text-foreground hover:border-foreground/50"
                        >
                            <span>{p.name_ar}</span>
                            <span className="text-muted-foreground">
                                ({MINISTRY_STATUS_LABELS[p.status]})
                            </span>
                        </Link>
                    ))}
                    {hasPredecessors && (
                        <ArrowLeft className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span className="rounded-md bg-foreground px-2.5 py-1 font-bold text-background">
                        {ministry.name_ar}
                    </span>
                    {hasSuccessors && (
                        <ArrowLeft className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    )}
                    {ministry.successors.map((s) => (
                        <Link
                            key={`s-link-${s.slug}`}
                            href={`/ministries/${s.slug}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-border/70 bg-card px-2.5 font-semibold text-foreground hover:border-foreground/50"
                        >
                            <span>{s.name_ar}</span>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}
