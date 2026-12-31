import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Calendar,
    ChevronDown,
    ChevronLeft,
    ExternalLink,
    FileText,
    GitBranch,
    Layers,
    Users,
} from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import OfficialAvatar from '@/Domain/govtcvs/OfficialAvatar';
import { formatGovtDate } from '@/Domain/govtcvs/constants';
import {
    RESTRUCTURING_KIND_LABELS,
    holderActiveInEra,
    type GovernmentEra,
    type MinistryHolder,
    type MinistryRestructuring,
    type MinistrySummary,
} from '@/Domain/ministries/types';
import { formatArabicCount } from '@/Lib/arabicCount';
import { cn } from '@/Lib/utils';
import { partitionMinistryHolders } from '../_lib/timelineModel';

interface GovernmentTimelineProps {
    eras: GovernmentEra[];
    ministries: MinistrySummary[];
    restructurings: MinistryRestructuring[];
}

interface EraEventItem {
    key: string;
    ministrySlug: string;
    ministryName: string;
    ministryKind: MinistrySummary['kind'];
    holder: MinistryHolder;
    isNewInEra: boolean;
    /** Immediate post-liberation predecessor in the same ministry, when replaced. */
    previousHolderName: string | null;
}

interface DateBatch {
    dateKey: string;
    dateIso: string | null;
    items: EraEventItem[];
}

const APPOINTMENT_COUNT_FORMS = {
    one: 'تعيين واحد',
    two: 'تعيينان',
    few: 'تعيينات',
    many: 'تعييناً',
    hundred: 'تعيين',
} as const;

const RESTRUCTURING_COUNT_FORMS = {
    one: 'تحوّل هيكلي واحد',
    two: 'تحوّلان هيكليان',
    few: 'تحوّلات هيكلية',
    many: 'تحوّلاً هيكلياً',
    hundred: 'تحوّل هيكلي',
} as const;

/**
 * Resolve the immediate post-liberation predecessor for a holder within the same ministry.
 * Skips pre-liberation `al_jalali` holders so Dec 2024 caretaker appointments are not labeled
 * as routine handovers from the overthrown cabinet.
 */
function findPreviousHolderName(
    ministry: MinistrySummary,
    holder: MinistryHolder,
): string | null {
    if (holder.era === 'al_jalali' || !holder.start_date) return null;

    const { ownHolders } = partitionMinistryHolders(ministry);
    const postLiberation = ownHolders
        .filter((h) => h.era !== 'al_jalali' && Boolean(h.start_date))
        .sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''));

    let prev: MinistryHolder | null = null;
    for (const candidate of postLiberation) {
        if (
            candidate.name === holder.name &&
            candidate.start_date === holder.start_date &&
            (candidate.end_date ?? '') === (holder.end_date ?? '')
        ) {
            break;
        }
        if ((candidate.start_date ?? '') < holder.start_date && candidate.name !== holder.name) {
            prev = candidate;
        }
    }
    return prev?.name ?? null;
}

function groupByAppointmentDate(items: readonly EraEventItem[]): DateBatch[] {
    const map = new Map<string, DateBatch>();
    for (const item of items) {
        const dateIso = item.holder.start_date ?? null;
        const dateKey = dateIso ?? 'undated';
        const existing = map.get(dateKey);
        if (existing) {
            existing.items.push(item);
        } else {
            map.set(dateKey, { dateKey, dateIso, items: [item] });
        }
    }
    return [...map.values()].sort((a, b) => {
        if (!a.dateIso && !b.dateIso) return 0;
        if (!a.dateIso) return 1;
        if (!b.dateIso) return -1;
        return b.dateIso.localeCompare(a.dateIso);
    });
}

/**
 * Editorial four-era government ledger (2024–2026):
 * - Single clean header row + integrated 4-stage top rail inside one unified ledger container.
 * - Chronological appointment batches grouped by date with avatars, decrees, and predecessor context.
 * - All eras and continuing rosters remain mounted in SSR HTML; inactive panels toggle via CSS.
 */
