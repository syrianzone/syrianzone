import {
    memo,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type ReactNode,
} from 'react';
import { Link } from '@inertiajs/react';
import { ChevronLeft, FileText, Pause, Play, RotateCcw, X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import OfficialAvatar from '@/Domain/govtcvs/OfficialAvatar';
import { formatGovtDate, resolveOfficialPortrait } from '@/Domain/govtcvs/constants';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import {
    MINISTRY_STATUS_LABELS,
    type GovernmentEra,
    type MinistryRestructuring,
    type MinistrySummary,
} from '@/Domain/ministries/types';
import { cn } from '@/Lib/utils';
import {
    CONNECTOR_CURVE_SPAN,
    TONE_LABELS,
    buildFlowGraph,
    cinematicPaceMultiplier,
    computeTrackViewportTargets,
    filterTracks,
    formatTenureDurationAr,
    smoothConnectorPath,
    snapshotAtTime,
    type FlowConnector,
    type FlowFilter,
    type MinistryTrack,
    type TrackTone,
} from '../_lib/timelineModel';

interface MinistriesFlowCanvasProps {
    eras: GovernmentEra[];
    ministries: MinistrySummary[];
    restructurings: MinistryRestructuring[];
    filter: FlowFilter;
}

const FILM_DURATION_SECONDS = 26;
const SPEEDS = [0.5, 1, 1.5, 2] as const;

const TONE_VAR: Record<TrackTone, string> = {
    steady: 'var(--min-track-steady)',
    merge: 'var(--min-track-merge)',
    split: 'var(--min-track-split)',
    new: 'var(--min-track-new)',
    reshuffle: 'var(--min-track-reshuffle)',
    abolished: 'var(--min-track-abolished)',
    sovereign: 'var(--min-track-sovereign)',
};

const MOBILE_SHORT_NAMES: Record<string, string> = {
    presidency: 'رئاسة الجمهورية',
    'prime-minister': 'رئاسة الوزراء',
    'presidency-secretariat': 'أمانة الرئاسة',
    'oil-and-mineral-resources': 'النفط والمعادن',
    economy: 'الاقتصاد والتجارة',
    'internal-trade': 'التجارة الداخلية',
    'industry-and-internal-trade': 'الصناعة والتجارة الداخلية',
    'emergency-and-disaster-management': 'الطوارئ والكوارث',
    'social-affairs': 'الشؤون الاجتماعية',
    'foreign-affairs': 'الخارجية',
    'higher-education': 'التعليم العالي',
    'local-administration': 'الإدارة المحلية',
    communications: 'الاتصالات والتقانة',
    'public-works-and-housing': 'الأشغال والإسكان',
    'central-inspection-and-control': 'الرقابة والتفتيش',
    'land-and-sea-ports': 'المنافذ والجمارك',
    'civil-aviation': 'الطيران المدني',
    'general-intelligence': 'الاستخبارات العامة',
    'central-bank': 'المصرف المركزي',
};

function shortMinistryLabel(name: string, slug?: string, compact?: boolean): string {
    if (compact && slug && MOBILE_SHORT_NAMES[slug]) {
        return MOBILE_SHORT_NAMES[slug];
    }
    return name
        .replace(/^وزارة\s+/, '')
        .replace(/^الهيئة العامة ل/, 'هيئة ')
        .replace(/^الهيئة المركزية ل/, 'هيئة ')
        .replace(/^الأمانة العامة ل/, 'أمانة ');
}

function shortMinisterName(name: string): string {
    const parts = name.trim().split(/\s+/);
    if (parts.length <= 2) return name;
    return `${parts[0]} ${parts[parts.length - 1]}`;
}

function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined') return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type LifecycleGlyph = 'create' | 'abolish' | 'merge' | 'split';

interface BadgeTipPayload {
    id: string;
    badgeLabel: string;
    dateLabel?: string | null;
    title: string;
    detail?: string | null;
    toneVar: string;
    svgX: number;
    svgY: number;
    pinned: boolean;
}

/** Crisp icon-only opaque circular node marking creation (+), abolition (×), merge, or split — with custom hover/tap trigger. */
const LifecycleNodeBadge = memo(function LifecycleNodeBadge({
    cx,
    cy,
    r,
    kind,
    toneVar,
    opacity = 1,
    ariaLabel,
    onHoverStart,
    onHoverEnd,
    onActivate,
}: {
    cx: number;
    cy: number;
    r: number;
    kind: LifecycleGlyph;
    toneVar: string;
    opacity?: number;
    ariaLabel: string;
    onHoverStart?: () => void;
    onHoverEnd?: () => void;
    onActivate?: () => void;
}) {
    const s = r * 0.42;
    return (
        <g
            opacity={opacity}
            className="cursor-pointer"
            aria-label={ariaLabel}
            onMouseEnter={(e) => {
                e.stopPropagation();
                onHoverStart?.();
            }}
            onMouseLeave={(e) => {
                e.stopPropagation();
                onHoverEnd?.();
            }}
            onClick={(e) => {
                e.stopPropagation();
                onActivate?.();
            }}
        >
            {/* Generous transparent touch target so mobile taps never miss */}
            <circle cx={cx} cy={cy} r={Math.max(14, r + 6)} fill="transparent" />
            <circle cx={cx} cy={cy} r={r + 1.4} fill="hsl(var(--background))" />
            <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="hsl(var(--card))"
                stroke={`hsl(${toneVar})`}
                strokeWidth={1.6}
            />
            {kind === 'create' && (
                <path
                    d={`M ${(cx - s).toFixed(1)} ${cy.toFixed(1)} H ${(cx + s).toFixed(1)} M ${cx.toFixed(1)} ${(cy - s).toFixed(1)} V ${(cy + s).toFixed(1)}`}
                    stroke={`hsl(${toneVar})`}
                    strokeWidth={1.6}
                    strokeLinecap="round"
                />
            )}
            {kind === 'abolish' && (
                <path
                    d={`M ${(cx - s * 0.85).toFixed(1)} ${(cy - s * 0.85).toFixed(1)} L ${(cx + s * 0.85).toFixed(1)} ${(cy + s * 0.85).toFixed(1)} M ${(cx + s * 0.85).toFixed(1)} ${(cy - s * 0.85).toFixed(1)} L ${(cx - s * 0.85).toFixed(1)} ${(cy + s * 0.85).toFixed(1)}`}
                    stroke={`hsl(${toneVar})`}
                    strokeWidth={1.6}
                    strokeLinecap="round"
                />
            )}
            {kind === 'merge' && (
                <path
                    d={`M ${(cx + s).toFixed(1)} ${(cy - s * 0.85).toFixed(1)} C ${(cx + s * 0.2).toFixed(1)} ${(cy - s * 0.85).toFixed(1)}, ${(cx + s * 0.1).toFixed(1)} ${cy.toFixed(1)}, ${(cx - s * 0.25).toFixed(1)} ${cy.toFixed(1)} M ${(cx + s).toFixed(1)} ${(cy + s * 0.85).toFixed(1)} C ${(cx + s * 0.2).toFixed(1)} ${(cy + s * 0.85).toFixed(1)}, ${(cx + s * 0.1).toFixed(1)} ${cy.toFixed(1)}, ${(cx - s * 0.25).toFixed(1)} ${cy.toFixed(1)} M ${(cx - s * 0.25).toFixed(1)} ${cy.toFixed(1)} H ${(cx - s * 1.05).toFixed(1)}`}
                    fill="none"
                    stroke={`hsl(${toneVar})`}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                />
            )}
            {kind === 'split' && (
                <path
                    d={`M ${(cx + s * 1.05).toFixed(1)} ${cy.toFixed(1)} H ${(cx + s * 0.25).toFixed(1)} C ${(cx - s * 0.1).toFixed(1)} ${cy.toFixed(1)}, ${(cx - s * 0.2).toFixed(1)} ${(cy - s * 0.85).toFixed(1)}, ${(cx - s).toFixed(1)} ${(cy - s * 0.85).toFixed(1)} M ${(cx + s * 0.25).toFixed(1)} ${cy.toFixed(1)} C ${(cx - s * 0.1).toFixed(1)} ${cy.toFixed(1)}, ${(cx - s * 0.2).toFixed(1)} ${(cy + s * 0.85).toFixed(1)}, ${(cx - s).toFixed(1)} ${(cy + s * 0.85).toFixed(1)}`}
                    fill="none"
                    stroke={`hsl(${toneVar})`}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                />
            )}
        </g>
    );
});

/** Clean opaque silhouette avatar rendered around local origin (0, 0) inside a static circular clipPath. */
const PortraitSilhouette = memo(function PortraitSilhouette({
    r,
    clipPathId,
    dim,
}: {
    r: number;
    clipPathId: string;
    dim?: boolean;
}) {
    const headR = r * 0.31;
    const headCy = -r * 0.16;
    const shTopY = r * 0.24;
    const shBotY = r * 1.05;
    const shW = r * 0.68;
    return (
        <g clipPath={`url(#${clipPathId})`} opacity={dim ? 0.55 : 0.78}>
            <circle cx={0} cy={headCy} r={headR} fill="hsl(var(--muted-foreground))" />
            <ellipse
                cx={0}
                cy={shBotY}
                rx={shW}
                ry={shBotY - shTopY}
                fill="hsl(var(--muted-foreground))"
            />
        </g>
    );
});

interface CompassMonthItem {
    tick: { iso: string; label_ar: string; isYearStart: boolean; t: number };
    worldX: number;
    midWorldX: number | null;
    showLabel: boolean;
}

interface CompassWaypointItem {
    id: string;
    worldX: number;
    t: number;
}

/** Memoized static world-space vertical month gridlines (translated by ONE outer GPU transform). */
const MonthGridlinesWorld = memo(function MonthGridlinesWorld({
    items,
    pastMonthCount,
    topPad,
    axisY,
}: {
    items: readonly CompassMonthItem[];
    pastMonthCount: number;
    topPad: number;
    axisY: number;
}) {
    return (
        <g aria-hidden="true">
            {items.map(({ tick, worldX }, idx) => (
                <line
                    key={tick.iso}
                    x1={worldX}
                    y1={topPad}
                    x2={worldX}
                    y2={axisY}
                    opacity={idx < pastMonthCount ? 0.92 : 0.38}
                    stroke={
                        tick.isYearStart
                            ? 'hsl(var(--border) / 0.42)'
                            : 'hsl(var(--border) / 0.16)'
                    }
                    strokeWidth={1}
                    strokeDasharray={tick.isYearStart ? undefined : '2 6'}
                />
            ))}
        </g>
    );
});

/** Memoized static world-space bottom game-compass ruler & waypoints (re-renders only on month/event cross). */
const CompassWorldStrip = memo(function CompassWorldStrip({
    items,
    waypoints,
    pastMonthCount,
    reachedEventCount,
}: {
    items: readonly CompassMonthItem[];
    waypoints: readonly CompassWaypointItem[];
    pastMonthCount: number;
    reachedEventCount: number;
}) {
    return (
        <>
            {items.map(({ tick, worldX, midWorldX, showLabel }, idx) => (
                <g key={tick.iso} opacity={idx < pastMonthCount ? 0.92 : 0.38}>
                    <line
                        x1={worldX}
                        y1={0}
                        x2={worldX}
                        y2={tick.isYearStart ? 8 : 5}
                        stroke={
                            tick.isYearStart
                                ? 'hsl(var(--foreground) / 0.55)'
                                : 'hsl(var(--border) / 0.75)'
                        }
                        strokeWidth={1}
                    />
                    {midWorldX !== null && (
                        <line
                            x1={midWorldX}
                            y1={0}
                            x2={midWorldX}
                            y2={3.5}
                            stroke="hsl(var(--border) / 0.5)"
                            strokeWidth={1}
                        />
                    )}
                    {showLabel && (
                        <text
                            x={worldX}
                            y={25}
                            textAnchor="middle"
                            fill={
                                tick.isYearStart
                                    ? 'hsl(var(--foreground) / 0.9)'
                                    : 'hsl(var(--muted-foreground) / 0.9)'
                            }
                            fontSize={tick.isYearStart ? 11 : 10}
                            fontWeight={tick.isYearStart ? 700 : 500}
                        >
                            {tick.label_ar}
                        </text>
                    )}
                </g>
            ))}

            {waypoints.map((wp, idx) => (
                <polygon
                    key={`wp-${wp.id}`}
                    points={`${wp.worldX},2 ${wp.worldX + 3.5},5.5 ${wp.worldX},9 ${wp.worldX - 3.5},5.5`}
                    fill={
                        idx < reachedEventCount
                            ? 'hsl(var(--primary))'
                            : 'hsl(var(--muted-foreground) / 0.5)'
                    }
                />
            ))}
        </>
    );
});

const SpeedSelect = memo(function SpeedSelect({
    speed,
    onChange,
}: {
    speed: number;
    onChange: (next: number) => void;
}) {
    return (
        <Select value={String(speed)} onValueChange={(v) => onChange(Number(v))}>
            <SelectTrigger
                aria-label="سرعة العرض"
                className="h-10 w-auto min-w-14 shrink-0 gap-1 rounded-full border-border bg-background px-2.5 text-xs font-semibold tabular-nums sm:h-11 sm:min-w-16 sm:px-3 sm:text-sm"
            >
                <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
                {SPEEDS.map((s) => (
                    <SelectItem key={s} value={String(s)} className="min-h-10 tabular-nums">
                        <span dir="ltr">{s}×</span>
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
});

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** Mechanical vertical rolling odometer for Western numerals (memoized: zero re-renders while value stays constant). */
const RollingNumber = memo(function RollingNumber({
    value,
    className,
}: {
    value: number;
    className?: string;
}) {
    const chars = String(Math.max(0, Math.round(value))).split('');
    return (
        <span dir="ltr" className={cn('inline-flex items-baseline tabular-nums', className)}>
            {chars.map((ch, idx) => {
                const digit = Number(ch);
                if (Number.isNaN(digit)) return <span key={idx}>{ch}</span>;
                return (
                    <span
                        key={`${chars.length}-${idx}`}
                        className="inline-block h-[1.15em] overflow-hidden align-bottom leading-[1.15em]"
                        aria-hidden="true"
                    >
                        <span
                            className="sz-rolling-digit-track flex flex-col"
                            style={{ transform: `translateY(-${digit * 10}%)` }}
                        >
                            {DIGITS.map((d) => (
                                <span key={d} className="block h-[1.15em] leading-[1.15em]">
                                    {d}
                                </span>
                            ))}
                        </span>
                    </span>
                );
            })}
            <span className="sr-only">{value}</span>
        </span>
    );
});

/**
 * Smoothly expands/contracts its exact measured pixel width whenever the inline text
 * changes length (e.g. "آب" ↔ "تشرين الثاني"), cross-gliding old text out and new text in
 * so adjacent elements glide smoothly instead of snapping.
 */
const SmoothTextSlot = memo(function SmoothTextSlot({
    text,
    className,
}: {
    text: string;
    className?: string;
}) {
    const measureRef = useRef<HTMLSpanElement>(null);
    const [width, setWidth] = useState<number | null>(null);
    const [state, setState] = useState<{ curr: string; prev: string | null; seq: number }>({
        curr: text,
        prev: null,
        seq: 0,
    });

    if (text !== state.curr) {
        setState((s) => ({ curr: text, prev: s.curr, seq: s.seq + 1 }));
    }

    useIsomorphicLayoutEffect(() => {
        if (measureRef.current) {
            const nextW = Math.ceil(measureRef.current.getBoundingClientRect().width) + 4;
            setWidth((prev) => (prev === nextW ? prev : nextW));
        }
    }, [text]);

    useEffect(() => {
        if (state.prev === null) return;
        const timer = window.setTimeout(() => {
            setState((s) => (s.prev !== null ? { ...s, prev: null } : s));
        }, 320);
        return () => window.clearTimeout(timer);
    }, [state.seq, state.prev]);

    return (
        <span
            className={cn(
                'sz-smooth-slot relative inline-grid overflow-hidden align-baseline py-1.5 -my-1.5',
                className,
            )}
            style={width !== null ? { width: `${width}px` } : undefined}
        >
            {/* Invisible intrinsic measurer always matching the incoming text */}
            <span
                ref={measureRef}
                aria-hidden="true"
                className="invisible pointer-events-none col-start-1 row-start-1 w-max whitespace-nowrap pe-0.5 select-none"
            >
                {text}
            </span>
            {state.prev !== null && (
                <span
                    key={`out-${state.seq}`}
                    aria-hidden="true"
                    className="sz-text-roll-out pointer-events-none col-start-1 row-start-1 w-max whitespace-nowrap pe-0.5"
                >
                    {state.prev}
                </span>
            )}
            <span
                key={`in-${state.seq}`}
                className={cn(
                    'col-start-1 row-start-1 w-max whitespace-nowrap pe-0.5',
                    state.seq > 0 && 'sz-text-roll-in',
                )}
            >
                {state.curr}
            </span>
        </span>
    );
});

/**
 * Smoothly expands/collapses an optional inline element (such as an event day number or
 * secondary counter) to its exact measured width + trailing gap so neighbors glide softly.
 * Uses primitive `measureKey` so layout measurement only runs when displayed text actually changes.
 */
function SmoothRevealInline({
    visible,
    measureKey,
    gapPx = 6,
    className,
    children,
}: {
    visible: boolean;
    measureKey: string | number;
    gapPx?: number;
    className?: string;
    children: ReactNode;
}) {
    const innerRef = useRef<HTMLSpanElement>(null);
    const [measuredWidth, setMeasuredWidth] = useState<number>(0);

    useIsomorphicLayoutEffect(() => {
        if (innerRef.current) {
            const nextW = Math.ceil(innerRef.current.getBoundingClientRect().width) + 2;
            setMeasuredWidth((prev) => (prev === nextW ? prev : nextW));
        }
    }, [measureKey, visible]);

    const style: CSSProperties =
        measuredWidth > 0 || !visible
            ? {
                  width: visible ? `${measuredWidth}px` : '0px',
                  marginInlineEnd: visible ? `${gapPx}px` : '0px',
                  opacity: visible ? 1 : 0,
                  transform: visible ? 'translateY(0)' : 'translateY(20%)',
              }
            : {
                  marginInlineEnd: `${gapPx}px`,
                  opacity: 1,
              };

    return (
        <span
            aria-hidden={!visible}
            className={cn(
                'sz-smooth-slot inline-flex overflow-hidden align-baseline py-1 -my-1',
                className,
            )}
            style={style}
        >
            <span ref={innerRef} className="inline-flex shrink-0 whitespace-nowrap">
                {children}
            </span>
        </span>
    );
}

/**
 * Cross-fades headline + summary smoothly while morphing height to match 1-line vs 2-line copy.
 */
const SmoothNarrativeBlock = memo(function SmoothNarrativeBlock({
    headline,
    summary,
}: {
    headline: string;
    summary: string;
}) {
    const currRef = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState<number | null>(null);
    const [state, setState] = useState<{
        curr: { headline: string; summary: string };
        prev: { headline: string; summary: string } | null;
        seq: number;
    }>({
        curr: { headline, summary },
        prev: null,
        seq: 0,
    });

    if (headline !== state.curr.headline || summary !== state.curr.summary) {
        setState((s) => ({
            curr: { headline, summary },
            prev: s.curr,
            seq: s.seq + 1,
        }));
    }

    useIsomorphicLayoutEffect(() => {
        const el = currRef.current;
        if (!el) return;
        const measure = () => {
            const nextH = Math.ceil(el.getBoundingClientRect().height) + 2;
            setHeight((prev) => (prev === nextH ? prev : nextH));
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [headline, summary]);

    useEffect(() => {
        if (state.prev === null) return;
        const timer = window.setTimeout(() => {
            setState((s) => (s.prev !== null ? { ...s, prev: null } : s));
        }, 300);
        return () => window.clearTimeout(timer);
    }, [state.seq, state.prev]);

    return (
        <div
            className="sz-smooth-height relative grid overflow-hidden"
            style={height !== null ? { height: `${height}px` } : undefined}
        >
            {state.prev !== null && (
                <div
                    key={`prev-${state.seq}`}
                    aria-hidden="true"
                    className="sz-caption-cross-out pointer-events-none col-start-1 row-start-1 space-y-0.5 pb-1"
                >
                    <p className="text-xs font-bold leading-snug text-foreground/90 sm:text-sm">
                        {state.prev.headline}
                    </p>
                    <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground sm:text-xs">
                        {state.prev.summary}
                    </p>
                </div>
            )}
            <div
                ref={currRef}
                key={`curr-${state.seq}`}
                className={cn(
                    'col-start-1 row-start-1 space-y-0.5 self-start pb-1',
                    state.seq > 0 && 'sz-caption-cross-in',
                )}
            >
                <p className="text-xs font-bold leading-snug text-foreground/90 sm:text-sm">
                    {state.curr.headline}
                </p>
                <p className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground sm:text-xs">
                    {state.curr.summary}
                </p>
            </div>
        </div>
    );
});

interface AnimatedLaneState {
    y: number;
    opacity: number;
    focus: number;
}

/**
 * Continuous moving-camera Ministries Timeline from Liberation Day (8 Dec 2024) to today.
 *
 * - Time flows smoothly day-by-day underneath, while the header clock shows Month + Year
 *   on quiet days and illuminates the exact Day + Month + Year ONLY on real event beats,
 *   slowing down and briefly holding cinematically around each merger/split/reshuffle.
 * - Dynamic viewport compaction hides unborn future ministries and off-screen ended ones,
 *   smoothly gliding surviving rows up/down so the stage stays balanced with zero blank gaps.
 */
export function MinistriesFlowCanvas({
    eras,
    ministries,
    restructurings,
    filter,
}: MinistriesFlowCanvasProps) {
    const uid = useId().replace(/:/g, '');
    const graph = useMemo(
        () => buildFlowGraph(eras, ministries, restructurings),
        [eras, ministries, restructurings],
    );

    // Deterministic SSR + first client paint; desktop stays 100% unchanged while phones (<640px)
    // switch to a native full-width SVG coordinate system with zero horizontal scrolling or overlap.
    const [isCompact, setIsCompact] = useState<boolean>(false);
    const [progress, setProgress] = useState<number>(0.02);
    const [playing, setPlaying] = useState<boolean>(false);
    const [speed, setSpeed] = useState<number>(1);
    const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
    const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
    const [followPaused, setFollowPaused] = useState<boolean>(false);
    const [activeBadgeTip, setActiveBadgeTip] = useState<BadgeTipPayload | null>(null);

    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
        const mq = window.matchMedia('(max-width: 639px)');
        const apply = () => setIsCompact(mq.matches);
        apply();
        mq.addEventListener('change', apply);
        return () => mq.removeEventListener('change', apply);
    }, []);

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const compassScrollRef = useRef<HTMLDivElement>(null);
    const scrubTrackRef = useRef<HTMLDivElement>(null);
    const scrubDraggingRef = useRef<boolean>(false);
    const pendingSeekRef = useRef<number | null>(null);
    const startRafRef = useRef<(() => void) | null>(null);
    const thumbRef = useRef<HTMLDivElement>(null);
    const thumbTrackRef = useRef<HTMLDivElement>(null);
    const dragScrollRef = useRef<{ startY: number; startTop: number } | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    const userScrollUntilRef = useRef<number>(0);
    const scrollAnchorSlugRef = useRef<string | null>(null);
    const pausedStopsRef = useRef<Set<string>>(new Set());
    const hoverLeaveTimerRef = useRef<number | null>(null);
    const badgeHoverTimerRef = useRef<number | null>(null);
    const badgeCloseTimerRef = useRef<number | null>(null);

    const syncCustomScrollbar = () => {
        const scrollEl = scrollContainerRef.current;
        const thumbEl = thumbRef.current;
        const trackEl = thumbTrackRef.current;
        if (!scrollEl || !thumbEl || !trackEl) return;

        if (compassScrollRef.current) {
            compassScrollRef.current.scrollLeft = scrollEl.scrollLeft;
        }

        const { scrollHeight, clientHeight, scrollTop } = scrollEl;
        const maxScroll = scrollHeight - clientHeight;
        if (maxScroll <= 2) {
            trackEl.style.opacity = '0';
            trackEl.style.pointerEvents = 'none';
            return;
        }
        trackEl.style.opacity = '1';
        trackEl.style.pointerEvents = 'auto';
        const trackH = trackEl.clientHeight;
        const thumbH = Math.max(32, Math.round((clientHeight / scrollHeight) * trackH));
        const maxThumbY = Math.max(0, trackH - thumbH);
        const thumbY = (scrollTop / maxScroll) * maxThumbY;
        thumbEl.style.height = `${thumbH}px`;
        thumbEl.style.transform = `translateY(${thumbY.toFixed(1)}px)`;
    };

    const clearBadgeTimers = () => {
        if (badgeHoverTimerRef.current !== null) {
            window.clearTimeout(badgeHoverTimerRef.current);
            badgeHoverTimerRef.current = null;
        }
        if (badgeCloseTimerRef.current !== null) {
            window.clearTimeout(badgeCloseTimerRef.current);
            badgeCloseTimerRef.current = null;
        }
    };

    const scheduleBadgeHover = (payload: Omit<BadgeTipPayload, 'pinned'>) => {
        clearBadgeTimers();
        badgeHoverTimerRef.current = window.setTimeout(() => {
            badgeHoverTimerRef.current = null;
            setActiveBadgeTip((cur) => (cur?.pinned ? cur : { ...payload, pinned: false }));
        }, 210);
    };

    const scheduleBadgeLeave = (id: string) => {
        if (badgeHoverTimerRef.current !== null) {
            window.clearTimeout(badgeHoverTimerRef.current);
            badgeHoverTimerRef.current = null;
        }
        badgeCloseTimerRef.current = window.setTimeout(() => {
            badgeCloseTimerRef.current = null;
            setActiveBadgeTip((cur) => (cur && cur.id === id && !cur.pinned ? null : cur));
        }, 120);
    };

    const toggleBadgeTap = (payload: Omit<BadgeTipPayload, 'pinned'>) => {
        clearBadgeTimers();
        setActiveBadgeTip((cur) =>
            cur && cur.id === payload.id && cur.pinned ? null : { ...payload, pinned: true },
        );
    };

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setActiveBadgeTip(null);
        };
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('keydown', onKey);
            if (hoverLeaveTimerRef.current !== null) {
                window.clearTimeout(hoverLeaveTimerRef.current);
            }
            clearBadgeTimers();
        };
    }, []);

    const handleTrackMouseEnter = (slug: string) => {
        if (hoverLeaveTimerRef.current !== null) {
            window.clearTimeout(hoverLeaveTimerRef.current);
            hoverLeaveTimerRef.current = null;
        }
        setHoveredSlug((cur) => (cur === slug ? cur : slug));
    };

    const handleTrackMouseLeave = (slug: string) => {
        if (hoverLeaveTimerRef.current !== null) {
            window.clearTimeout(hoverLeaveTimerRef.current);
        }
        hoverLeaveTimerRef.current = window.setTimeout(() => {
            hoverLeaveTimerRef.current = null;
            setHoveredSlug((cur) => (cur === slug ? null : cur));
        }, 70);
    };

    const visibleTracks = useMemo(
        () => filterTracks(graph.tracks, filter),
        [graph.tracks, filter],
    );

    const trackBySlug = useMemo(() => {
        const map = new Map<string, MinistryTrack>();
        for (const t of visibleTracks) map.set(t.ministry.slug, t);
        return map;
    }, [visibleTracks]);

    // Focused filters with <= 14 tracks (structural, individual sectors, etc.) use the spacious
    // layout with larger portraits and inline minister names; dense views stay tight and scannable.
    const isSpacious = visibleTracks.length <= 14;

    useEffect(() => {
        setActiveBadgeTip(null);
        setSelectedSlug((cur) => (cur && !trackBySlug.has(cur) ? null : cur));
    }, [trackBySlug]);

    const visibleConnectors = useMemo(
        () =>
            graph.connectors.filter(
                (c) => trackBySlug.has(c.fromSlug) && trackBySlug.has(c.toSlug),
            ),
        [graph.connectors, trackBySlug],
    );

    // Pre-indexed O(1) connector lookups (avoids repeated linear scans across 31 tracks at 60fps)
    const incomingConnectorBySegId = useMemo(() => {
        const map = new Map<string, FlowConnector>();
        for (const track of visibleTracks) {
            for (const seg of track.segments) {
                const match = visibleConnectors.find(
                    (c) => c.toSlug === track.ministry.slug && Math.abs(c.t - seg.startT) < 0.012,
                );
                if (match) map.set(seg.id, match);
            }
        }
        return map;
    }, [visibleTracks, visibleConnectors]);

    const anchorFromTByConnId = useMemo(() => {
        const map = new Map<string, number>();
        for (const conn of visibleConnectors) {
            const fromTrack = trackBySlug.get(conn.fromSlug);
            let bestEndT: number | null = null;
            if (fromTrack) {
                for (const seg of fromTrack.segments) {
                    if (!seg.isCurrent && seg.endT <= conn.t + 0.008) {
                        if (bestEndT === null || seg.endT > bestEndT) bestEndT = seg.endT;
                    }
                }
            }
            map.set(conn.id, bestEndT ?? conn.t);
        }
        return map;
    }, [visibleConnectors, trackBySlug]);

    // Camera & world dimensions (RTL: past right, present gliding left).
    // Desktop (>=640px) stays 100% identical (980×2160); phones (<640px) use a dedicated native
    // full-width viewport (420×1280) with generous label room on the left and zero sideways squish.
    const viewW = isCompact ? 420 : 980;
    const worldSpan = isCompact ? 1280 : 2160;
    const startPadRight = isCompact ? 140 : 220;
    // Desktop reserves topPad=116 for the floating top-right caption; on mobile the caption sits
    // cleanly docked above the canvas so only a light 22px top margin is needed.
    const topPad = isCompact ? 22 : 116;
    const bottomAxisH = 38;
    const bottomSafePad = isCompact ? 40 : 44;
    const preferredPitch = isCompact
        ? isSpacious
            ? 44
            : 36
        : isSpacious
          ? 38
          : 29;
    const minStageH = isCompact
        ? 360
        : isSpacious
          ? 462
          : 502;

    const worldXForT = (t: number) => startPadRight + worldSpan * (1 - t);
    const headWorldX = worldXForT(progress);
    // Game-compass camera: desktop locks needle dead-center (490); phones place it at 248 (59%)
    // leaving 225+ SVG units on the left for full Arabic ministry names without clipping.
    const centerX = isCompact ? 248 : viewW / 2;
    const cameraX = headWorldX - centerX;
    const screenX = (t: number) => worldXForT(t) - cameraX;
    const playheadScreenX = centerX;

    // Precompute month label visibility ONCE in static world coordinates:
    // year-start labels always win, and other months only show when clear of EVERY kept label
    // so month labels NEVER collide (e.g. كانون الأول + كانون الثاني 2026) and NEVER blink on scroll.
    const compassMonthLayout = useMemo(() => {
        const yearGap = isCompact ? 104 : 92;
        const monthGap = isCompact ? 92 : 86;
        const items = graph.monthTicks.map((tick, idx) => {
            const worldX = startPadRight + worldSpan * (1 - tick.t);
            const nextTick = graph.monthTicks[idx + 1];
            const nextWorldX = nextTick ? startPadRight + worldSpan * (1 - nextTick.t) : null;
            const midWorldX = nextWorldX !== null ? (worldX + nextWorldX) / 2 : null;
            return { tick, worldX, midWorldX, showLabel: false };
        });

        const keptWorldXs: number[] = [];
        // Pass 1: Reserve all year-start anchors (guaranteed priority)
        for (const item of items) {
            if (item.tick.isYearStart && keptWorldXs.every((x) => Math.abs(x - item.worldX) >= yearGap)) {
                item.showLabel = true;
                keptWorldXs.push(item.worldX);
            }
        }
        // Pass 2: Fill remaining months only where there is generous clearance on BOTH sides
        for (const item of items) {
            if (item.showLabel) continue;
            if (keptWorldXs.every((x) => Math.abs(x - item.worldX) >= monthGap)) {
                item.showLabel = true;
                keptWorldXs.push(item.worldX);
            }
        }
        return items;
    }, [graph.monthTicks, startPadRight, worldSpan, isCompact]);

    const compassWaypoints = useMemo<CompassWaypointItem[]>(
        () =>
            graph.events
                .filter((ev) => ev.isMajor)
                .map((ev) => ({
                    id: ev.id,
                    worldX: startPadRight + worldSpan * (1 - ev.t),
                    t: ev.t,
                })),
        [graph.events, startPadRight, worldSpan],
    );

    // Low-frequency integer counters so MonthGridlinesWorld & CompassWorldStrip skip 98% of 60fps frames
    let pastMonthCount = 0;
    for (const item of compassMonthLayout) {
        if (item.tick.t <= progress) pastMonthCount++;
        else break;
    }
    let reachedEventCount = 0;
    for (const wp of compassWaypoints) {
        if (wp.t <= progress + 0.002) reachedEventCount++;
        else break;
    }
    const cameraTransform = `translate(${(-cameraX).toFixed(1)}, 0)`;

    // Target packed vertical positions & opacities for the current frame
    const viewportLayout = useMemo(
        () =>
            computeTrackViewportTargets(
                visibleTracks,
                visibleConnectors,
                progress,
                screenX,
                viewW,
                minStageH,
                topPad,
                bottomSafePad,
                preferredPitch,
                isSpacious,
            ),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [
            visibleTracks,
            visibleConnectors,
            progress,
            cameraX,
            viewW,
            minStageH,
            topPad,
            bottomSafePad,
            preferredPitch,
            isSpacious,
        ],
    );
    const layoutTargets = viewportLayout.targets;
    const targetStageH = viewportLayout.contentHeight;
    const stageHRef = useRef<number>(targetStageH);
    const targetStageHRef = useRef<number>(targetStageH);
    targetStageHRef.current = targetStageH;
    const [animatedStageH, setAnimatedStageH] = useState<number>(targetStageH);
    const stageH = animatedStageH;
    const axisY = stageH;

    // Single persistent ResizeObserver (never torn down/recreated when SVG height changes)
    useEffect(() => {
        const el = scrollContainerRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => syncCustomScrollbar());
        ro.observe(el);
        if (svgRef.current) ro.observe(svgRef.current);
        return () => ro.disconnect();
    }, []);

    useEffect(() => {
        syncCustomScrollbar();
    }, [axisY, filter, isCompact]);

    // Smoothly interpolated Y, Opacity, and Focus emphasis per track kept in a ref so the RAF loop
    // always computes convergence synchronously at 60fps (zero abrupt single-frame dim snaps).
    const initialLanes = () => {
        const init: Record<string, AnimatedLaneState> = {};
        for (const [slug, target] of layoutTargets.entries()) {
            init[slug] = { y: target.targetY, opacity: target.targetOpacity, focus: 1 };
        }
        return init;
    };
    const lanesRef = useRef<Record<string, AnimatedLaneState> | null>(null);
    if (lanesRef.current === null) {
        lanesRef.current = initialLanes();
    }
    const [animatedLanes, setAnimatedLanes] = useState<Record<string, AnimatedLaneState>>(
        () => lanesRef.current ?? initialLanes(),
    );

    const snapshot = useMemo(() => snapshotAtTime(graph, progress), [graph, progress]);

    // Dimming focus ONLY applies to an explicitly locked selection (click) or an active event beat —
    // casual mouse hover elevates the hovered track locally without dimming/strobing the whole canvas.
    const connectedSlugs = useMemo(() => {
        if (selectedSlug) {
            const set = new Set<string>([selectedSlug]);
            for (let pass = 0; pass < 2; pass++) {
                for (const c of graph.connectors) {
                    if (set.has(c.fromSlug) || set.has(c.toSlug)) {
                        set.add(c.fromSlug);
                        set.add(c.toSlug);
                    }
                }
            }
            return set;
        }
        const ev = snapshot.clock.activeEvent;
        if (ev && ev.involvedSlugs.length > 0) {
            const visibleInvolved = ev.involvedSlugs.filter((s) => trackBySlug.has(s));
            if (visibleInvolved.length > 0) {
                return new Set<string>(visibleInvolved);
            }
        }
        return null;
    }, [selectedSlug, graph.connectors, snapshot.clock.activeEvent, trackBySlug]);
    const isManualFocus = selectedSlug !== null;

    const targetsRef = useRef(layoutTargets);
    targetsRef.current = layoutTargets;
    const connectedSlugsRef = useRef(connectedSlugs);
    connectedSlugsRef.current = connectedSlugs;
    const isManualFocusRef = useRef(isManualFocus);
    isManualFocusRef.current = isManualFocus;
    const hoveredSlugRef = useRef(hoveredSlug);
    hoveredSlugRef.current = hoveredSlug;
    const progressRef = useRef(progress);
    progressRef.current = progress;
    const playingRef = useRef(playing);
    playingRef.current = playing;
    const speedRef = useRef(speed);
    speedRef.current = speed;
    const selectedSlugRef = useRef(selectedSlug);
    selectedSlugRef.current = selectedSlug;

    // Stop milestones for the currently followed ministry (merge / split / abolition ends)
    const selectedStopPoints = useMemo(() => {
        if (!selectedSlug) return [];
        const track = trackBySlug.get(selectedSlug);
        if (!track) return [];
        const points: Array<{ id: string; t: number }> = [];
        for (let i = 0; i < track.segments.length; i++) {
            const seg = track.segments[i];
            if (seg.isCurrent) continue;
            const nextSeg = track.segments[i + 1];
            // Only treat as a ministry stop if no successor segment continues immediately on this track
            if (nextSeg && nextSeg.startT - seg.endT <= 0.02) continue;
            const outgoingConn = visibleConnectors.find(
                (c) => c.fromSlug === selectedSlug && Math.abs(c.t - seg.endT) < 0.012,
            );
            const pauseT = outgoingConn
                ? Math.min(1, outgoingConn.t + CONNECTOR_CURVE_SPAN)
                : seg.endT;
            points.push({ id: `${selectedSlug}:${seg.id}`, t: pauseT });
        }
        return points;
    }, [selectedSlug, trackBySlug, visibleConnectors]);

    const stopPointsRef = useRef(selectedStopPoints);
    stopPointsRef.current = selectedStopPoints;

    // Start paused by default so the user initiates the timeline experience on demand;
    // reduced-motion users see the complete present state immediately.
    const kickAnimation = () => {
        startRafRef.current?.();
    };

    useEffect(() => {
        if (prefersReducedMotion()) {
            progressRef.current = 1;
            setProgress(1);
            startRafRef.current?.();
        }
    }, []);

    // Reset pause tracking when switching followed ministry; pre-mark stops already behind the playhead
    useEffect(() => {
        setFollowPaused(false);
        userScrollUntilRef.current = 0;
        pausedStopsRef.current = new Set(
            selectedStopPoints.filter((p) => p.t <= progressRef.current + 0.002).map((p) => p.id),
        );
        if (selectedSlug) {
            startRafRef.current?.();
        }
    }, [selectedSlug, selectedStopPoints]);

    // Single persistent 60fps RAF engine driven via startRafRef (NEVER tears down on scrub/seek/hover!).
    // Coalesces 120Hz mobile touch-scrub moves into 1 clean frame update and sleeps at 0% CPU when idle.
    const viewWRef = useRef(viewW);
    viewWRef.current = viewW;

    useEffect(() => {
        let rafId: number | null = null;
        let lastTs: number | null = null;
        const reduced = prefersReducedMotion();

        const tick = (ts: number) => {
            rafId = null;
            if (lastTs === null) lastTs = ts;
            const dt = Math.min(0.08, (ts - lastTs) / 1000);
            lastTs = ts;

            // 0. Commit any coalesced touch/pointer scrub position (at most once per display frame!)
            if (pendingSeekRef.current !== null) {
                const nextSeek = pendingSeekRef.current;
                pendingSeekRef.current = null;
                if (Math.abs(nextSeek - progressRef.current) > 0.0001) {
                    progressRef.current = nextSeek;
                    setProgress(nextSeek);
                }
            }

            // 1. Advance time smoothly without ever freezing to 0, pausing cleanly if a
            //    user-followed ministry reaches its stop/merge/split end.
            let stillPlaying = playingRef.current;
            if (stillPlaying) {
                const cur = progressRef.current;
                const pace = cinematicPaceMultiplier(cur, graph.events);
                const delta = (dt * speedRef.current * pace) / FILM_DURATION_SECONDS;
                let next = cur + delta;

                for (const stop of stopPointsRef.current) {
                    if (!pausedStopsRef.current.has(stop.id) && cur < stop.t && next >= stop.t) {
                        next = stop.t;
                        pausedStopsRef.current.add(stop.id);
                        stillPlaying = false;
                        playingRef.current = false;
                        setPlaying(false);
                        setFollowPaused(true);
                        break;
                    }
                }

                if (next >= 1) {
                    next = 1;
                    stillPlaying = false;
                    playingRef.current = false;
                    setPlaying(false);
                }
                progressRef.current = next;
                setProgress(next);
            }

            // 2. Smoothly ease every track's Y, visibility opacity, and event/selection focus in JS at 60fps
            const targets = targetsRef.current;
            const currentLanes = lanesRef.current ?? {};
            const focusSet = connectedSlugsRef.current;
            const manualFocus = isManualFocusRef.current;
            const hovered = hoveredSlugRef.current;
            let needsMore = stillPlaying || scrubDraggingRef.current;
            let changed = false;
            const nextMap: Record<string, AnimatedLaneState> = {};
            const yFactor = reduced ? 1 : 1 - Math.exp(-8.5 * dt);
            const opFactor = reduced ? 1 : 1 - Math.exp(-8.5 * dt);
            const focusFactor = reduced ? 1 : 1 - Math.exp(-7.5 * dt);

            for (const [slug, tgt] of targets.entries()) {
                const targetFocus =
                    !focusSet || focusSet.has(slug) || hovered === slug
                        ? 1
                        : manualFocus
                          ? 0.36
                          : 0.54;
                const cur = currentLanes[slug];
                if (!cur) {
                    nextMap[slug] = {
                        y: tgt.targetY,
                        opacity: tgt.targetOpacity,
                        focus: targetFocus,
                    };
                    changed = true;
                    continue;
                }
                const dy = tgt.targetY - cur.y;
                const dop = tgt.targetOpacity - cur.opacity;
                const df = targetFocus - cur.focus;
                if (Math.abs(dy) > 0.25 || Math.abs(dop) > 0.008 || Math.abs(df) > 0.008) {
                    const ny = Math.abs(dy) <= 0.25 ? tgt.targetY : cur.y + dy * yFactor;
                    const nop =
                        Math.abs(dop) <= 0.008 ? tgt.targetOpacity : cur.opacity + dop * opFactor;
                    const nf =
                        Math.abs(df) <= 0.008 ? targetFocus : cur.focus + df * focusFactor;
                    nextMap[slug] = { y: ny, opacity: nop, focus: nf };
                    changed = true;
                    needsMore = true;
                } else {
                    nextMap[slug] = {
                        y: tgt.targetY,
                        opacity: tgt.targetOpacity,
                        focus: targetFocus,
                    };
                }
            }

            if (changed) {
                lanesRef.current = nextMap;
                setAnimatedLanes(nextMap);
            }

            // Smoothly ease stage height in lockstep with lane Y positions so bottom scroll-clamping never twitches
            const dh = targetStageHRef.current - stageHRef.current;
            if (Math.abs(dh) > 0.35) {
                const nextH =
                    Math.abs(dh) <= 0.35
                        ? targetStageHRef.current
                        : stageHRef.current + dh * yFactor;
                stageHRef.current = nextH;
                setAnimatedStageH(nextH);
                needsMore = true;
            } else if (stageHRef.current !== targetStageHRef.current) {
                stageHRef.current = targetStageHRef.current;
                setAnimatedStageH(targetStageHRef.current);
            }

            // 3. Camera vertical follow (when a ministry is locked) OR viewport scroll anchoring
            const followSlug = selectedSlugRef.current;
            const scrollEl = scrollContainerRef.current;
            const svgEl = svgRef.current;
            if (scrollEl && svgEl) {
                const scale = svgEl.clientWidth / viewWRef.current;
                if (followSlug && performance.now() > userScrollUntilRef.current) {
                    scrollAnchorSlugRef.current = null;
                    const lane = nextMap[followSlug] ?? currentLanes[followSlug];
                    const tgt = targets.get(followSlug);
                    const trackY = lane?.y ?? tgt?.targetY;
                    if (
                        trackY !== undefined &&
                        scale > 0 &&
                        (lane?.opacity ?? tgt?.targetOpacity ?? 0) > 0.05
                    ) {
                        const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
                        if (maxScroll > 1) {
                            const trackPxY = trackY * scale;
                            const usableViewportH = Math.max(120, scrollEl.clientHeight);
                            const desired = Math.min(
                                maxScroll,
                                Math.max(0, trackPxY - usableViewportH * 0.52),
                            );
                            const diff = desired - scrollEl.scrollTop;
                            if (Math.abs(diff) > 0.6) {
                                const scrollFactor = reduced ? 1 : 1 - Math.exp(-8.5 * dt);
                                scrollEl.scrollTop += diff * scrollFactor;
                                syncCustomScrollbar();
                                needsMore = true;
                            } else if (Math.abs(diff) > 0.05) {
                                scrollEl.scrollTop = desired;
                                syncCustomScrollbar();
                            }
                        }
                    }
                } else if (!followSlug && scale > 0) {
                    if (scrollEl.scrollTop <= 6) {
                        scrollAnchorSlugRef.current = null;
                    } else {
                        let anchor = scrollAnchorSlugRef.current;
                        const anchorLaneNow = anchor ? nextMap[anchor] : undefined;
                        if (!anchor || !anchorLaneNow || anchorLaneNow.opacity < 0.25) {
                            const midSvgY = (scrollEl.scrollTop + scrollEl.clientHeight * 0.45) / scale;
                            let bestSlug: string | null = null;
                            let bestDist = Infinity;
                            for (const [slug, lane] of Object.entries(nextMap)) {
                                if (lane.opacity < 0.35) continue;
                                const d = Math.abs(lane.y - midSvgY);
                                if (d < bestDist) {
                                    bestDist = d;
                                    bestSlug = slug;
                                }
                            }
                            anchor = bestSlug;
                            scrollAnchorSlugRef.current = anchor;
                        } else if (changed) {
                            const prevY = currentLanes[anchor]?.y;
                            const nextY = anchorLaneNow.y;
                            if (prevY !== undefined && Math.abs(nextY - prevY) > 0.02) {
                                const maxScroll = Math.max(
                                    0,
                                    scrollEl.scrollHeight - scrollEl.clientHeight,
                                );
                                scrollEl.scrollTop = Math.min(
                                    maxScroll,
                                    Math.max(0, scrollEl.scrollTop + (nextY - prevY) * scale),
                                );
                                syncCustomScrollbar();
                            }
                        }
                    }
                }
            }

            if (needsMore) {
                rafId = requestAnimationFrame(tick);
            } else {
                lastTs = null;
            }
        };

        const ensureRunning = () => {
            if (rafId === null) {
                lastTs = null;
                rafId = requestAnimationFrame(tick);
            }
        };

        startRafRef.current = ensureRunning;
        ensureRunning();

        return () => {
            startRafRef.current = null;
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [graph.events]);

    // Wake persistent RAF engine gently whenever play/filter/viewport changes (never tears down loop)
    useEffect(() => {
        startRafRef.current?.();
    }, [playing, filter, viewW]);

    // Kick smooth focus transition ONLY when paused (while playing, the persistent RAF loop already eases focus)
    useEffect(() => {
        if (!playingRef.current) {
            kickAnimation();
        }
    }, [connectedSlugs, hoveredSlug]);

    const laneStateOf = (slug: string): AnimatedLaneState => {
        const anim = animatedLanes[slug];
        if (anim) return anim;
        const tgt = layoutTargets.get(slug);
        return {
            y: tgt?.targetY ?? stageH / 2,
            opacity: tgt?.targetOpacity ?? 0,
            focus: 1,
        };
    };

    const handleTogglePlay = () => {
        setActiveBadgeTip(null);
        if (playing) {
            playingRef.current = false;
            setPlaying(false);
            return;
        }
        setFollowPaused(false);
        if (progressRef.current >= 0.995) {
            pausedStopsRef.current.clear();
            progressRef.current = 0.01;
            setProgress(0.01);
        }
        playingRef.current = true;
        setPlaying(true);
    };

    const handleSeek = (nextT: number, coalesce = false) => {
        if (playingRef.current) {
            playingRef.current = false;
            setPlaying(false);
        }
        setFollowPaused(false);
        setActiveBadgeTip(null);
        const clamped = Math.min(1, Math.max(0, nextT));
        pausedStopsRef.current = new Set(
            stopPointsRef.current.filter((p) => p.t <= clamped + 0.002).map((p) => p.id),
        );
        if (coalesce) {
            pendingSeekRef.current = clamped;
            startRafRef.current?.();
        } else {
            pendingSeekRef.current = null;
            progressRef.current = clamped;
            setProgress(clamped);
            startRafRef.current?.();
        }
    };

    const scrubFractionFromClientX = (clientX: number): number => {
        const el = scrubTrackRef.current;
        if (!el) return progressRef.current;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0) return progressRef.current;
        // RTL scrubber: right edge = Liberation Day (0), left edge = Present (1)
        return Math.min(1, Math.max(0, (rect.right - clientX) / rect.width));
    };

    const selectedTrack = selectedSlug
        ? (graph.tracks.find((t) => t.ministry.slug === selectedSlug) ?? null)
        : null;
    const selectedHolder = selectedTrack
        ? (snapshot.activeTracksBySlug.get(selectedTrack.ministry.slug)?.holder ??
            selectedTrack.ministry.current_holder ??
            selectedTrack.ministry.holders[0] ??
            null)
        : null;

    const chapterLengths = useMemo(() => {
        const starts = graph.chapters.map((c) => c.t);
        return starts.map((s, i) => Math.max(0.11, (starts[i + 1] ?? 1) - s));
    }, [graph.chapters]);
    const activeChapterIndex = Math.max(
        0,
        graph.chapters.findIndex((c) => c.id === snapshot.chapter.id),
    );

    const isAtPresent = progress >= 0.992;
    const isAtEnd = !playing && progress >= 0.995;
    const PlayIcon = playing ? Pause : isAtEnd ? RotateCcw : Play;
    const playLabel = playing ? 'إيقاف' : isAtEnd ? 'إعادة من التحرير' : 'تشغيل';

    const activeHeadline = isAtPresent
        ? snapshot.chapter.headline_ar
        : (snapshot.clock.activeEvent?.headline_ar ?? snapshot.chapter.headline_ar);
    const activeSummary = isAtPresent
        ? snapshot.chapter.summary_ar
        : (snapshot.clock.activeEvent?.summary_ar ?? snapshot.chapter.summary_ar);

    const isEventHighlight = snapshot.clock.isEventDay;
    const [clockYear, clockMonth, clockDay] = snapshot.clock.dateIso.slice(0, 10).split('-').map(Number);
    const clockMonthName = SYRIAN_MONTHS_AR[(clockMonth || 1) - 1] ?? '';

    return (
        <div
            className="space-y-4"
            style={{ '--flow-progress': String(progress) } as CSSProperties}
        >
            {/* Moving Camera Pathways Canvas: docked header on phones (<640px), floating feathered veil on desktop (sm+) */}
            <div className="overflow-hidden rounded-2xl border border-border/70 bg-background/75">
                <div className="relative">
                    {/* Mobile (<640px): clean docked narrative header above the canvas (zero track overlap).
                        Desktop (sm+): floating top-right feathered veil (100% unchanged). */}
                    <div
                        aria-live="polite"
                        className="sz-flow-caption-veil pointer-events-none border-b border-border/50 bg-background/95 px-3.5 py-2.5 sm:absolute sm:start-0 sm:top-0 sm:z-10 sm:max-w-[32rem] sm:border-0 sm:bg-transparent sm:pb-8 sm:pe-20 sm:ps-5 sm:pt-4"
                    >
                        <div
                            className={cn(
                                'space-y-1 transition-opacity duration-500',
                                isEventHighlight ? 'opacity-100' : 'opacity-90',
                            )}
                        >
                            {/* Steady single-size date row: event day expands/collapses to exact width,
                                month morphs width smoothly so year & counts glide without jumping */}
                            <div className="flex flex-wrap items-baseline gap-y-0.5">
                                <time
                                    dateTime={snapshot.clock.dateIso}
                                    className="me-2.5 inline-flex items-baseline font-display text-xl font-extrabold leading-[1.3] text-foreground sm:text-[1.65rem]"
                                >
                                    <SmoothRevealInline
                                        visible={isEventHighlight}
                                        measureKey={clockDay || 1}
                                        gapPx={6}
                                        className="text-primary"
                                    >
                                        <RollingNumber value={clockDay || 1} />
                                    </SmoothRevealInline>
                                    <SmoothTextSlot text={clockMonthName} className="me-1.5" />
                                    <RollingNumber
                                        value={clockYear || 2025}
                                        className="text-foreground/90"
                                    />
                                </time>

                                <SmoothRevealInline
                                    visible={isAtPresent}
                                    measureKey="present"
                                    gapPx={8}
                                    className="self-center"
                                >
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-[11px] font-bold leading-tight text-primary">
                                        <span
                                            aria-hidden="true"
                                            className="h-1.5 w-1.5 rounded-full bg-primary"
                                        />
                                        <span>حتى هذا اليوم</span>
                                    </span>
                                </SmoothRevealInline>

                                <span className="inline-flex items-baseline text-[11px] text-muted-foreground sm:text-xs">
                                    <span className="inline-flex items-baseline gap-1">
                                        <RollingNumber
                                            value={snapshot.activeMinistriesCount}
                                            className="font-semibold text-foreground"
                                        />
                                        <span>وزارة</span>
                                    </span>
                                    <SmoothRevealInline
                                        visible={snapshot.activeSovereignCount > 0}
                                        measureKey={snapshot.activeSovereignCount}
                                        gapPx={0}
                                        className="ms-1.5"
                                    >
                                        <span className="inline-flex items-baseline gap-1">
                                            <span className="opacity-60">·</span>
                                            <RollingNumber
                                                value={snapshot.activeSovereignCount}
                                                className="font-semibold text-foreground"
                                            />
                                            <span>سيادية</span>
                                        </span>
                                    </SmoothRevealInline>
                                </span>
                            </div>

                            {/* Smooth cross-fade & height-morphing narrative block */}
                            <SmoothNarrativeBlock headline={activeHeadline} summary={activeSummary} />

                            {/* Intentional hairline progress bar showing active event beat progress */}
                            <div
                                aria-hidden="true"
                                className={cn(
                                    'h-[2px] w-28 overflow-hidden rounded-full bg-border/60 transition-opacity duration-300 sm:w-36',
                                    isEventHighlight ? 'opacity-100' : 'opacity-0',
                                )}
                            >
                                <div
                                    className="h-full origin-right bg-primary"
                                    style={{
                                        transform: `scaleX(${snapshot.clock.eventProgress.toFixed(3)})`,
                                    }}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Pathways scroll viewport + overlays */}
                    <div className="relative">
                        {/* GPU-friendly side edge fade overlays */}
                        <div
                            aria-hidden="true"
                            className="sz-flow-edge-start pointer-events-none absolute inset-y-0 start-0 z-20 w-5 sm:w-8"
                        />
                        <div
                            aria-hidden="true"
                            className="sz-flow-edge-end pointer-events-none absolute inset-y-0 end-0 z-20 w-5 sm:w-8"
                        />

                        <div
                            ref={scrollContainerRef}
                            onScroll={syncCustomScrollbar}
                            onWheel={() => {
                                userScrollUntilRef.current = performance.now() + 1800;
                                scrollAnchorSlugRef.current = null;
                            }}
                            onTouchMove={() => {
                                userScrollUntilRef.current = performance.now() + 1800;
                                scrollAnchorSlugRef.current = null;
                            }}
                            className="sz-scrollbar-hidden max-h-[390px] overflow-x-auto overflow-y-auto overscroll-contain sm:max-h-[502px]"
                        >
                            <div className="relative w-full sm:min-w-[680px]">
                        <svg
                            ref={svgRef}
                            viewBox={`0 0 ${viewW} ${axisY}`}
                            role="group"
                            aria-label="مسارات الوزارات السورية عبر الزمن منذ يوم التحرير"
                            onClick={() => setActiveBadgeTip(null)}
                            className="block h-auto w-full select-none"
                        >
                            {/* Static immutable clipPaths (zero per-frame <defs> mutations, zero expensive SVG filters) */}
                            <defs>
                                <clipPath id={`${uid}-clip-lead-s`}>
                                    <circle cx={0} cy={0} r={12} />
                                </clipPath>
                                <clipPath id={`${uid}-clip-past-s`}>
                                    <circle cx={0} cy={0} r={10.1} />
                                </clipPath>
                                <clipPath id={`${uid}-clip-lead-a`}>
                                    <circle cx={0} cy={0} r={9.5} />
                                </clipPath>
                                <clipPath id={`${uid}-clip-past-a`}>
                                    <circle cx={0} cy={0} r={8} />
                                </clipPath>
                            </defs>

                            {/* Unified world-space camera group: GPU-translates all static trails, ticks,
                                pinned portraits, and completed cables via ONE single transform per frame */}
                            <g transform={cameraTransform}>
                                {/* 1. Memoized static vertical month gridlines */}
                                <MonthGridlinesWorld
                                    items={compassMonthLayout}
                                    pastMonthCount={pastMonthCount}
                                    topPad={topPad}
                                    axisY={axisY}
                                />

                                {/* 2. Organic Cubic Bézier Merge / Split / Transition Ribbons anchored flush to the left rim of stopped portraits */}
                                <g aria-hidden="true">
                                    {visibleConnectors.map((conn) => {
                                        const rawProgress = (progress - conn.t) / CONNECTOR_CURVE_SPAN;
                                        if (rawProgress <= 0) return null;
                                        const drawFraction = Math.min(1, rawProgress);

                                        const fromLane = laneStateOf(conn.fromSlug);
                                        const toLane = laneStateOf(conn.toSlug);
                                        const pairOpacity = Math.min(
                                            fromLane.opacity,
                                            toLane.opacity,
                                        );
                                        if (pairOpacity <= 0.02) return null;

                                        const connNodeR = isSpacious ? 12 : 9.5;
                                        const fromT = anchorFromTByConnId.get(conn.id) ?? conn.t;
                                        const toT = Math.min(1, conn.t + CONNECTOR_CURVE_SPAN);
                                        // Start flush at the left outer ring edge of the stopped portrait so the cable never enters the face
                                        const wx1 = worldXForT(fromT) - connNodeR - 2;
                                        const wx2 = worldXForT(toT);
                                        const sx1 = wx1 - cameraX;
                                        const sx2 = wx2 - cameraX;
                                        if (
                                            Math.max(sx1, sx2) < -120 ||
                                            Math.min(sx1, sx2) > viewW + 120
                                        ) {
                                            return null;
                                        }

                                        const d = smoothConnectorPath(
                                            wx1,
                                            fromLane.y,
                                            wx2,
                                            toLane.y,
                                        );

                                        const strokeVar =
                                            conn.kind === 'merge'
                                                ? 'var(--min-track-merge)'
                                                : conn.kind === 'split'
                                                  ? 'var(--min-track-split)'
                                                  : 'var(--min-track-abolished)';

                                        const pairFocus = Math.min(fromLane.focus, toLane.focus);
                                        return (
                                            <g
                                                key={conn.id}
                                                opacity={pairOpacity * pairFocus * 0.96}
                                            >
                                                <path
                                                    d={d}
                                                    pathLength={1}
                                                    strokeDasharray={1}
                                                    strokeDashoffset={1 - drawFraction}
                                                    fill="none"
                                                    stroke={`hsl(${strokeVar})`}
                                                    strokeWidth={9}
                                                    strokeOpacity={0.16}
                                                    strokeLinecap="round"
                                                />
                                                <path
                                                    d={d}
                                                    pathLength={1}
                                                    strokeDasharray={1}
                                                    strokeDashoffset={1 - drawFraction}
                                                    fill="none"
                                                    stroke={`hsl(${strokeVar})`}
                                                    strokeWidth={2.5}
                                                    strokeLinecap="round"
                                                />
                                            </g>
                                        );
                                    })}
                                </g>

                                {/* 3. Dynamically Compacted Ministry Pathways, Pinned Past Ministers & Gliding Portraits */}
                                {visibleTracks.map((track) => {
                                    const lane = laneStateOf(track.ministry.slug);
                                    if (lane.opacity <= 0.015) return null;

                                    const visibleSegments = track.segments.filter(
                                        (seg) => progress >= seg.startT - 0.004,
                                    );
                                    if (visibleSegments.length === 0) return null;

                                    const y = lane.y;
                                    const toneVar = TONE_VAR[track.tone];
                                    const isSelected = selectedSlug === track.ministry.slug;
                                    const isHovered = hoveredSlug === track.ministry.slug;
                                    const isElevated = isSelected || isHovered;
                                    const isInFocus =
                                        !connectedSlugs || connectedSlugs.has(track.ministry.slug);
                                    const nodeR = isSpacious ? 12 : 9.5;
                                    const pastR = isSpacious ? 10.1 : 8;
                                    const leadClipId = `${uid}-clip-lead-${isSpacious ? 's' : 'a'}`;
                                    const pastClipId = `${uid}-clip-past-${isSpacious ? 's' : 'a'}`;

                                    const leadSeg = visibleSegments[visibleSegments.length - 1];
                                    const leadBornConn = incomingConnectorBySegId.get(leadSeg.id);
                                    const leadEffectiveStartT = leadBornConn
                                        ? Math.min(1, leadBornConn.t + CONNECTOR_CURVE_SPAN)
                                        : leadSeg.startT;
                                    const isAliveAtPlayhead =
                                        leadSeg.isCurrent || progress < leadSeg.endT;
                                    const rawLeadEndT = leadSeg.isCurrent
                                        ? progress
                                        : Math.min(progress, leadSeg.endT);
                                    const leadEndT = leadBornConn
                                        ? Math.min(
                                              leadSeg.endT,
                                              Math.max(rawLeadEndT, leadEffectiveStartT),
                                          )
                                        : rawLeadEndT;
                                    const leadWorldX = worldXForT(leadEndT);
                                    const leadScreenX = leadWorldX - cameraX;

                                    // Smooth continuous stop transition [0 = active .. 1 = archived/stopped] over CONNECTOR_CURVE_SPAN
                                    const stopMix = leadSeg.isCurrent
                                        ? 0
                                        : Math.min(
                                              1,
                                              Math.max(
                                                  0,
                                                  (progress - leadSeg.endT) /
                                                      (CONNECTOR_CURVE_SPAN * 0.75),
                                              ),
                                          );

                                    const rawBornFrac = leadBornConn
                                        ? Math.min(
                                              1,
                                              Math.max(
                                                  0,
                                                  ((progress - leadBornConn.t) /
                                                      CONNECTOR_CURVE_SPAN -
                                                      0.42) /
                                                      0.58,
                                              ),
                                          )
                                        : 1;
                                    const leadBornOpacity = 1 - Math.pow(1 - rawBornFrac, 3);

                                    const finalOpacity = lane.opacity * lane.focus;

                                    return (
                                        <g
                                            key={track.ministry.slug}
                                            className="sz-flow-track cursor-pointer focus:outline-none"
                                            opacity={finalOpacity}
                                            onMouseEnter={() =>
                                                handleTrackMouseEnter(track.ministry.slug)
                                            }
                                            onMouseLeave={() =>
                                                handleTrackMouseLeave(track.ministry.slug)
                                            }
                                            onClick={() =>
                                                setSelectedSlug((cur) =>
                                                    cur === track.ministry.slug
                                                        ? null
                                                        : track.ministry.slug,
                                                )
                                            }
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`${track.ministry.name_ar} — ${leadSeg.holder.name}`}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    setSelectedSlug((cur) =>
                                                        cur === track.ministry.slug
                                                            ? null
                                                            : track.ministry.slug,
                                                    );
                                                }
                                            }}
                                        >
                                            {/* Full-row transparent hit strip prevents hover drop-outs between thin lines */}
                                            <rect
                                                x={cameraX}
                                                y={y - preferredPitch / 2}
                                                width={viewW}
                                                height={preferredPitch}
                                                fill="transparent"
                                            />

                                            {/* Pass 1: Horizontal segment lines trimmed flush to portrait outer rims (zero bleed inside translucent avatars) */}
                                            {visibleSegments.map((seg, sIdx) => {
                                                const isLead = sIdx === visibleSegments.length - 1;
                                                const segBornConn = incomingConnectorBySegId.get(
                                                    seg.id,
                                                );
                                                const lineStartT = segBornConn
                                                    ? Math.min(
                                                          1,
                                                          segBornConn.t + CONNECTOR_CURVE_SPAN,
                                                      )
                                                    : seg.startT;
                                                const segEndT = seg.isCurrent
                                                    ? progress
                                                    : Math.min(progress, seg.endT);
                                                if (segEndT <= lineStartT + 0.0005) return null;

                                                // Trim start flush to previous pinned portrait's left rim (if handing over on same track)
                                                const prevSeg = sIdx > 0 ? visibleSegments[sIdx - 1] : null;
                                                const startsAtPastPortrait =
                                                    prevSeg !== null &&
                                                    !segBornConn &&
                                                    Math.abs(prevSeg.endT - seg.startT) < 0.015;
                                                const rawXStart = worldXForT(lineStartT);
                                                const rawXEnd = worldXForT(segEndT);
                                                const xStart = startsAtPastPortrait
                                                    ? rawXStart - pastR - 1.8
                                                    : rawXStart;
                                                // Trim end flush to this segment's portrait right rim
                                                const endRim = isLead ? nodeR + 1.8 : pastR + 1.8;
                                                const xEnd = rawXEnd + endRim;
                                                if (xStart <= xEnd + 0.5) return null;

                                                return (
                                                    <g key={`line-${seg.id}`}>
                                                        <line
                                                            x1={xStart}
                                                            y1={y}
                                                            x2={xEnd}
                                                            y2={y}
                                                            stroke={`hsl(${toneVar})`}
                                                            strokeWidth={isElevated ? 10 : 7.5}
                                                            strokeOpacity={
                                                                isElevated
                                                                    ? 0.28
                                                                    : isAliveAtPlayhead
                                                                      ? 0.2
                                                                      : 0.11
                                                            }
                                                            strokeLinecap="round"
                                                        />
                                                        <line
                                                            x1={xStart}
                                                            y1={y}
                                                            x2={xEnd}
                                                            y2={y}
                                                            stroke={`hsl(${toneVar})`}
                                                            strokeWidth={isElevated ? 3.4 : 2.5}
                                                            strokeLinecap="round"
                                                        />
                                                    </g>
                                                );
                                            })}

                                            {/* Pass 2: Static world-space lifecycle circles & pinned past-minister portraits */}
                                            {visibleSegments.map((seg, sIdx) => {
                                                const isLead = sIdx === visibleSegments.length - 1;
                                                const segBornConn = incomingConnectorBySegId.get(
                                                    seg.id,
                                                );
                                                const originT = segBornConn
                                                    ? Math.min(
                                                          1,
                                                          segBornConn.t + CONNECTOR_CURVE_SPAN,
                                                      )
                                                    : seg.startT;
                                                const originWorldX = worldXForT(originT);
                                                const originScreenX = originWorldX - cameraX;
                                                const isPostLiberationBirth =
                                                    (sIdx === 0 && seg.startT > 0.015) ||
                                                    Boolean(segBornConn);
                                                const badgeR = isSpacious ? 8 : 7;
                                                const originDist = Math.abs(
                                                    originWorldX - leadWorldX,
                                                );
                                                const clearDist = nodeR + badgeR + 6;
                                                const originReveal = Math.min(
                                                    1,
                                                    Math.max(0, (originDist - clearDist) / 18),
                                                );
                                                const showOriginBadge =
                                                    isPostLiberationBirth &&
                                                    progress >= originT &&
                                                    originReveal > 0.04 &&
                                                    originScreenX >= -40 &&
                                                    originScreenX <= viewW + 40;
                                                const originKind: LifecycleGlyph = segBornConn
                                                    ? segBornConn.kind === 'split'
                                                        ? 'split'
                                                        : 'merge'
                                                    : 'create';
                                                const originBadgeLabel =
                                                    originKind === 'merge'
                                                        ? 'دمج وزاري'
                                                        : originKind === 'split'
                                                          ? 'فصل وزارة'
                                                          : 'استحداث وتأسيس';
                                                const originDateIso =
                                                    segBornConn?.date ?? seg.startDate;
                                                const originDetail =
                                                    track.ministry.lineage_summary_ar ??
                                                    segBornConn?.title_ar ??
                                                    (seg.holder.name
                                                        ? `تولى قيادتها ${seg.holder.name}.`
                                                        : null);
                                                const originTipPayload: Omit<
                                                    BadgeTipPayload,
                                                    'pinned'
                                                > = {
                                                    id: `origin-${seg.id}`,
                                                    badgeLabel: originBadgeLabel,
                                                    dateLabel: originDateIso
                                                        ? formatGovtDate(originDateIso)
                                                        : null,
                                                    title: track.ministry.name_ar,
                                                    detail: originDetail,
                                                    toneVar,
                                                    svgX: originScreenX,
                                                    svgY: y,
                                                };

                                                const handoffWorldX = worldXForT(seg.endT);
                                                const handoffScreenX = handoffWorldX - cameraX;
                                                const handoffDist = Math.abs(
                                                    handoffWorldX - leadWorldX,
                                                );
                                                const pastReveal = Math.min(
                                                    1,
                                                    Math.max(
                                                        0,
                                                        (handoffDist - nodeR * 1.05) /
                                                            (nodeR * 1.3),
                                                    ),
                                                );
                                                const showPastPortrait =
                                                    !isLead &&
                                                    pastReveal > 0.04 &&
                                                    handoffScreenX >= -60 &&
                                                    handoffScreenX <= viewW + 60;
                                                const pastTipPayload: Omit<
                                                    BadgeTipPayload,
                                                    'pinned'
                                                > = {
                                                    id: `past-${seg.id}`,
                                                    badgeLabel: 'تبدّل وزاري',
                                                    dateLabel: seg.endDate
                                                        ? formatGovtDate(seg.endDate)
                                                        : null,
                                                    title: seg.holder.name,
                                                    detail: `${track.ministry.name_ar} (${formatGovtDate(seg.startDate)} – ${formatGovtDate(seg.endDate)})`,
                                                    toneVar,
                                                    svgX: handoffScreenX,
                                                    svgY: y,
                                                };

                                                return (
                                                    <g key={`nodes-${seg.id}`}>
                                                        {showOriginBadge && (
                                                            <LifecycleNodeBadge
                                                                cx={originWorldX}
                                                                cy={y}
                                                                r={badgeR}
                                                                kind={originKind}
                                                                toneVar={toneVar}
                                                                opacity={originReveal}
                                                                ariaLabel={`${originBadgeLabel}: ${track.ministry.name_ar}`}
                                                                onHoverStart={() =>
                                                                    scheduleBadgeHover(
                                                                        originTipPayload,
                                                                    )
                                                                }
                                                                onHoverEnd={() =>
                                                                    scheduleBadgeLeave(
                                                                        originTipPayload.id,
                                                                    )
                                                                }
                                                                onActivate={() =>
                                                                    toggleBadgeTap(originTipPayload)
                                                                }
                                                            />
                                                        )}

                                                        {showPastPortrait && (
                                                            <g
                                                                transform={`translate(${handoffWorldX.toFixed(1)}, ${y.toFixed(1)})`}
                                                                opacity={pastReveal}
                                                                className="cursor-pointer"
                                                                onMouseEnter={(e) => {
                                                                    e.stopPropagation();
                                                                    scheduleBadgeHover(
                                                                        pastTipPayload,
                                                                    );
                                                                }}
                                                                onMouseLeave={(e) => {
                                                                    e.stopPropagation();
                                                                    scheduleBadgeLeave(
                                                                        pastTipPayload.id,
                                                                    );
                                                                }}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    toggleBadgeTap(pastTipPayload);
                                                                }}
                                                            >
                                                                <circle
                                                                    cx={0}
                                                                    cy={0}
                                                                    r={Math.max(13, pastR + 4)}
                                                                    fill="transparent"
                                                                />
                                                                <circle
                                                                    cx={0}
                                                                    cy={0}
                                                                    r={pastR + 1.8}
                                                                    fill="hsl(var(--background))"
                                                                />
                                                                <circle
                                                                    cx={0}
                                                                    cy={0}
                                                                    r={pastR}
                                                                    fill="hsl(var(--card))"
                                                                />
                                                                {(() => {
                                                                    const pastPortrait =
                                                                        resolveOfficialPortrait(
                                                                            seg.holder.portrait_url,
                                                                        );
                                                                    return pastPortrait ? (
                                                                        <image
                                                                            href={pastPortrait}
                                                                            x={-pastR}
                                                                            y={-pastR}
                                                                            width={pastR * 2}
                                                                            height={pastR * 2}
                                                                            preserveAspectRatio="xMidYMid slice"
                                                                            clipPath={`url(#${pastClipId})`}
                                                                            opacity={0.58}
                                                                        />
                                                                    ) : (
                                                                        <PortraitSilhouette
                                                                            r={pastR}
                                                                            clipPathId={pastClipId}
                                                                            dim
                                                                        />
                                                                    );
                                                                })()}
                                                                <circle
                                                                    cx={0}
                                                                    cy={0}
                                                                    r={pastR + 1.2}
                                                                    fill="none"
                                                                    stroke={`hsl(${toneVar})`}
                                                                    strokeOpacity={0.52}
                                                                    strokeWidth={1.5}
                                                                />
                                                            </g>
                                                        )}
                                                    </g>
                                                );
                                            })}

                                            {/* Pass 3: Active (or stopped-ministry) lead portrait in world coordinates */}
                                            {leadBornOpacity > 0.02 &&
                                                leadScreenX >= -180 &&
                                                leadScreenX <= viewW + 180 && (
                                                    <g opacity={leadBornOpacity}>
                                                        <g
                                                            transform={`translate(${leadWorldX.toFixed(1)}, ${y.toFixed(1)})`}
                                                        >
                                                            {((isAliveAtPlayhead && isInFocus) ||
                                                                isElevated) && (
                                                                <circle
                                                                    cx={0}
                                                                    cy={0}
                                                                    r={nodeR + 4}
                                                                    fill="none"
                                                                    stroke={`hsl(${toneVar})`}
                                                                    strokeOpacity={
                                                                        isElevated ? 0.34 : 0.22
                                                                    }
                                                                    strokeWidth={3.5}
                                                                />
                                                            )}
                                                            <circle
                                                                cx={0}
                                                                cy={0}
                                                                r={nodeR + 2.2}
                                                                fill="hsl(var(--background))"
                                                            />
                                                            <circle
                                                                cx={0}
                                                                cy={0}
                                                                r={nodeR}
                                                                fill="hsl(var(--card))"
                                                            />
                                                            {(() => {
                                                                const leadPortrait =
                                                                    resolveOfficialPortrait(
                                                                        leadSeg.holder.portrait_url,
                                                                    );
                                                                return leadPortrait ? (
                                                                    <image
                                                                        href={leadPortrait}
                                                                        x={-nodeR}
                                                                        y={-nodeR}
                                                                        width={nodeR * 2}
                                                                        height={nodeR * 2}
                                                                        preserveAspectRatio="xMidYMid slice"
                                                                        clipPath={`url(#${leadClipId})`}
                                                                        opacity={1 - stopMix * 0.44}
                                                                    />
                                                                ) : (
                                                                    <PortraitSilhouette
                                                                        r={nodeR}
                                                                        clipPathId={leadClipId}
                                                                        dim={stopMix > 0.5}
                                                                    />
                                                                );
                                                            })()}
                                                            <circle
                                                                cx={0}
                                                                cy={0}
                                                                r={nodeR + 1.4}
                                                                fill="none"
                                                                stroke={`hsl(${toneVar})`}
                                                                strokeOpacity={
                                                                    isElevated
                                                                        ? 1
                                                                        : 1 - stopMix * 0.38
                                                                }
                                                                strokeWidth={isElevated ? 2.6 : 2}
                                                            />
                                                            <circle
                                                                className="sz-flow-focus-ring"
                                                                cx={0}
                                                                cy={0}
                                                                r={nodeR + 5}
                                                                fill="none"
                                                                stroke="hsl(var(--ring))"
                                                                strokeWidth={2}
                                                            />
                                                        </g>

                                                        {1 - stopMix > 0.04 && (
                                                            <g opacity={1 - stopMix}>
                                                                <text
                                                                    x={
                                                                        leadWorldX -
                                                                        nodeR -
                                                                        (isCompact ? 8 : 10)
                                                                    }
                                                                    y={
                                                                        isSpacious
                                                                            ? y - 2
                                                                            : y + 4
                                                                    }
                                                                    textAnchor="start"
                                                                    direction="rtl"
                                                                    fill="hsl(var(--foreground))"
                                                                    fontSize={
                                                                        isCompact
                                                                            ? isSpacious
                                                                                ? 12
                                                                                : 11.5
                                                                            : isSpacious
                                                                              ? 12.5
                                                                              : 11
                                                                    }
                                                                    fontWeight={
                                                                        isSelected ? 800 : 700
                                                                    }
                                                                >
                                                                    {shortMinistryLabel(
                                                                        track.ministry.name_ar,
                                                                        track.ministry.slug,
                                                                        isCompact,
                                                                    )}
                                                                </text>
                                                                {isSpacious && (
                                                                    <text
                                                                        x={
                                                                            leadWorldX -
                                                                            nodeR -
                                                                            (isCompact ? 8 : 10)
                                                                        }
                                                                        y={y + 13}
                                                                        textAnchor="start"
                                                                        direction="rtl"
                                                                        fill="hsl(var(--muted-foreground))"
                                                                        fontSize={10}
                                                                        fontWeight={500}
                                                                    >
                                                                        {shortMinisterName(
                                                                            leadSeg.holder.name,
                                                                        )}
                                                                    </text>
                                                                )}
                                                            </g>
                                                        )}

                                                        {stopMix > 0.04 && (
                                                            <g opacity={stopMix}>
                                                                {track.ministry.status ===
                                                                    'abolished' &&
                                                                    (() => {
                                                                        const abWorldX =
                                                                            leadWorldX -
                                                                            nodeR * 0.78;
                                                                        const abY =
                                                                            y + nodeR * 0.72;
                                                                        const abPayload: Omit<
                                                                            BadgeTipPayload,
                                                                            'pinned'
                                                                        > = {
                                                                            id: `abolish-${track.ministry.slug}`,
                                                                            badgeLabel:
                                                                                'إلغاء المنصب',
                                                                            dateLabel:
                                                                                leadSeg.endDate
                                                                                    ? formatGovtDate(
                                                                                          leadSeg.endDate,
                                                                                      )
                                                                                    : null,
                                                                            title: track.ministry
                                                                                .name_ar,
                                                                            detail:
                                                                                track.ministry
                                                                                    .lineage_summary_ar ??
                                                                                MINISTRY_STATUS_LABELS[
                                                                                    track.ministry
                                                                                        .status
                                                                                ],
                                                                            toneVar,
                                                                            svgX:
                                                                                abWorldX - cameraX,
                                                                            svgY: abY,
                                                                        };
                                                                        return (
                                                                            <LifecycleNodeBadge
                                                                                cx={abWorldX}
                                                                                cy={abY}
                                                                                r={
                                                                                    isSpacious
                                                                                        ? 6.2
                                                                                        : 5.5
                                                                                }
                                                                                kind="abolish"
                                                                                toneVar={toneVar}
                                                                                ariaLabel={`إلغاء: ${track.ministry.name_ar}`}
                                                                                onHoverStart={() =>
                                                                                    scheduleBadgeHover(
                                                                                        abPayload,
                                                                                    )
                                                                                }
                                                                                onHoverEnd={() =>
                                                                                    scheduleBadgeLeave(
                                                                                        abPayload.id,
                                                                                    )
                                                                                }
                                                                                onActivate={() =>
                                                                                    toggleBadgeTap(
                                                                                        abPayload,
                                                                                    )
                                                                                }
                                                                            />
                                                                        );
                                                                    })()}
                                                                <text
                                                                    x={leadWorldX + nodeR + 8}
                                                                    y={y - 6}
                                                                    textAnchor="end"
                                                                    direction="rtl"
                                                                    fill="hsl(var(--muted-foreground))"
                                                                    fontSize={
                                                                        isSpacious
                                                                            ? 10.5
                                                                            : 9.5
                                                                    }
                                                                    fontWeight={600}
                                                                >
                                                                    {shortMinistryLabel(
                                                                        track.ministry.name_ar,
                                                                        track.ministry.slug,
                                                                        isCompact,
                                                                    )}
                                                                </text>
                                                            </g>
                                                        )}
                                                    </g>
                                                )}
                                        </g>
                                    );
                                })}
                            </g>

                            {/* 4. Faint Center Guide Line descending into the sticky bottom compass needle */}
                            <line
                                aria-hidden="true"
                                x1={playheadScreenX}
                                y1={topPad}
                                x2={playheadScreenX}
                                y2={axisY}
                                stroke="hsl(var(--foreground) / 0.14)"
                                strokeWidth={1}
                            />
                        </svg>

                        {/* Custom designed floating popover for lifecycle icon nodes (+ / × / merge / split / handover) */}
                        {activeBadgeTip && (
                            <div
                                dir="ltr"
                                className="pointer-events-none absolute inset-0 z-30"
                            >
                                <div
                                    className="pointer-events-auto absolute"
                                    style={{
                                        insetInlineStart: `${Math.min(82, Math.max(18, (activeBadgeTip.svgX / viewW) * 100)).toFixed(2)}%`,
                                        top: `${((activeBadgeTip.svgY / Math.max(1, axisY)) * 100).toFixed(2)}%`,
                                        transform:
                                            activeBadgeTip.svgY < topPad + 84
                                                ? 'translate(-50%, 16px)'
                                                : 'translate(-50%, calc(-100% - 16px))',
                                    }}
                                    onMouseEnter={() => {
                                        if (badgeCloseTimerRef.current !== null) {
                                            window.clearTimeout(badgeCloseTimerRef.current);
                                            badgeCloseTimerRef.current = null;
                                        }
                                    }}
                                    onMouseLeave={() => {
                                        if (!activeBadgeTip.pinned) {
                                            scheduleBadgeLeave(activeBadgeTip.id);
                                        }
                                    }}
                                >
                                    <div
                                        dir="rtl"
                                        role="status"
                                        className="sz-badge-tip-enter w-60 max-w-[min(80vw,16rem)] rounded-xl border border-border/80 bg-popover/95 px-3 py-2.5 text-popover-foreground shadow-lg backdrop-blur-md"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-foreground">
                                                <span
                                                    aria-hidden="true"
                                                    className="h-2 w-2 shrink-0 rounded-full"
                                                    style={{
                                                        backgroundColor: `hsl(${activeBadgeTip.toneVar})`,
                                                    }}
                                                />
                                                <span>{activeBadgeTip.badgeLabel}</span>
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                                {activeBadgeTip.dateLabel && (
                                                    <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                                                        {activeBadgeTip.dateLabel}
                                                    </span>
                                                )}
                                                {activeBadgeTip.pinned && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveBadgeTip(null);
                                                        }}
                                                        aria-label="إغلاق المعلومة"
                                                        className="inline-flex h-5 w-5 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                                                    >
                                                        <X className="h-3 w-3" aria-hidden="true" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        <p className="mt-1 text-xs font-extrabold leading-snug text-foreground">
                                            {activeBadgeTip.title}
                                        </p>
                                        {activeBadgeTip.detail && (
                                            <p className="mt-0.5 line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">
                                                {activeBadgeTip.detail}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                    </div>
                </div>

                {/* Soft feathered dissolves along top & bottom edges of the pathways viewport */}
                <div
                    aria-hidden="true"
                    className="sz-flow-top-fade pointer-events-none absolute inset-x-0 top-0 z-[5] h-9"
                />
                <div
                    aria-hidden="true"
                    className="sz-flow-bottom-fade pointer-events-none absolute inset-x-0 bottom-0 z-10 h-9"
                />

                {/* Ultra-calm 4px floating scrollbar indicator strictly inside the pathways viewport (never crosses the compass bar) */}
                <div
                    ref={thumbTrackRef}
                    aria-hidden="true"
                    className="absolute bottom-3 end-1.5 top-3 z-20 w-2.5 transition-opacity duration-300"
                    style={{ opacity: 0, pointerEvents: 'none' }}
                >
                    <div
                        ref={thumbRef}
                        onPointerDown={(e) => {
                            const scrollEl = scrollContainerRef.current;
                            if (!scrollEl) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            userScrollUntilRef.current = performance.now() + 4000;
                            dragScrollRef.current = {
                                startY: e.clientY,
                                startTop: scrollEl.scrollTop,
                            };
                        }}
                        onPointerMove={(e) => {
                            const drag = dragScrollRef.current;
                            const scrollEl = scrollContainerRef.current;
                            const trackEl = thumbTrackRef.current;
                            const thumbEl = thumbRef.current;
                            if (!drag || !scrollEl || !trackEl || !thumbEl) return;
                            userScrollUntilRef.current = performance.now() + 2000;
                            scrollAnchorSlugRef.current = null;
                            const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
                            const maxThumbY = Math.max(1, trackEl.clientHeight - thumbEl.clientHeight);
                            const dy = e.clientY - drag.startY;
                            scrollEl.scrollTop = Math.min(
                                maxScroll,
                                Math.max(0, drag.startTop + (dy / maxThumbY) * maxScroll),
                            );
                        }}
                        onPointerUp={() => {
                            dragScrollRef.current = null;
                        }}
                        onPointerCancel={() => {
                            dragScrollRef.current = null;
                        }}
                        className="mx-auto w-1 cursor-grab rounded-full bg-foreground/20 transition-colors hover:w-1.5 hover:bg-foreground/40 active:cursor-grabbing active:bg-primary/70"
                    />
                </div>
                    </div>
                </div>

                {/* Dedicated Bottom Game-Compass Time Bar — strictly separated below the scrollable pathways (never overlapped by any scrollbar) */}
                <div className="relative border-t border-border/70 bg-card">
                    <div
                        aria-hidden="true"
                        className="sz-flow-edge-start pointer-events-none absolute inset-y-0 start-0 z-10 w-5 sm:w-8"
                    />
                    <div
                        aria-hidden="true"
                        className="sz-flow-edge-end pointer-events-none absolute inset-y-0 end-0 z-10 w-5 sm:w-8"
                    />
                    <div ref={compassScrollRef} className="sz-scrollbar-hidden overflow-x-hidden">
                        <div className="w-full sm:min-w-[680px]">
                            <svg
                                viewBox={`0 0 ${viewW} ${bottomAxisH}`}
                                aria-hidden="true"
                                className="block h-auto w-full select-none"
                            >
                                {/* Single GPU-translated world group wrapping memoized compass ruler + waypoints */}
                                <g transform={cameraTransform}>
                                    <CompassWorldStrip
                                        items={compassMonthLayout}
                                        waypoints={compassWaypoints}
                                        pastMonthCount={pastMonthCount}
                                        reachedEventCount={reachedEventCount}
                                    />
                                </g>

                                {/* Fixed Center Compass Needle — tall, razor-thin vertical line spanning the full compass bar (zero glow) */}
                                <line
                                    x1={playheadScreenX}
                                    y1={0}
                                    x2={playheadScreenX}
                                    y2={bottomAxisH}
                                    stroke={
                                        snapshot.clock.isEventDay
                                            ? 'hsl(var(--primary))'
                                            : 'hsl(var(--foreground) / 0.75)'
                                    }
                                    strokeWidth={1.25}
                                />
                                <polygon
                                    points={`${playheadScreenX - 3.5},0 ${playheadScreenX + 3.5},0 ${playheadScreenX},4.5`}
                                    fill={
                                        snapshot.clock.isEventDay
                                            ? 'hsl(var(--primary))'
                                            : 'hsl(var(--foreground) / 0.75)'
                                    }
                                />
                            </svg>
                        </div>
                    </div>
                </div>

                {/* Whisper-quiet color key */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 px-3 py-2 text-[10px] text-muted-foreground sm:gap-3 sm:px-4 sm:text-[11px]">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-4">
                        {(
                            [
                                ['merge', 'دمج وزاري'],
                                ['split', 'فصل وإعادة هيكلة'],
                                ['new', 'وزارة مستحدثة'],
                                ['abolished', 'تحوّل رئاسي'],
                                ['steady', 'مسار مستمر'],
                            ] as Array<[TrackTone, string]>
                        ).map(([tone, label]) => (
                            <span key={tone} className="inline-flex items-center gap-1.5">
                                <span
                                    aria-hidden="true"
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: `hsl(${TONE_VAR[tone]})` }}
                                />
                                <span>{label}</span>
                            </span>
                        ))}
                    </div>
                    <span className="hidden sm:inline">انقر على أي مسار للتفاصيل والتتبع</span>
                </div>
            </div>

            {/* Bottom Film Scrubber */}
            <div className="space-y-2.5 md:space-y-0">
                <div className="flex items-center gap-2.5 sm:items-start sm:gap-4">
                    <Button
                        type="button"
                        size="icon"
                        className="size-10 shrink-0 rounded-full sm:size-11"
                        aria-label={playLabel}
                        onClick={handleTogglePlay}
                    >
                        <PlayIcon
                            className={cn('size-4 sm:size-5', PlayIcon === Play && 'rtl:-scale-x-100')}
                            aria-hidden="true"
                        />
                    </Button>

                    <div className="min-w-0 flex-1 sm:pt-1">
                        {/* Pointer-captured, touch-action:none custom scrubber: 0ms mobile touch response,
                            never fights page scrolling, coalesces 120Hz touch moves into silky 60fps updates */}
                        <div
                            ref={scrubTrackRef}
                            role="slider"
                            tabIndex={0}
                            aria-label="موضع الخط الزمني للوزارات"
                            aria-valuemin={0}
                            aria-valuemax={1000}
                            aria-valuenow={Math.round(progress * 1000)}
                            aria-valuetext={`${snapshot.chapter.name_ar}، ${snapshot.clock.displayText}`}
                            onPointerDown={(e) => {
                                e.preventDefault();
                                e.currentTarget.setPointerCapture(e.pointerId);
                                scrubDraggingRef.current = true;
                                handleSeek(scrubFractionFromClientX(e.clientX), false);
                            }}
                            onPointerMove={(e) => {
                                if (!scrubDraggingRef.current) return;
                                handleSeek(scrubFractionFromClientX(e.clientX), true);
                            }}
                            onPointerUp={(e) => {
                                if (!scrubDraggingRef.current) return;
                                scrubDraggingRef.current = false;
                                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                    e.currentTarget.releasePointerCapture(e.pointerId);
                                }
                                handleSeek(scrubFractionFromClientX(e.clientX), false);
                            }}
                            onPointerCancel={() => {
                                scrubDraggingRef.current = false;
                            }}
                            onKeyDown={(e) => {
                                const step = e.shiftKey ? 0.05 : 0.015;
                                if (e.key === 'ArrowLeft') {
                                    e.preventDefault();
                                    handleSeek(progressRef.current + step);
                                } else if (e.key === 'ArrowRight') {
                                    e.preventDefault();
                                    handleSeek(progressRef.current - step);
                                } else if (e.key === 'Home') {
                                    e.preventDefault();
                                    handleSeek(0);
                                } else if (e.key === 'End') {
                                    e.preventDefault();
                                    handleSeek(1);
                                }
                            }}
                            className="group relative flex h-11 cursor-pointer select-none items-center touch-none focus:outline-none sm:h-9"
                        >
                            <div
                                aria-hidden="true"
                                className="relative flex h-2 w-full gap-0.5 overflow-hidden rounded-full transition-shadow group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background sm:h-1.5"
                            >
                                {chapterLengths.map((length, i) => (
                                    <span
                                        key={graph.chapters[i].id}
                                        className="h-full bg-foreground/20"
                                        style={{ flexGrow: length, flexBasis: 0 }}
                                    />
                                ))}
                                <span className="sz-flow-told absolute inset-0 bg-primary/85" />
                            </div>
                            {/* Crisp scrubber indicator: tactile 14px dot on mobile touch, sleek hairline on desktop */}
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 translate-x-1/2 rounded-full border-2 border-background bg-primary shadow-sm transition-[box-shadow,transform] group-focus-visible:scale-110 group-focus-visible:ring-4 group-focus-visible:ring-primary/30 sm:h-3.5 sm:w-[2.5px] sm:rounded-[1.5px] sm:border-0 sm:shadow-none sm:group-focus-visible:scale-y-125 sm:group-focus-visible:ring-4 sm:group-focus-visible:ring-primary/30"
                                style={{ insetInlineStart: `${(progress * 100).toFixed(2)}%` }}
                            />
                        </div>

                        <ol className="mt-1 hidden gap-1 md:flex">
                            {graph.chapters.map((ch, i) => (
                                <li
                                    key={ch.id}
                                    className="min-w-0"
                                    style={{ flexGrow: chapterLengths[i], flexBasis: 0 }}
                                >
                                    <button
                                        type="button"
                                        aria-current={i === activeChapterIndex ? 'step' : undefined}
                                        onClick={() => handleSeek(ch.t)}
                                        className={cn(
                                            'min-h-8 w-full truncate rounded-md text-start text-xs transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring',
                                            i === activeChapterIndex
                                                ? 'font-bold text-foreground'
                                                : 'text-muted-foreground',
                                        )}
                                    >
                                        {ch.name_ar}
                                    </button>
                                </li>
                            ))}
                        </ol>
                    </div>

                    <SpeedSelect speed={speed} onChange={setSpeed} />
                </div>

                {/* Horizontally-scrollable chapter pills on mobile/tablet (<md) so phone users can jump cleanly between eras */}
                <div className="sz-scrollbar-hidden flex gap-1.5 overflow-x-auto pb-0.5 md:hidden">
                    {graph.chapters.map((ch, i) => (
                        <button
                            key={ch.id}
                            type="button"
                            aria-current={i === activeChapterIndex ? 'step' : undefined}
                            onClick={() => handleSeek(ch.t)}
                            className={cn(
                                'min-h-8 shrink-0 rounded-full border px-3 text-[11px] font-semibold whitespace-nowrap transition-colors',
                                i === activeChapterIndex
                                    ? 'border-primary/40 bg-primary/15 text-primary'
                                    : 'border-border/60 bg-background/60 text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {ch.name_ar}
                        </button>
                    ))}
                </div>
            </div>

            {/* On-demand Ministry Spotlight */}
            {selectedTrack && (
                <div className="flex flex-col gap-4 rounded-xl border border-border bg-background/85 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5 min-w-0">
                        {selectedHolder && (
                            <OfficialAvatar
                                name={selectedHolder.name}
                                resolvedPortraitUrl={selectedHolder.portrait_url}
                                size={52}
                                className="ring-2 ring-border"
                            />
                        )}
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-base font-extrabold text-foreground">
                                    {selectedTrack.ministry.name_ar}
                                </h3>
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold text-foreground">
                                    {TONE_LABELS[selectedTrack.tone]}
                                </span>
                                {followPaused && (
                                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                                        توقّف المسار هنا — يمكنك متابعة العرض
                                    </span>
                                )}
                            </div>
                            {selectedHolder && (
                                <p className="text-xs text-muted-foreground">
                                    <span className="font-bold text-foreground">{selectedHolder.name}</span>
                                    {selectedHolder.start_date && (
                                        <>
                                            {' · '}
                                            <span className="tabular-nums">
                                                منذ {formatGovtDate(selectedHolder.start_date)}
                                                {formatTenureDurationAr(
                                                    selectedHolder.start_date,
                                                    selectedHolder.end_date,
                                                )
                                                    ? ` (${formatTenureDurationAr(
                                                          selectedHolder.start_date,
                                                          selectedHolder.end_date,
                                                      )})`
                                                    : ''}
                                            </span>
                                        </>
                                    )}
                                </p>
                            )}
                            {selectedTrack.ministry.lineage_summary_ar && (
                                <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                                    {selectedTrack.ministry.lineage_summary_ar}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button asChild size="sm" className="min-h-9 gap-1.5 font-bold">
                            <Link href={`/ministries/${selectedTrack.ministry.slug}`}>
                                <span>صفحة الوزارة</span>
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            </Link>
                        </Button>
                        {selectedHolder?.govtcvs_url && (
                            <Button asChild variant="outline" size="sm" className="min-h-9 gap-1.5 bg-background">
                                <Link href={selectedHolder.govtcvs_url}>
                                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>السيرة</span>
                                </Link>
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelectedSlug(null)}
                            aria-label="إغلاق المعاينة"
                            className="h-9 w-9 text-muted-foreground hover:text-foreground"
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
