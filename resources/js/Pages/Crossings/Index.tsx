import React, { useEffect, useMemo, useRef, useState } from 'react';

import { Search, Signpost } from 'lucide-react';
import { Input } from '@/Components/ui/input';
import MainLayout from '@/Layouts/MainLayout';
import { CrossingsTable } from './_components/CrossingsTable';
import { CrossingDetail } from './_components/CrossingDetail';
import { CrossingsIllustration } from './_components/CrossingsIllustration';
import {
    crossings,
    meta,
    SOURCE_PAGE_URL,
    statusOf,
    syriaMinutes,
    syriaNow,
    syriaOffsetLabel,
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
            <div className="text-[10px] leading-none text-muted-foreground">سوريا ({syriaOffsetLabel()})</div>
            <div className="text-base font-bold tabular-nums text-foreground" dir="ltr">
                {time}
            </div>
        </div>
    );
});

export default function CrossingsPage() {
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
    }, []);

    const filtered = useMemo(() => {
        const q = query.trim();
        if (!q) return crossings;
        return crossings.filter((c) => c.name.includes(q) || (c.country ?? '').includes(q));
    }, [query]);

    const visibleDirections = useMemo(() => new Set(filtered.map((c) => c.direction)), [filtered]);

    const counts = useMemo(() => {
        if (nowMin === null) return null;
        return crossings.reduce(
            (acc, c) => {
                const status = statusOf(c, nowMin);
                if (status === 'opening') acc.opening++;
                else if (status === 'open') acc.open++;
                else acc.closed++;
                return acc;
            },
            { open: 0, closed: 0, opening: 0 }
        );
    }, [nowMin]);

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
            <div className="flex flex-col-reverse lg:h-[calc(100vh-var(--sz-navbar-h))] lg:flex-row lg:overflow-hidden" dir="rtl">
                <aside className="flex flex-col border-border bg-card lg:min-h-0 lg:w-[26%] lg:min-w-[320px] lg:max-w-[440px] lg:border-e">
                    <div className="border-b border-border p-4">
                        <div className="mb-3 flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Signpost className="h-5 w-5" />
                                </span>
                                <div>
                                    <h1 className="font-display text-lg font-bold leading-tight text-foreground">المنافذ الحدودية</h1>
                                    <p className="text-[11px] leading-tight text-muted-foreground">الحالة الفنية لكل منفذ ومرفأ</p>
                                </div>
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

                        {counts && (
                            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                    مفتوح <span className="tabular-nums">{counts.open}</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-1 text-red-700 dark:text-red-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                                    مغلق <span className="tabular-nums">{counts.closed}</span>
                                </span>
                                {counts.opening > 0 && (
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-amber-700 dark:text-amber-400">
                                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                        قيد الافتتاح <span className="tabular-nums">{counts.opening}</span>
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    <CrossingsTable
                        crossings={filtered}
                        nowMin={nowMin}
                        selectedId={selectedId}
                        onSelect={select}
                        onHover={preview}
                    />

                    <p className="border-t border-border px-4 py-2.5 text-[10px] leading-relaxed text-muted-foreground">
                        الحالة إرشادية، تُحسب بمقارنة توقيت سوريا بساعات العمل. البيانات من{' '}
                        <a href={meta.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
                            {meta.source}
                        </a>
                        ،{' '}
                        {/* TODO(official-portal): swap for the authority's official page once
                            published, and drop "(مؤقتاً)" — see SOURCE_PAGE_URL in _lib/crossings.ts */}
                        <a href={SOURCE_PAGE_URL} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
                            الصفحة المصدر
                        </a>{' '}
                        (مؤقتاً).
                    </p>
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
