import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADHKAR_ENTRIES,
  adhkarDateKey,
  computePeriodProgress,
  defaultPeriodForNow,
  dhikrId,
  getAdhkarForPeriod,
} from './data';
import { ADHKAR_PERIOD_SPECS } from './meta';
import {
  ADHKAR_PREFS_KEY,
  ADHKAR_PROGRESS_KEY,
  applyDhikrIncrement,
  applyDhikrReset,
  applyPeriodReset,
  DEFAULT_ADHKAR_PREFS,
  readAdhkarPrefs,
  readAdhkarProgress,
  writeAdhkarPrefs,
  writeAdhkarProgress,
} from './progress';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('adhkar data & period logic', () => {
  it('loads authentic morning and evening lists in order without duplicates', () => {
    const morning = getAdhkarForPeriod('morning');
    const evening = getAdhkarForPeriod('evening');

    expect(ADHKAR_ENTRIES.length).toBeGreaterThan(25);
    expect(morning.length).toBeGreaterThan(20);
    expect(evening.length).toBeGreaterThan(20);

    expect(morning.every((e) => e.type === 0 || e.type === 1)).toBe(true);
    expect(evening.every((e) => e.type === 0 || e.type === 2)).toBe(true);
    expect(morning.every((e) => e.content.length > 0 && e.count >= 1)).toBe(true);
    expect(evening.every((e) => e.content.length > 0 && e.count >= 1)).toBe(true);

    const morningOrders = morning.map((e) => e.order);
    expect(morningOrders).toEqual([...morningOrders].sort((a, b) => a - b));
  });

  it('picks morning before 15:00 Damascus time and evening from 15:00 onward', () => {
    // 07:30+03:00 -> morning
    expect(defaultPeriodForNow(Date.parse('2026-10-18T07:30:00+03:00'))).toBe('morning');
    // 14:59+03:00 -> morning
    expect(defaultPeriodForNow(Date.parse('2026-10-18T14:59:00+03:00'))).toBe('morning');
    // 15:00+03:00 -> evening
    expect(defaultPeriodForNow(Date.parse('2026-10-18T15:00:00+03:00'))).toBe('evening');
    // 22:15+03:00 -> evening
    expect(defaultPeriodForNow(Date.parse('2026-10-18T22:15:00+03:00'))).toBe('evening');
  });

  it('computes period progress, completion, and firstIncompleteIndex accurately', () => {
    const morning = getAdhkarForPeriod('morning');
    const empty = computePeriodProgress('morning', {});
    expect(empty.completedItems).toBe(0);
    expect(empty.isComplete).toBe(false);
    expect(empty.hasAnyProgress).toBe(false);
    expect(empty.firstIncompleteIndex).toBe(0);

    // Complete first item only
    const first = morning[0];
    const partial = computePeriodProgress('morning', {
      [dhikrId('morning', first.order)]: first.count,
    });
    expect(partial.completedItems).toBe(1);
    expect(partial.hasAnyProgress).toBe(true);
    expect(partial.firstIncompleteIndex).toBe(1);

    // Complete all morning items (evening remains untouched)
    const allCounts: Record<string, number> = {};
    for (const entry of morning) {
      allCounts[dhikrId('morning', entry.order)] = entry.count;
    }
    const doneMorning = computePeriodProgress('morning', allCounts);
    const untouchedEvening = computePeriodProgress('evening', allCounts);

    expect(doneMorning.isComplete).toBe(true);
    expect(doneMorning.percent).toBe(100);
    expect(doneMorning.firstIncompleteIndex).toBe(-1);
    expect(untouchedEvening.completedItems).toBe(0);
    expect(untouchedEvening.isComplete).toBe(false);
  });
});

