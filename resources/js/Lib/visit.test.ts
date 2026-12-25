import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLastPage, getLastVisitAt, recordVisit } from './visit';

describe('recordVisit', () => {
    beforeEach(() => {
        const storage = new Map<string, string>();
        vi.stubGlobal('window', {});
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
        });
        vi.useFakeTimers({ now: 1000 });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('keeps the last page when the visitor opens home, and updates the time', () => {
        recordVisit('/jobs?q=1');
        vi.setSystemTime(2000);
        recordVisit('/');

        expect(getLastPage()).toBe('/jobs');
        expect(getLastVisitAt()).toBe(2000);
    });

    it('knows a visitor who only ever opened home', () => {
        recordVisit('/');

        expect(getLastPage()).toBeNull();
        expect(getLastVisitAt()).toBe(1000);
    });
});
