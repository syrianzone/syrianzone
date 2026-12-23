import type { Ref } from 'react';
import { Link } from '@inertiajs/react';
import { Clock, MapPin, Share2, X } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import { StatusPill } from './StatusPill';
import { WhatsAppIcon } from '@/Components/Icons/WhatsAppIcon';
import { formatIntl, shareCrossing, statusOf, windowLabel, windowOpen, type Crossing } from '@/Domain/crossings/crossings';

/**
 * The card that opens over the map once a crossing is picked, from either view.
 *
 * A hover preview passes interactive={false}: the card sits where a pin near the
 * top of the map may be, and if it could take the pointer it would trigger the
 * pin's mouseleave and flicker itself in and out. Clicking pins a crossing,
 * which is when the buttons become usable.
 */
export function CrossingDetail({
    crossing,
    nowMin,
    interactive = true,
    onClose,
    headingRef,
}: {
    crossing: Crossing;
    nowMin: number | null;
    interactive?: boolean;
    onClose: () => void;
    /** Lets the page move focus here when a crossing is picked from the list. */
    headingRef?: Ref<HTMLHeadingElement>;
}) {
    const status = statusOf(crossing, nowMin);

    return (
        <div
            className={cn(
                'w-full max-w-sm rounded-xl border border-border bg-card/95 p-4 shadow-2xl backdrop-blur',
                interactive ? 'pointer-events-auto' : 'pointer-events-none'
            )}
        >
            <div className="mb-1 flex items-start gap-2">
                <h2 ref={headingRef} tabIndex={-1} className="min-w-0 flex-1 pt-1 font-bold leading-7 text-foreground focus:outline-none">
                    {crossing.name}
                </h2>
                {interactive && (
                    <Button variant="ghost" size="icon" className="-me-2 h-9 w-9 shrink-0" onClick={onClose} title="إغلاق" aria-label="إغلاق">
                        <X className="h-4 w-4" />
                    </Button>
                )}
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <StatusPill status={status} />
                {crossing.country && <span className="font-semibold text-foreground">مع {crossing.country}</span>}
                {/* Two windows already name the traffic each serves. */}
                {!crossing.openingSoon && crossing.windows.length < 2 && crossing.opType && <span>{crossing.opType}</span>}
            </div>

            {!crossing.openingSoon && (
                <>
                    {crossing.override?.message && (
                        <p className="mb-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                            {crossing.override.message}
                        </p>
                    )}

                    <div className="mb-3 space-y-1.5 text-sm">
                        {crossing.windows.length === 0 && (
                            <p className="flex items-center gap-2 text-muted-foreground">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                <span>ساعات العمل:</span>
                                <span className="font-semibold text-foreground">{crossing.hours_ar ?? 'غير محددة'}</span>
                            </p>
                        )}
                        {crossing.windows.map((win, i) => {
                            const open = windowOpen(crossing, win, nowMin);
                            return (
                                <div key={i} className="flex items-center gap-2 text-muted-foreground">
                                    {crossing.windows.length > 1 ? (
                                        <>
                                            <span
                                                aria-hidden="true"
                                                className={cn(
                                                    'h-1.5 w-1.5 shrink-0 rounded-full',
                                                    open === null ? 'bg-muted-foreground/40' : open ? 'bg-success' : 'bg-destructive'
                                                )}
                                            />
                                            {open !== null && <span className="sr-only">{open ? 'مفتوح الآن' : 'مغلق الآن'}، </span>}
                                        </>
                                    ) : (
                                        <Clock className="h-3.5 w-3.5 shrink-0" />
                                    )}
                                    <span>{win.label ? `${win.label}:` : 'ساعات العمل:'}</span>
                                    <span className="font-semibold text-foreground">{windowLabel(win)}</span>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {crossing.intl && (
                <Button asChild className="mb-2 w-full bg-success text-success-foreground hover:bg-success/90">
                    <a href={`https://wa.me/${crossing.intl}`} target="_blank" rel="noopener noreferrer">
                        <WhatsAppIcon className="h-4 w-4" />
                        واتساب
                        <bdi dir="ltr" className="tabular-nums">
                            {formatIntl(crossing.intl)}
                        </bdi>
                    </a>
                </Button>
            )}

            <div className="flex gap-2">
                {crossing.mapsUrl && (
                    <Button variant="outline" asChild className="flex-1">
                        <a href={crossing.mapsUrl} target="_blank" rel="noopener noreferrer">
                            <MapPin className="h-4 w-4" />
                            الموقع
                        </a>
                    </Button>
                )}
                <Button variant="outline" className="flex-1" onClick={() => void shareCrossing(crossing)}>
                    <Share2 className="h-4 w-4" />
                    مشاركة
                </Button>
            </div>

            <Button variant="ghost" size="sm" asChild className="-mb-2 mt-1 w-full text-xs text-muted-foreground hover:text-primary">
                <Link href={`/crossings/${crossing.slug}`}>
                    صفحة المنفذ والتفاصيل الكاملة
                </Link>
            </Button>
        </div>
    );
}