describe('adhkar daily progress persistence', () => {
  beforeEach(() => {
    const memory = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: memory });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('caps counts at maximum, isolates periods, and resets single or whole period', () => {
    const day = Date.parse('2026-10-18T10:00:00+03:00');
    let state = readAdhkarProgress(day).progress;

    for (let i = 0; i < 6; i++) {
      state = applyDhikrIncrement(state, 'morning:4', 3, day);
    }
    expect(state.counts['morning:4']).toBe(3);
    expect(state.counts['evening:4']).toBeUndefined();

    state = applyDhikrIncrement(state, 'evening:4', 3, day);
    expect(state.counts['evening:4']).toBe(1);

    state = applyDhikrReset(state, 'morning:4', day);
    expect(state.counts['morning:4']).toBeUndefined();
    expect(state.counts['evening:4']).toBe(1);

    state = applyDhikrIncrement(state, 'morning:1', 1, day);
    state = applyPeriodReset(state, 'morning', day);
    expect(state.counts).toEqual({ 'evening:4': 1 });

    // Shift+click step increment (+10) caps cleanly at maximum
    state = applyDhikrIncrement(state, 'morning:34', 100, day, 10);
    expect(state.counts['morning:34']).toBe(10);
    for (let i = 0; i < 12; i++) {
      state = applyDhikrIncrement(state, 'morning:34', 100, day, 10);
    }
    expect(state.counts['morning:34']).toBe(100);
  });

  it('resets automatically at Damascus midnight on read and write', () => {
    const beforeMidnight = Date.parse('2026-10-19T23:59:59+03:00');
    const afterMidnightUtc = Date.parse('2026-10-19T21:00:00Z'); // 00:00:00+03:00 on 2026-10-20

    expect(adhkarDateKey(beforeMidnight)).toBe('2026-10-19');
    expect(adhkarDateKey(afterMidnightUtc)).toBe('2026-10-20');

    let state = applyDhikrIncrement({ date: '2026-10-19', counts: {} }, 'morning:4', 3, beforeMidnight);
    expect(writeAdhkarProgress(state)).toBe(true);
    expect(readAdhkarProgress(beforeMidnight).progress.counts).toEqual({ 'morning:4': 1 });

    // Reading after Damascus midnight clears stale counts
    const nextDay = readAdhkarProgress(afterMidnightUtc);
    expect(nextDay.progress).toEqual({ date: '2026-10-20', counts: {} });

    // Incrementing directly from stale state also starts clean on the new day
    state = applyDhikrIncrement(state, 'evening:4', 3, afterMidnightUtc);
    expect(state).toEqual({ date: '2026-10-20', counts: { 'evening:4': 1 } });
  });

  it('falls back gracefully when localStorage throws', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem() {
          throw new Error('blocked');
        },
        setItem() {
          throw new Error('blocked');
        },
      },
    });

    const result = readAdhkarProgress(Date.parse('2026-10-18T10:00:00+03:00'));
    expect(result.storageAvailable).toBe(false);
    expect(result.progress.counts).toEqual({});
    expect(writeAdhkarProgress(result.progress)).toBe(false);
  });

  it('persists and sanitizes reader preferences', () => {
    expect(readAdhkarPrefs()).toEqual(DEFAULT_ADHKAR_PREFS);
    writeAdhkarPrefs({ viewMode: 'focus', autoAdvance: false, hideCompleted: true });
    expect(readAdhkarPrefs()).toEqual({ viewMode: 'focus', autoAdvance: false, hideCompleted: true });

    window.localStorage.setItem(ADHKAR_PREFS_KEY, JSON.stringify({ viewMode: 'invalid' }));
    expect(readAdhkarPrefs()).toEqual(DEFAULT_ADHKAR_PREFS);
    expect(window.localStorage.getItem(ADHKAR_PROGRESS_KEY)).toBeNull();
  });

  it('keeps lightweight ADHKAR_PERIOD_SPECS in sync with adhkar.json', () => {
    for (const period of ['morning', 'evening'] as const) {
      const fromJson = getAdhkarForPeriod(period).map((entry) => [entry.order, entry.count] as const);
      expect(ADHKAR_PERIOD_SPECS[period]).toEqual(fromJson);
    }
  });
});
