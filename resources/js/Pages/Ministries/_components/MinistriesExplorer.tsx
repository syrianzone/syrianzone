import { useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import { ListFilter } from 'lucide-react';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import type {
    GovernmentEra,
    MinistryRestructuring,
    MinistrySummary,
} from '@/Domain/ministries/types';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import { FLOW_FILTER_GROUPS, type FlowFilter } from '../_lib/timelineModel';
import { CabinetVisualWall } from './CabinetVisualWall';
import { MinistriesFlowCanvas } from './MinistriesFlowCanvas';

const STAGE_VIEWS = [
    { id: 'cabinet', label: 'التشكيل الحالي' },
    { id: 'timeline', label: 'المسار الزمني' },
] as const;

type StageView = (typeof STAGE_VIEWS)[number]['id'];

interface MinistriesExplorerProps {
    eras: GovernmentEra[];
    restructurings: MinistryRestructuring[];
    ministries: MinistrySummary[];
    stats: {
        current_ministries: number;
        historical_ministries: number;
        sovereign_bodies: number;
        eras_count: number;
    };
}

function addressWithView(view: StageView): string {
    if (typeof window === 'undefined') return '/ministries';
    const { pathname, search, hash } = window.location;
    const params = new URLSearchParams(search);
    if (view === 'cabinet') params.delete('view');
    else params.set('view', view);
    return `${pathname}${params.size ? `?${params}` : ''}${hash}`;
}

/**
 * Signature visual stage for `/ministries` (inherits active platform theme):
 * minimal header with view switcher + timeline scope toggle cleanly outside the canvas.
 */
export function MinistriesExplorer({
    eras,
    restructurings,
    ministries,
    stats,
}: MinistriesExplorerProps) {
    const { url } = usePage();
    const [initialView] = useState<StageView>(() => {
        const qs = url.split('#')[0].split('?')[1] ?? '';
        const param = new URLSearchParams(qs).get('view');
        return STAGE_VIEWS.find((v) => v.id === param)?.id ?? 'cabinet';
    });

    const [activeView, setActiveView] = useState<StageView>(initialView);
    const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');

    const tabs = useTabList<StageView>({
        ids: STAGE_VIEWS.map((v) => v.id),
        active: activeView,
        onChange: (next) => {
            setActiveView(next);
            router.replace({
                url: addressWithView(next),
                preserveState: true,
                preserveScroll: true,
            });
        },
    });

    const currentCount =
        stats?.current_ministries ??
        ministries.filter((m) => m.kind === 'ministry' && m.status === 'current').length;
    const sovereignCount =
        stats?.sovereign_bodies ?? ministries.filter((m) => m.kind === 'sovereign').length;

    return (
        <section
            aria-label="المسار الزمني لوزارات سوريا والتشكيل الحالي"
            className="sz-ministries-stage overflow-clip rounded-2xl border border-border/80 bg-card text-card-foreground"
        >
            {/* Clean Stage Header: compact full-width pills on mobile, unchanged on sm+ desktop */}
            <div className="flex flex-col gap-3.5 px-3.5 pt-4 lg:flex-row lg:items-end lg:justify-between sm:gap-4 sm:px-7 sm:pt-7">
                <div>
                    <h1 className="font-display text-2xl font-extrabold leading-tight text-balance sm:text-4xl">
                        وزارات سوريا والحكومة السورية
                    </h1>
                    <p className="mt-1 text-xs text-muted-foreground sm:text-base">
                        <span className="tabular-nums font-semibold text-foreground">{currentCount}</span> وزارة و
                        <span className="tabular-nums font-semibold text-foreground">{sovereignCount}</span> هيئات سيادية — مسار التغيّرات والدمج والفصل منذ التحرير
                    </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    {/* Clean 2-tab switcher */}
                    <div
                        {...tabs.tabListProps}
                        aria-label="طريقة عرض وزارات سوريا"
                        className="grid w-full shrink-0 grid-cols-2 rounded-xl border border-border/70 bg-muted/60 p-1 sm:order-2 sm:flex sm:w-auto"
                    >
                        {STAGE_VIEWS.map(({ id, label }) => (
                            <button
                                key={id}
                                {...tabs.tabProps(id)}
                                className={cn(
                                    'h-9 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10 sm:px-4 sm:text-sm',
                                    activeView === id
                                        ? 'bg-primary text-primary-foreground'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {activeView === 'timeline' && (
                        <div className="w-full shrink-0 sm:order-1 sm:w-60">
                            <Select
                                dir="rtl"
                                value={flowFilter}
                                onValueChange={(value) => setFlowFilter(value as FlowFilter)}
                            >
                                <SelectTrigger
                                    aria-label="تصفية المسار الزمني"
                                    className={cn(
                                        'h-[46px] w-full gap-2 rounded-xl border bg-background px-3.5 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-accent/40 focus:ring-2 focus:ring-ring sm:h-[50px] sm:text-sm',
                                        flowFilter !== 'all'
                                            ? 'border-primary/50'
                                            : 'border-border/80 hover:border-border',
                                    )}
                                >
                                    <div className="flex min-w-0 items-center gap-2">
                                        <ListFilter
                                            className={cn(
                                                'h-4 w-4 shrink-0',
                                                flowFilter !== 'all'
                                                    ? 'text-primary'
                                                    : 'text-muted-foreground',
                                            )}
                                            aria-hidden="true"
                                        />
                                        <span className="truncate">
                                            <SelectValue />
                                        </span>
                                    </div>
                                </SelectTrigger>
                                <SelectContent
                                    align="end"
                                    className="w-[var(--radix-select-trigger-width)] min-w-64 rounded-xl p-1.5"
                                >
                                    {FLOW_FILTER_GROUPS.map((group, idx) => (
                                        <SelectGroup
                                            key={group.id}
                                            className={cn(
                                                idx > 0 && 'mt-1.5 border-t border-border/60 pt-1.5',
                                            )}
                                        >
                                            <SelectLabel className="px-2.5 pb-1 pt-1 text-[11px] font-semibold text-muted-foreground">
                                                {group.label}
                                            </SelectLabel>
                                            {group.options.map((opt) => (
                                                <SelectItem
                                                    key={opt.id}
                                                    value={opt.id}
                                                    className="min-h-9 cursor-pointer rounded-lg py-1.5 text-xs font-medium sm:text-sm"
                                                >
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectGroup>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
            </div>

            {/* Active View Panel */}
            <div
                {...tabs.panelProps(activeView)}
                className="p-3 pt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-7 sm:pt-5"
            >
                {activeView === 'timeline' && (
                    <MinistriesFlowCanvas
                        eras={eras}
                        ministries={ministries}
                        restructurings={restructurings}
                        filter={flowFilter}
                    />
                )}

                {activeView === 'cabinet' && (
                    <CabinetVisualWall ministries={ministries} />
                )}
            </div>
        </section>
    );
}
