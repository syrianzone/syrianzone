import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysText, dailyDeal, damascusDay, readDaily, recordDaily } from './daily';
import { WINNABLE } from './solitaireDeals';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the deal of the day', () => {
  it('changes at midnight in Damascus, wherever the reader is', () => {
    expect(damascusDay(new Date('2026-12-25T20:59:59Z'))).toBe('2026-12-25');
    expect(damascusDay(new Date('2026-12-25T21:00:00Z'))).toBe('2026-12-26');
  });

  it('is one number for a day, and none comes back before all have been played', () => {
    expect(dailyDeal('2026-12-25')).toBe(dailyDeal('2026-12-25'));
    const start = Date.parse('2026-12-25T00:00:00Z');
    const days = Array.from({ length: WINNABLE.length }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
    expect(new Set(days.map(dailyDeal)).size).toBe(WINNABLE.length);
  });
});

describe('days in a row', () => {
  it('go on while today is still open, and start again after a day without', () => {
    recordDaily('2026-12-23', 300);
    expect(recordDaily('2026-12-24', 280).days).toBe(2);
    expect(readDaily('2026-12-25')).toEqual({ today: null, days: 2 });
    expect(recordDaily('2026-12-25', 200)).toEqual({ today: 200, days: 3 });
    expect(readDaily('2026-12-27')).toEqual({ today: null, days: 0 });
    expect(recordDaily('2026-12-27', 250).days).toBe(1);
  });

  it('cross the end of a year, and the shorter time of a day is kept', () => {
    recordDaily('2026-12-31', 100);
    expect(recordDaily('2027-01-01', 90).days).toBe(2);
    expect(recordDaily('2027-01-01', 400).today).toBe(90);
  });

  it('read a broken store as no days', () => {
    window.localStorage.setItem('sz-games-daily', '[oops');
    expect(readDaily('2026-12-25')).toEqual({ today: null, days: 0 });
    window.localStorage.setItem('sz-games-daily', '{"2026-12-25":"fast"}');
    expect(readDaily('2026-12-25')).toEqual({ today: null, days: 0 });
  });

  it('are said from two on', () => {
    expect([0, 1, 2, 3, 10, 11].map(daysText)).toEqual([null, null, 'يومين ورا بعض', '3 أيام ورا بعض', '10 أيام ورا بعض', '11 يوم ورا بعض']);
  });
});
