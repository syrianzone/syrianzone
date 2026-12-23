import { describe, expect, it } from 'vitest';
import { deadlineLine } from './deadlineLine';
import type { CounterMode } from '@/Domain/promises/types';

/** 100 days from statement to deadline, so a day is one percent until the line runs past it. */
const at = (mode: CounterMode, value: number | null, statementDate = '2026-01-01', deadlineDate: string | null = '2026-04-11') =>
    deadlineLine({ counter: { mode, value }, statementDate, deadlineDate });

describe('deadlineLine', () => {
    it('places today before the deadline while time is left', () => {
        expect(at('left', 75)).toEqual({ deadline: 100, point: 25 });
    });

    it('runs past the deadline once a promise is late', () => {
        expect(at('overdue', 100)).toEqual({ deadline: 50, point: 100 });
    });

    it('places the verdict before or after the deadline', () => {
        expect(at('early', 40)).toEqual({ deadline: 100, point: 60 });
        expect(at('late', 300)).toEqual({ deadline: 25, point: 100 });
    });

    it('meets the deadline on the day itself', () => {
        expect(at('today', 0)).toEqual({ deadline: 100, point: 100 });
        expect(at('ontime', null)).toEqual({ deadline: 100, point: 100 });
    });

    it('starts at the statement on the day a promise is made', () => {
        expect(at('left', 100)).toEqual({ deadline: 100, point: 0 });
    });

    it.each<[string, ReturnType<typeof at>]>([
        ['there is no deadline', at('since', 40, '2026-01-01', null)],
        ['there is no verdict date', at('closed', null)],
        ['the deadline is the day of the statement', at('overdue', 5, '2026-01-01', '2026-01-01')],
        ['the deadline is before the statement', at('overdue', 5, '2026-02-01', '2026-01-01')],
        ['the verdict is dated before the statement', at('early', 101)],
    ])('has no line when %s', (_reason, line) => {
        expect(line).toBeNull();
    });
});
