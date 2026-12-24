import { cn } from '@/Lib/utils';
import { STATUS_TEXT, type Status } from '@/Domain/crossings/crossings';

const STYLES: Record<Status, string> = {
    open: 'bg-success/10 text-foreground border-success/30',
    goods: 'bg-info/10 text-foreground border-info/30',
    closed: 'bg-destructive/10 text-foreground border-destructive/30',
    opening: 'bg-warning/10 text-foreground border-warning/30',
    unknown: 'bg-muted text-foreground border-border',
    pending: 'bg-muted text-foreground border-border',
};

const DOTS: Record<Status, string> = {
    open: 'bg-success',
    goods: 'bg-info',
    closed: 'bg-destructive',
    opening: 'bg-warning',
    unknown: 'bg-muted-foreground',
    pending: 'bg-muted-foreground/40',
};

/** The colour alone carries no meaning for screen readers (or colour-blind
 *  users), so the dot speaks its status unless a visible label sits beside it. */
export function StatusDot({ status, className, decorative = false }: { status: Status; className?: string; decorative?: boolean }) {
    return (
        <>
            <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', DOTS[status], className)} />
            {!decorative && <span className="sr-only">{STATUS_TEXT[status]}، </span>}
        </>
    );
}

export function StatusPill({ status }: { status: Status }) {
    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold',
                STYLES[status]
            )}
        >
            <StatusDot status={status} decorative />
            {STATUS_TEXT[status]}
        </span>
    );
}
