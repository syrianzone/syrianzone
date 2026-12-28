import React, { useEffect, useMemo, useRef, useState } from 'react';

import { Search, Signpost } from 'lucide-react';
import { SectionCredit } from '@/Components/SectionCredit';
import { Input } from '@/Components/ui/input';
import MainLayout from '@/Layouts/MainLayout';
import { CrossingsTable } from './_components/CrossingsTable';
import { CrossingDetail } from './_components/CrossingDetail';
import { CrossingsIllustration } from './_components/CrossingsIllustration';
import { StatusDot } from './_components/StatusPill';
import {
    SOURCE_PAGE_URL,
    crossingGroup,
    statusOf,
    syriaMinutes,
    syriaNow,
    syriaOffsetLabel,
    type Crossing,
    type CrossingsMeta,
    type Status,
} from '@/Domain/crossings/crossings';

// Own interval so the ticking second hand doesn't re-render the table or the map.
const SyriaClock = React.memo(function SyriaClock() {
    const [time, setTime] = useState('--:--:--');

    useEffect(() => {
        const tick = () => {
            const now = syriaNow();
            const pad = (n: number) => String(n).padStart(2, '0');
            setTime(`${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`);
        };

        // A hidden tab skips the ticks and catches up the moment it is shown.
        const tickIfVisible = () => {
            if (!document.hidden) tick();
        };
        tick();
        const timer = setInterval(tickIfVisible, 1000);
        document.addEventListener('visibilitychange', tickIfVisible);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', tickIfVisible);
        };
    }, []);

    return (
        <div className="text-end">
            <div className="text-xs leading-none text-muted-foreground">سوريا ({syriaOffsetLabel()})</div>
            <div className="text-base font-bold tabular-nums text-foreground" dir="ltr">
                {time}
            </div>
        </div>
    );
});

/** The counted statuses, in the order the strip shows them. It is also the drawing's colour key. */
const COUNTED: { status: Status; label: string }[] = [
    { status: 'open', label: 'مفتوح' },
    { status: 'goods', label: 'للشحن فقط' },
    { status: 'closed', label: 'مغلق' },
    { status: 'opening', label: 'قيد الافتتاح' },
    { status: 'unknown', label: 'غير محددة' },
];

