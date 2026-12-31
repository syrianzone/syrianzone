import { useEffect, useRef } from 'react';
import { Link } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { StatusDot } from './StatusPill';
import { WhatsAppIcon } from '@/Components/Icons/WhatsAppIcon';
import {
    DIRECTION_LABELS,
    DIRECTION_ORDER,
    STATUS_TEXT,
    crossingGroup,
    hoursLines,
    statusOf,
    type Crossing,
} from '@/Domain/crossings/crossings';

export function CrossingsTable({
    crossings,
    nowMin,
    selectedId,
    onSelect,
    onHover,
}: {
    crossings: Crossing[];
    nowMin: number | null;
    selectedId: number | null;
    onSelect: (n: number) => void;
    /** Previews the crossing and grows its marker on the drawing; `null` clears it. */
    onHover: (n: number | null) => void;
}) {
    const groups = DIRECTION_ORDER.map((direction) => ({
        direction,
        list: crossings.filter((c) => crossingGroup(c) === direction),
    }))
        .filter((group) => group.list.length > 0)
        .map((group) => ({
            ...group,
            countries: [...new Set(group.list.map((c) => c.country))].filter(Boolean).join('، '),
        }));

    // A crossing picked on the illustration may be scrolled out of the list:
    // bring its row into view by scrolling the list alone. Below lg the list
    // is not a scroller but part of the page under the map, and scrolling the
    // page there would carry the map and its card off screen, so it stays put.
    const listRef = useRef<HTMLDivElement>(null);
    const rowRefs = useRef(new Map<number, HTMLLIElement>());
    useEffect(() => {
        const list = listRef.current;
        const row = selectedId === null ? undefined : rowRefs.current.get(selectedId);
        if (!list || !row || getComputedStyle(list).overflowY === 'visible') return;

        const rowBox = row.getBoundingClientRect();
        const listBox = list.getBoundingClientRect();
        // The group's heading sticks to the top of the list and would cover the row.
        const top = listBox.top + (row.closest('section')?.querySelector('h2')?.offsetHeight ?? 0);
        if (rowBox.top < top) list.scrollTop -= top - rowBox.top;
        else if (rowBox.bottom > listBox.bottom) list.scrollTop += rowBox.bottom - listBox.bottom;
    }, [selectedId]);

    return (
        <div ref={listRef} className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {groups.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-muted-foreground">لا توجد نتائج مطابقة لبحثك.</p>
            ) : (
                <div className="divide-y divide-border">
                    {groups.map((group) => (
                        <section key={group.direction}>
                            <h2 className="z-10 flex items-center justify-between gap-2 border-y border-border bg-muted/80 px-4 py-2 text-xs font-bold text-muted-foreground backdrop-blur lg:sticky lg:top-0">
                                <span>
                                    {DIRECTION_LABELS[group.direction]}
                                    {group.countries && <span className="font-medium"> · {group.countries}</span>}
                                </span>
                                <span className="tabular-nums">{group.list.length}</span>
                            </h2>

                            <ul>
                                {group.list.map((crossing) => {
                                    const status = statusOf(crossing, nowMin);
                                    const selected = selectedId === crossing.n;
                                    const hours = status === 'opening' ? [] : hoursLines(crossing);

                                    return (
                                        // the whatsapp link sits beside the row button, not inside it:
                                        // a button may not contain interactive content
                                        <li
                                            key={crossing.n}
                                            ref={(el) => {
                                                if (el) rowRefs.current.set(crossing.n, el);
                                                else rowRefs.current.delete(crossing.n);
                                            }}
                                            className={cn(
                                                'flex items-center gap-3 border-b border-border/60 pe-4 transition-colors hover:bg-accent/60',
                                                selected && 'bg-accent'
                                            )}
                                            onMouseEnter={() => onHover(crossing.n)}
                                            onMouseLeave={() => onHover(null)}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => onSelect(crossing.n)}
                                                aria-current={selected}
                                                className="min-w-0 flex-1 py-3 ps-4 text-start"
                                            >
                                                <span className="flex items-start gap-2 text-sm font-bold leading-5 text-foreground">
                                                    <StatusDot status={status} decorative className="mt-1.5" />
                                                    {crossing.name}
                                                </span>
                                                <span className="mt-1 flex flex-wrap gap-x-2 ps-4 text-xs leading-5 text-muted-foreground">
                                                    <span className="font-semibold text-foreground">{STATUS_TEXT[status]}</span>
                                                    {hours.map((line) => (
                                                        <span key={line} className={cn(hours.length > 1 && 'basis-full')}>
                                                            {line}
                                                        </span>
                                                    ))}
                                                </span>
                                            </button>

                                            {crossing.intl && (
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="icon"
                                                    className="h-9 w-9 shrink-0 border-success/30 bg-success/10 text-success hover:bg-success/20 hover:text-success"
                                                >
                                                    <a
                                                        href={`https://wa.me/${crossing.intl}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title="واتساب"
                                                        aria-label={`واتساب ${crossing.name}`}
                                                    >
                                                        <WhatsAppIcon className="h-4 w-4" />
                                                    </a>
                                                </Button>
                                            )}
                                            <Button asChild variant="outline" size="sm" className="-ms-1.5 shrink-0 text-xs">
                                                <Link href={`/crossings/${crossing.slug}`} aria-label={`التفاصيل: ${crossing.name}`}>
                                                    التفاصيل
                                                </Link>
                                            </Button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}