export function GovernmentTimeline({
    eras,
    ministries,
    restructurings,
}: GovernmentTimelineProps) {
    const defaultEraId = eras.find((era) => !era.end_date)?.id ?? 'all';
    const [selectedEra, setSelectedEra] = useState<string>(defaultEraId);
    const [expandedContinuing, setExpandedContinuing] = useState<Record<string, boolean>>({});

    // Avoid duplicating pre-merger energy/economy holders twice in the same era:
    // keep historical portfolios (electricity, oil, water, internal-trade, economy-and-industry, prime-minister)
    // in their own eras, and skip their copied predecessor entries on energy/economy/industry.
    const eraBlocks = useMemo(() => {
        const historicalHolderKeys = new Set<string>();
        for (const m of ministries) {
            if (m.status !== 'current') {
                for (const h of m.holders) {
                    historicalHolderKeys.add(`${h.name}|${h.start_date}|${h.end_date ?? ''}`);
                }
            }
        }

        return eras.map((era) => {
            const items: EraEventItem[] = [];
            const seenInEra = new Set<string>();

            for (const m of ministries) {
                for (const h of m.holders) {
                    if (!holderActiveInEra(h, era)) continue;
                    const sig = `${h.name}|${h.start_date}|${h.end_date ?? ''}`;
                    // If this exact tenure belongs to a dedicated historical ministry page, show it under that historical ministry.
                    if (m.status === 'current' && historicalHolderKeys.has(sig)) {
                        continue;
                    }
                    const uniqueKey = `${era.id}:${m.slug}:${h.name}:${h.start_date ?? ''}`;
                    if (seenInEra.has(uniqueKey)) continue;
                    seenInEra.add(uniqueKey);

                    const isNewInEra =
                        h.era === era.id ||
                        (Boolean(h.start_date) &&
                            h.start_date! >= era.start_date &&
                            (!era.end_date || h.start_date! < era.end_date));

                    items.push({
                        key: uniqueKey,
                        ministrySlug: m.slug,
                        ministryName: m.name_ar,
                        ministryKind: m.kind,
                        holder: h,
                        isNewInEra,
                        previousHolderName: isNewInEra ? findPreviousHolderName(m, h) : null,
                    });
                }
            }

            items.sort((a, b) => {
                if (a.isNewInEra !== b.isNewInEra) return a.isNewInEra ? -1 : 1;
                const dateA = a.holder.start_date ?? '';
                const dateB = b.holder.start_date ?? '';
                if (dateA !== dateB) return dateB.localeCompare(dateA);
                return a.ministryName.localeCompare(b.ministryName, 'ar');
            });

            const eraRestructurings = restructurings.filter((r) => {
                if (era.id === 'al_jalali') return false;
                if (era.id === 'al_bashir') return r.date >= '2024-12-10' && r.date < '2025-03-29';
                if (era.id === 'transitional_2025')
                    return r.date >= '2025-03-29' && r.date < '2026-05-09';
                return r.date >= '2026-05-09';
            });

            const newItems = items.filter((i) => i.isNewInEra);
            const continuingItems = items.filter((i) => !i.isNewInEra);
            const dateBatches = groupByAppointmentDate(newItems);

            return {
                era,
                newItems,
                continuingItems,
                dateBatches,
                newCount: newItems.length,
                restructurings: eraRestructurings,
            };
        });
    }, [eras, ministries, restructurings]);

    const isFiltered = selectedEra !== 'all';

    const toggleContinuing = (eraId: string) => {
        setExpandedContinuing((prev) => ({ ...prev, [eraId]: !prev[eraId] }));
    };

    return (
        <div>
            <p className="sr-only" role="status" aria-live="polite">
                {selectedEra === 'all'
                    ? `عرض جميع المراحل الحكومية الأربع (${eras.length} مراحل).`
                    : `عرض مرحلة ${eras.find((e) => e.id === selectedEra)?.label_ar ?? ''}.`}
            </p>

            {/* Integrated 4-stage top rail + compact "show all" toggle inside the single parent box */}
            <div className="flex flex-col border-b border-border/75 bg-muted/35 lg:flex-row lg:items-stretch">
                <div
                    role="group"
                    aria-label="المراحل الحكومية الأربع"
                    className="grid flex-1 grid-cols-2 lg:grid-cols-4"
                >
                    {eraBlocks.map(({ era, newCount }, idx) => {
                        const isSelected = selectedEra === era.id;
                        const isActiveGov = !era.end_date;

                        return (
                            <button
                                key={era.id}
                                type="button"
                                aria-pressed={isSelected}
                                onClick={() => setSelectedEra(era.id)}
                                className={cn(
                                    'relative flex flex-col gap-1 border-border/60 px-3.5 py-3 text-start transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4 sm:py-3.5',
                                    idx % 2 === 0 && 'border-e',
                                    idx < 2 && 'border-b lg:border-b-0',
                                    'lg:border-e',
                                    isSelected
                                        ? 'bg-card text-foreground'
                                        : 'text-muted-foreground hover:bg-muted/55 hover:text-foreground',
                                )}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold sm:text-sm">
                                        <span
                                            className={cn(
                                                'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums',
                                                isSelected
                                                    ? 'bg-primary text-primary-foreground'
                                                    : 'bg-background/80 text-muted-foreground',
                                            )}
                                        >
                                            {idx + 1}
                                        </span>
                                        <span className="truncate text-foreground">
                                            {era.short_label_ar}
                                        </span>
                                    </span>

                                    {isActiveGov && (
                                        <span
                                            aria-label="الحكومة القائمة"
                                            className="h-2 w-2 shrink-0 rounded-full bg-primary"
                                        />
                                    )}
                                </div>

                                <div className="flex items-center justify-between gap-2 ps-6.5 text-[11px] text-muted-foreground">
                                    <span className="truncate tabular-nums">
                                        {era.period_ar || formatGovtDate(era.start_date)}
                                    </span>
                                    <span className="shrink-0 tabular-nums font-semibold text-foreground/75">
                                        {newCount}
                                    </span>
                                </div>

                                {isSelected && (
                                    <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-primary"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    aria-pressed={selectedEra === 'all'}
                    onClick={() => setSelectedEra(selectedEra === 'all' ? defaultEraId : 'all')}
                    className={cn(
                        'inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 border-t border-border/60 px-4 py-2 text-xs font-bold transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:border-t-0',
                        selectedEra === 'all'
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>الكل ({eras.length})</span>
                </button>
            </div>

            {/* Era panels: single active era by default, or all 4 stacked cleanly with dividers */}
            <ol className="divide-y divide-border/75">
                    {eraBlocks.map(
                        (
                            {
                                era,
                                continuingItems,
                                dateBatches,
                                newCount,
                                restructurings: eraChanges,
                            },
                            idx,
                        ) => {
                            const isHidden = isFiltered && selectedEra !== era.id;
                            const continuingOpen = Boolean(expandedContinuing[era.id]);
                            const continuingPanelId = `era-continuing-${era.id}`;

                            return (
                                <li
                                    key={era.id}
                                    className={cn('p-4 sm:p-6', isHidden && 'hidden')}
                                >
                                    <article className="space-y-5">
                                        {/* Compact, non-redundant era context bar */}
                                        <header className="flex flex-col gap-2.5 border-b border-border/60 pb-4 lg:flex-row lg:items-end lg:justify-between">
                                            <div className="space-y-1">
                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                                    <h3 className="font-display text-base font-extrabold text-foreground sm:text-lg">
                                                        {!isFiltered && (
                                                            <span className="me-1.5 tabular-nums text-primary">
                                                                {idx + 1}.
                                                            </span>
                                                        )}
                                                        {era.label_ar}
                                                    </h3>
                                                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                                        <time
                                                            dateTime={era.start_date}
                                                            className="tabular-nums font-medium text-foreground/85"
                                                        >
                                                            {formatGovtDate(era.start_date)}
                                                        </time>
                                                        <span>←</span>
                                                        {era.end_date ? (
                                                            <time
                                                                dateTime={era.end_date}
                                                                className="tabular-nums font-medium text-foreground/85"
                                                            >
                                                                {formatGovtDate(era.end_date)}
                                                            </time>
                                                        ) : (
                                                            <span className="font-semibold text-primary">
                                                                حتى الآن
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>

                                                {era.summary_ar && (
                                                    <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                                                        {era.summary_ar}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
                                                <Badge variant="secondary" className="tabular-nums">
                                                    {formatArabicCount(
                                                        newCount,
                                                        APPOINTMENT_COUNT_FORMS,
                                                    )}
                                                </Badge>
                                                {continuingItems.length > 0 && (
                                                    <Badge variant="outline" className="tabular-nums">
                                                        {continuingItems.length} مستمر
                                                    </Badge>
                                                )}
                                                {eraChanges.length > 0 && (
                                                    <Badge variant="outline" className="tabular-nums">
                                                        {formatArabicCount(
                                                            eraChanges.length,
                                                            RESTRUCTURING_COUNT_FORMS,
                                                        )}
                                                    </Badge>
                                                )}
                                            </div>
                                        </header>

                                        {/* Structural Changes (Mergers / Splits / Abolitions) */}
                                        {eraChanges.length > 0 && (
                                            <div className="space-y-2.5">
                                                <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                                                    <GitBranch
                                                        className="h-3.5 w-3.5 text-primary"
                                                        aria-hidden="true"
                                                    />
                                                    <span>أبرز التحوّلات الهيكلية</span>
                                                </p>
                                                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                                                    {eraChanges.map((change) => (
                                                        <div
                                                            key={change.id}
                                                            className="flex flex-col justify-between gap-2 rounded-xl border border-border/70 bg-muted/25 p-3.5 text-xs"
                                                        >
                                                            <div className="space-y-1">
                                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                                    <span className="font-bold text-foreground">
                                                                        {change.title_ar}
                                                                    </span>
                                                                    <time
                                                                        dateTime={change.date}
                                                                        className="shrink-0 tabular-nums text-muted-foreground"
                                                                    >
                                                                        {formatGovtDate(change.date)}
                                                                    </time>
                                                                </div>
                                                                <p className="text-muted-foreground">
                                                                    {RESTRUCTURING_KIND_LABELS[
                                                                        change.kind
                                                                    ] ?? change.kind}
                                                                    {change.decree
                                                                        ? ` · ${change.decree}`
                                                                        : ''}
                                                                </p>
                                                                {change.summary_ar && (
                                                                    <p className="pt-0.5 leading-relaxed text-muted-foreground">
                                                                        {change.summary_ar}
                                                                    </p>
                                                                )}
                                                            </div>

                                                            {(change.from_ministries.length > 0 ||
                                                                change.to_ministries.length > 0 ||
                                                                change.source_url) && (
                                                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        {change.from_ministries.map(
                                                                            (m) => (
                                                                                <Link
                                                                                    key={`from-${change.id}-${m.slug}`}
                                                                                    href={`/ministries/${m.slug}`}
                                                                                    className="rounded-md bg-background/85 px-2 py-0.5 font-medium text-muted-foreground transition-colors hover:text-primary hover:underline"
                                                                                >
                                                                                    {m.name_ar}
                                                                                </Link>
                                                                            ),
                                                                        )}
                                                                        {change.from_ministries
                                                                            .length > 0 &&
                                                                            change.to_ministries
                                                                                .length > 0 && (
                                                                                <ArrowLeft
                                                                                    className="h-3 w-3 shrink-0 text-primary"
                                                                                    aria-hidden="true"
                                                                                />
                                                                            )}
                                                                        {change.to_ministries.map(
                                                                            (m) => (
                                                                                <Link
                                                                                    key={`to-${change.id}-${m.slug}`}
                                                                                    href={`/ministries/${m.slug}`}
                                                                                    className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary hover:underline"
                                                                                >
                                                                                    {m.name_ar}
                                                                                </Link>
                                                                            ),
                                                                        )}
                                                                    </div>
                                                                    {change.source_url && (
                                                                        <a
                                                                            href={change.source_url}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-primary hover:underline"
                                                                        >
                                                                            <span>المصدر المرجعي</span>
                                                                            <ExternalLink
                                                                                className="h-3 w-3 shrink-0"
                                                                                aria-hidden="true"
                                                                            />
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        {/* Chronological Date-Grouped Appointment Batches */}
                                        <div className="space-y-5">
                                            {dateBatches.map((batch) => (
                                                <div
                                                    key={`${era.id}-${batch.dateKey}`}
                                                    className="space-y-2.5"
                                                >
                                                    <div className="flex items-center gap-2.5">
                                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background px-3 py-1 text-xs font-bold text-foreground">
                                                            <Calendar
                                                                className="h-3 w-3 text-primary"
                                                                aria-hidden="true"
                                                            />
                                                            {batch.dateIso ? (
                                                                <time
                                                                    dateTime={batch.dateIso}
                                                                    className="tabular-nums"
                                                                >
                                                                    {formatGovtDate(batch.dateIso)}
                                                                </time>
                                                            ) : (
                                                                <span>تاريخ غير محدد</span>
                                                            )}
                                                        </span>
                                                        <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                                                            {formatArabicCount(
                                                                batch.items.length,
                                                                APPOINTMENT_COUNT_FORMS,
                                                            )}
                                                        </span>
                                                        <span
                                                            aria-hidden="true"
                                                            className="h-px flex-1 bg-border/60"
                                                        />
                                                    </div>

                                                    <div
                                                        className={cn(
                                                            'grid grid-cols-1 gap-2.5',
                                                            batch.items.length >= 2 &&
                                                                'md:grid-cols-2',
                                                        )}
                                                    >
                                                        {batch.items.map((item) => {
                                                            const pageLabel =
                                                                item.ministryKind === 'sovereign'
                                                                    ? 'صفحة الجهة'
                                                                    : 'صفحة الوزارة';

                                                            return (
                                                                <div
                                                                    key={item.key}
                                                                    className="flex items-start gap-3 rounded-xl border border-border/65 bg-background/70 p-3 text-xs transition-colors hover:border-border"
                                                                >
                                                                    <OfficialAvatar
                                                                        name={item.holder.name}
                                                                        resolvedPortraitUrl={
                                                                            item.holder.portrait_url
                                                                        }
                                                                        size={40}
                                                                        className="mt-0.5 shrink-0 ring-1 ring-border/75"
                                                                    />

                                                                    <div className="min-w-0 flex-1 space-y-1">
                                                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                                            <Link
                                                                                href={`/ministries/${item.ministrySlug}`}
                                                                                className="font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                                            >
                                                                                {item.ministryName}
                                                                            </Link>
                                                                            {item.holder
                                                                                .is_current &&
                                                                                era.id ===
                                                                                    'current_2026' && (
                                                                                    <Badge
                                                                                        variant="secondary"
                                                                                        className="text-[10px]"
                                                                                    >
                                                                                        حالي
                                                                                    </Badge>
                                                                                )}
                                                                        </div>

                                                                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                                                            <span className="font-semibold text-foreground">
                                                                                {item.holder
                                                                                    .govtcvs_url ? (
                                                                                    <Link
                                                                                        href={
                                                                                            item
                                                                                                .holder
                                                                                                .govtcvs_url
                                                                                        }
                                                                                        className="hover:text-primary hover:underline"
                                                                                    >
                                                                                        {
                                                                                            item
                                                                                                .holder
                                                                                                .name
                                                                                        }
                                                                                    </Link>
                                                                                ) : (
                                                                                    item.holder.name
                                                                                )}
                                                                            </span>
                                                                            {item.previousHolderName && (
                                                                                <span className="text-[11px] text-muted-foreground">
                                                                                    خلفاً لـ{' '}
                                                                                    <span className="font-medium text-foreground/85">
                                                                                        {
                                                                                            item.previousHolderName
                                                                                        }
                                                                                    </span>
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                                                                            {item.holder
                                                                                .start_date && (
                                                                                <span>
                                                                                    <time
                                                                                        dateTime={
                                                                                            item
                                                                                                .holder
                                                                                                .start_date
                                                                                        }
                                                                                        className="tabular-nums"
                                                                                    >
                                                                                        {formatGovtDate(
                                                                                            item
                                                                                                .holder
                                                                                                .start_date,
                                                                                        )}
                                                                                    </time>
                                                                                    {' ← '}
                                                                                    {item.holder
                                                                                        .end_date ? (
                                                                                        <time
                                                                                            dateTime={
                                                                                                item
                                                                                                    .holder
                                                                                                    .end_date
                                                                                            }
                                                                                            className="tabular-nums"
                                                                                        >
                                                                                            {formatGovtDate(
                                                                                                item
                                                                                                    .holder
                                                                                                    .end_date,
                                                                                            )}
                                                                                        </time>
                                                                                    ) : (
                                                                                        <span>
                                                                                            {item
                                                                                                .holder
                                                                                                .is_current
                                                                                                ? 'الآن'
                                                                                                : 'غير محدد'}
                                                                                        </span>
                                                                                    )}
                                                                                </span>
                                                                            )}
                                                                            {item.holder.decree && (
                                                                                <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">
                                                                                    {
                                                                                        item.holder
                                                                                            .decree
                                                                                    }
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px]">
                                                                            <Link
                                                                                href={`/ministries/${item.ministrySlug}`}
                                                                                className="inline-flex min-h-6 items-center gap-0.5 font-semibold text-primary hover:underline"
                                                                            >
                                                                                <span>
                                                                                    {pageLabel}
                                                                                </span>
                                                                                <ChevronLeft
                                                                                    className="h-3 w-3"
                                                                                    aria-hidden="true"
                                                                                />
                                                                            </Link>
                                                                            {item.holder
                                                                                .govtcvs_url && (
                                                                                <Link
                                                                                    href={
                                                                                        item.holder
                                                                                            .govtcvs_url
                                                                                    }
                                                                                    className="inline-flex min-h-6 items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
                                                                                >
                                                                                    <FileText
                                                                                        className="h-3 w-3"
                                                                                        aria-hidden="true"
                                                                                    />
                                                                                    <span>
                                                                                        السيرة
                                                                                        الذاتية
                                                                                    </span>
                                                                                </Link>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Continuing Ministers from Previous Era (SSR-mounted) */}
                                        {continuingItems.length > 0 && (
                                            <div className="rounded-xl border border-border/70 bg-muted/20">
                                                <button
                                                    type="button"
                                                    aria-expanded={continuingOpen}
                                                    aria-controls={continuingPanelId}
                                                    onClick={() => toggleContinuing(era.id)}
                                                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-start text-xs font-bold text-foreground transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                >
                                                    <span className="inline-flex items-center gap-2">
                                                        <Users
                                                            className="h-3.5 w-3.5 text-primary"
                                                            aria-hidden="true"
                                                        />
                                                        <span>
                                                            وزراء ومسؤولون مستمرون من المرحلة
                                                            السابقة
                                                        </span>
                                                        <span className="rounded-full bg-background px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground">
                                                            {continuingItems.length}
                                                        </span>
                                                    </span>
                                                    <ChevronDown
                                                        className={cn(
                                                            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                                                            continuingOpen && 'rotate-180',
                                                        )}
                                                        aria-hidden="true"
                                                    />
                                                </button>

                                                <div
                                                    id={continuingPanelId}
                                                    className={cn(
                                                        'border-t border-border/60 p-3.5',
                                                        !continuingOpen && 'hidden',
                                                    )}
                                                >
                                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                                        {continuingItems.map((item) => (
                                                            <div
                                                                key={item.key}
                                                                className="flex items-center gap-2.5 rounded-lg bg-background/80 px-3 py-2 text-xs"
                                                            >
                                                                <OfficialAvatar
                                                                    name={item.holder.name}
                                                                    resolvedPortraitUrl={
                                                                        item.holder.portrait_url
                                                                    }
                                                                    size={30}
                                                                    className="shrink-0 ring-1 ring-border/70"
                                                                />
                                                                <div className="min-w-0 flex-1">
                                                                    <Link
                                                                        href={`/ministries/${item.ministrySlug}`}
                                                                        className="block truncate font-bold text-foreground hover:text-primary hover:underline"
                                                                    >
                                                                        {item.ministryName}
                                                                    </Link>
                                                                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                                                        {item.holder.govtcvs_url ? (
                                                                            <Link
                                                                                href={
                                                                                    item.holder
                                                                                        .govtcvs_url
                                                                                }
                                                                                className="truncate text-primary hover:underline"
                                                                            >
                                                                                {item.holder.name}
                                                                            </Link>
                                                                        ) : (
                                                                            <span className="truncate">
                                                                                {item.holder.name}
                                                                            </span>
                                                                        )}
                                                                        {item.holder.start_date && (
                                                                            <time
                                                                                dateTime={
                                                                                    item.holder
                                                                                        .start_date
                                                                                }
                                                                                className="shrink-0 tabular-nums"
                                                                            >
                                                                                منذ{' '}
                                                                                {formatGovtDate(
                                                                                    item.holder
                                                                                        .start_date,
                                                                                )}
                                                                            </time>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </article>
                                </li>
                            );
                        },
                    )}
                </ol>
        </div>
    );
}
