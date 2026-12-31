import type { ReactNode } from 'react';
import { cn } from '@/Lib/utils';
import { Node } from '@/Components/brand/Node';
import { formatDate } from '@/Domain/promises/format';
import { STATE_META, isOpenState } from '@/Domain/promises/status';
import type { PromiseDetailData } from '@/Domain/promises/types';
import { deadlineLine, type DeadlineLine } from '../_lib/deadlineLine';

type Props = Pick<PromiseDetailData, 'state' | 'counter' | 'statementDate' | 'deadlineDate' | 'resolvedAt'>;

/**
 * When a promise was made, when it is due, and where today (or the verdict)
 * falls between or after them. The line shows time, not progress, so it stays
 * thin and is never filled like a progress bar. Without a deadline only the
 * sentence shows; with one, the sentence is what screen readers hear.
 */
export default function DeadlineTrack({ state, counter, statementDate, deadlineDate, resolvedAt }: Props) {
    const line = deadlineLine({ counter, statementDate, deadlineDate });

    return (
        <>
            <p className={line ? 'sr-only' : 'text-center text-xs text-muted-foreground'}>
                أُطلق في {formatDate(statementDate)}
                {deadlineDate && <> · الموعد {formatDate(deadlineDate)}</>}
            </p>
            {line && <Track line={line} state={state} statementDate={statementDate} deadlineDate={deadlineDate} resolvedAt={resolvedAt} />}
        </>
    );
}

function Track({ line, state, statementDate, deadlineDate, resolvedAt }: Omit<Props, 'counter'> & { line: DeadlineLine }) {
    const open = isOpenState(state);
    const { label, tone } = STATE_META[state];
    const late = line.point > line.deadline;
    const sameDay = line.point === line.deadline;
    // A mark near either end keeps 1rem clear, so the two never touch.
    const middle = `clamp(1rem, ${Math.min(line.point, line.deadline)}%, 100% - 1rem)`;

    const point = open ? <Node size="lg" /> : <span className={cn('size-3 rounded-[3.5px] bg-current', tone)} />;
    const deadline = <span className="size-3 rounded-[3.5px] border-2 border-sz-orbit bg-card" />;
    const pointLabel = <Label title={open ? 'اليوم' : label} date={open ? null : resolvedAt} />;
    const deadlineLabel = <Label title="الموعد" date={deadlineDate} />;
    const middleWidth = late || !open ? '6.5rem' : '2.25rem';

    return (
        <div aria-hidden="true" className="mt-1 w-full text-xs">
            {!sameDay && (
                <div className="mx-1.5">
                    <div
                        className="relative text-center"
                        style={{
                            width: middleWidth,
                            insetInlineStart: `clamp(-0.375rem, ${middle} - ${middleWidth} / 2, 100% - ${middleWidth} + 0.375rem)`,
                        }}
                    >
                        {late ? deadlineLabel : pointLabel}
                    </div>
                </div>
            )}
            <div className="relative mx-1.5 my-1 h-4">
                <Segment from="0%" to={sameDay ? '100%' : middle} className="border-solid border-sz-orbit" />
                {!sameDay && (
                    <Segment
                        from={middle}
                        to="100%"
                        className={late ? cn('border-solid', open ? 'border-destructive' : 'border-warning') : 'border-dotted border-muted-foreground'}
                    />
                )}
                <Mark at="0%"><span className="size-2 rounded-[2.5px] bg-sz-orbit" /></Mark>
                {!sameDay && <Mark at={middle}>{late ? deadline : point}</Mark>}
                <Mark at="100%">{late || sameDay ? point : deadline}</Mark>
            </div>
            <div className="flex justify-between gap-3">
                <Label title="أُطلق" date={statementDate} />
                <div className="text-end">
                    {sameDay
                        ? <Label title={open ? 'الموعد اليوم' : `${label} في يوم الموعد`} date={deadlineDate} />
                        : late ? pointLabel : deadlineLabel}
                </div>
            </div>
        </div>
    );
}

function Segment({ from, to, className }: { from: string; to: string; className: string }) {
    return (
        <span
            className={cn('absolute top-1/2 -translate-y-1/2 border-t-2', className)}
            style={{ insetInlineStart: from, insetInlineEnd: `calc(100% - ${to})` }}
        />
    );
}

/** A mark centred on its point of the line. */
function Mark({ at, children }: { at: string; children: ReactNode }) {
    return (
        <span className="absolute inset-y-0 -ms-2 flex w-4 items-center justify-center" style={{ insetInlineStart: at }}>
            {children}
        </span>
    );
}

function Label({ title, date }: { title: string; date: string | null }) {
    return (
        <div>
            <div className="font-semibold text-foreground">{title}</div>
            {date && <div className="whitespace-nowrap text-muted-foreground">{formatDate(date)}</div>}
        </div>
    );
}