export default function CrossingsPage({
    initialCrossings: crossings,
    crossingsMeta: meta,
}: {
    initialCrossings: Crossing[];
    crossingsMeta: CrossingsMeta;
}) {
    const [query, setQuery] = useState('');
    const [nowMin, setNowMin] = useState<number | null>(null);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [hoveredId, setHoveredId] = useState<number | null>(null);

    // Statuses depend on the current time, so they are resolved after mount
    // (keeps SSR and the first client render identical) and refreshed every 30s.
    useEffect(() => {
        const sync = () => setNowMin(syriaMinutes());
        const syncIfVisible = () => {
            if (!document.hidden) sync();
        };
        sync();
        const timer = setInterval(syncIfVisible, 30000);
        document.addEventListener('visibilitychange', syncIfVisible);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', syncIfVisible);
        };
    }, []);

    // ?c=17 deep links open one crossing, the way a shared card does.
    useEffect(() => {
        const n = Number(new URLSearchParams(window.location.search).get('c'));
        const target = crossings.find((c) => c.n === n);
        if (!target) return;
        setSelectedId(target.n);
    }, [crossings]);

    const filtered = useMemo(() => {
        const q = query.trim();
        if (!q) return crossings;
        return crossings.filter((c) => c.name.includes(q) || (c.country ?? '').includes(q));
    }, [crossings, query]);

    const visibleDirections = useMemo(() => new Set(filtered.map(crossingGroup)), [filtered]);

    const counts = useMemo(() => {
        if (nowMin === null) return [];
        const statuses = crossings.map((c) => statusOf(c, nowMin));
        return COUNTED.map((item) => ({ ...item, count: statuses.filter((s) => s === item.status).length })).filter(
            (item) => item.count > 0
        );
    }, [crossings, nowMin]);

    const shownId = hoveredId ?? selectedId;
    const shown = shownId === null ? null : (crossings.find((c) => c.n === shownId) ?? null);

    // The card renders after the list in the DOM: once a crossing is picked
    // (not a hover preview), move focus to it so its details and actions follow.
    const detailHeadingRef = useRef<HTMLHeadingElement>(null);
    const focusDetailRef = useRef(false);
    useEffect(() => {
        if (selectedId === null || !focusDetailRef.current) return;
        focusDetailRef.current = false;
        detailHeadingRef.current?.focus({ preventScroll: true });
    }, [selectedId]);

    // A tap fires mouseenter with no matching mouseleave, which would latch a
    // hover preview open on a phone. Only devices that can hover get one; this
    // is the one hover handler both the list and the drawing share.
    const preview = (n: number | null) => {
        if (n !== null && !window.matchMedia('(hover: hover)').matches) return;
        setHoveredId(n);
    };

    const select = (n: number) => {
        const target = crossings.find((c) => c.n === n);
        if (!target) return;
        focusDetailRef.current = true;
        setSelectedId(n);
        setHoveredId(null);
    };

    // Closing the card leaves the country view exactly as it was: selection is
    // the only thing that changes, so there is no camera to restore.
    const closeDetail = () => {
        setSelectedId(null);
        setHoveredId(null);
    };

    return (
        <MainLayout>
            

            {/*
              Two layouts from one DOM order. Small screens stack: the map on top
              at a fixed height, the table below it in normal flow, scrolling with
              the page — a viewport-height box with its own scroll container is
              what phones handle worst (browser chrome makes 100vh taller than the
              visible area, and the inner list ends up unreachable). Only from lg
              does this become the pinned split: in RTL the table docks on the
              start (right) side and the map fills the end (left).
            */}
            <div className="flex flex-col-reverse lg:h-[calc(100dvh-var(--sz-navbar-h))] lg:flex-row lg:overflow-hidden" dir="rtl">
                <aside className="flex flex-col border-border bg-card lg:min-h-0 lg:w-[26%] lg:min-w-[320px] lg:max-w-[440px] lg:border-e">
                    <div className="border-b border-border p-4">
                        <div className="mb-3 flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Signpost className="h-5 w-5" />
                                </span>
                                <h1 className="font-display text-xl font-bold leading-tight text-foreground">المنافذ الحدودية</h1>
                            </div>
                            <SyriaClock />
                        </div>

                        <div className="relative">
                            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="ابحث باسم المنفذ أو الدولة…"
                                className="ps-9"
                                aria-label="ابحث باسم المنفذ أو الدولة"
                            />
                        </div>
                        <p role="status" className="sr-only">
                            {query.trim() ? `${filtered.length} منفذ مطابق` : ''}
                        </p>

                        {/* Holds its height until the clock is read, so the list does not jump. */}
                        <ul className="mt-3 grid min-h-11 auto-cols-fr grid-flow-col divide-x divide-border text-center">
                            {counts.map(({ status, label, count }) => (
                                <li key={status} className="flex flex-col-reverse justify-end px-1">
                                    <span className="text-xs leading-5 text-muted-foreground">{label}</span>
                                    <span className="flex items-center justify-center gap-1.5 text-lg font-bold leading-6 tabular-nums text-foreground">
                                        <StatusDot status={status} decorative />
                                        {count}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <CrossingsTable
                        crossings={filtered}
                        nowMin={nowMin}
                        selectedId={selectedId}
                        onSelect={select}
                        onHover={preview}
                    />

                    <p className="border-t border-border px-4 py-2.5 text-xs leading-relaxed text-muted-foreground">
                        الحالة إرشادية، تُحسب بمقارنة توقيت سوريا بساعات العمل. البيانات من{' '}
                        <a href={meta.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
                            {meta.source}
                        </a>
                        ،{' '}
                        {/* TODO(official-portal): swap for the authority's official page once
                            published, and drop "(مؤقتاً)" — see SOURCE_PAGE_URL in Domain/crossings/crossings.ts */}
                        <a href={SOURCE_PAGE_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
                            الصفحة المصدر
                        </a>{' '}
                        (مؤقتاً).
                    </p>
                    <SectionCredit by="mohamadNour" className="px-4 pb-3 text-start" />
                </aside>

                <div className="relative h-[45vh] shrink-0 bg-background lg:h-auto lg:min-h-0 lg:flex-1">
                    <CrossingsIllustration
                        crossings={filtered}
                        nowMin={nowMin}
                        selectedId={selectedId}
                        hoveredId={hoveredId}
                        visibleDirections={visibleDirections}
                        onSelect={select}
                        onHover={preview}
                    />

                    {shown && (
                        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-start lg:inset-x-auto lg:start-4 lg:top-4 lg:bottom-auto">
                            <CrossingDetail
                                crossing={shown}
                                nowMin={nowMin}
                                interactive={hoveredId === null}
                                onClose={closeDetail}
                                headingRef={detailHeadingRef}
                            />
                        </div>
                    )}
                </div>
            </div>
        </MainLayout>
    );
}
