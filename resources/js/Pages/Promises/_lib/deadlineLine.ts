import type { PromiseCounter } from '@/Domain/promises/types';

/** Where the marks sit on the line, in percent from the statement date. One of the two is always 100. */
export interface DeadlineLine {
    deadline: number;
    /** Today while the promise is open, the verdict date once it is closed. */
    point: number;
}

const DAY_MS = 86_400_000;

/**
 * The promise as a line from its statement to its deadline. Days come from the
 * server's counter, not the visitor's clock, so the line always agrees with the
 * big number and the server render matches the client. Null when there is
 * nothing to draw: no deadline, no verdict date, or dates out of order.
 */
export function deadlineLine({ counter: { mode, value }, statementDate, deadlineDate }: {
    counter: PromiseCounter;
    statementDate: string;
    deadlineDate: string | null;
}): DeadlineLine | null {
    if (!deadlineDate || mode === 'since' || mode === 'took' || mode === 'closed') return null;

    const total = (Date.parse(deadlineDate) - Date.parse(statementDate)) / DAY_MS;
    const days = value ?? 0;
    const elapsed = mode === 'left' || mode === 'early' ? total - days : total + days;
    if (!(total > 0) || elapsed < 0) return null;

    const length = Math.max(total, elapsed);
    return { deadline: (total / length) * 100, point: (elapsed / length) * 100 };
}
