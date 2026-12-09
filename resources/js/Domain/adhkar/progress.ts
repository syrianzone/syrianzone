import { adhkarDateKey, type AdhkarPeriod } from './meta';

export interface DailyAdhkarProgress {
  date: string;
  counts: Record<string, number>;
}

export type AdhkarViewMode = 'list' | 'focus';

export interface AdhkarReaderPrefs {
  viewMode: AdhkarViewMode;
  autoAdvance: boolean;
  hideCompleted: boolean;
}

export const ADHKAR_PROGRESS_KEY = 'sz-muslim-adhkar-progress';
export const ADHKAR_PREFS_KEY = 'sz-muslim-adhkar-prefs';

export const DEFAULT_ADHKAR_PREFS: AdhkarReaderPrefs = {
  viewMode: 'list',
  autoAdvance: true,
  hideCompleted: false,
};

function sanitizeCounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const counts: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      counts[key] = Math.floor(value);
    }
  }
  return counts;
}

export function emptyProgress(now: Date | number = new Date()): DailyAdhkarProgress {
  return { date: adhkarDateKey(now), counts: {} };
}

/**
 * Reads today's progress from localStorage. If the stored entry belongs to an
 * earlier Damascus calendar day, replaces it with an empty slot for today.
 */
export function readAdhkarProgress(now: Date | number = new Date()): {
  progress: DailyAdhkarProgress;
  storageAvailable: boolean;
} {
  const today = adhkarDateKey(now);
  if (typeof window === 'undefined') {
    return { progress: { date: today, counts: {} }, storageAvailable: true };
  }

  try {
    const raw = window.localStorage.getItem(ADHKAR_PROGRESS_KEY);
    if (!raw) {
      return { progress: { date: today, counts: {} }, storageAvailable: true };
    }
    const parsed = JSON.parse(raw) as Partial<DailyAdhkarProgress> | null;
    if (parsed && parsed.date === today) {
      return {
        progress: { date: today, counts: sanitizeCounts(parsed.counts) },
        storageAvailable: true,
      };
    }
    // Day rolled over: replace yesterday's slot with today's clean state.
    const fresh: DailyAdhkarProgress = { date: today, counts: {} };
    window.localStorage.setItem(ADHKAR_PROGRESS_KEY, JSON.stringify(fresh));
    return { progress: fresh, storageAvailable: true };
  } catch {
    return { progress: { date: today, counts: {} }, storageAvailable: false };
  }
}

export function writeAdhkarProgress(progress: DailyAdhkarProgress): boolean {
  if (typeof window === 'undefined') return true;
  try {
    window.localStorage.setItem(ADHKAR_PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function applyDhikrIncrement(
  current: DailyAdhkarProgress,
  id: string,
  maximum: number,
  now: Date | number = new Date(),
  step = 1,
): DailyAdhkarProgress {
  const today = adhkarDateKey(now);
  const baseCounts = current.date === today ? current.counts : {};
  const delta = Math.max(1, Math.floor(step));
  const nextCount = Math.min(maximum, (baseCounts[id] ?? 0) + delta);
  return {
    date: today,
    counts: {
      ...baseCounts,
      [id]: nextCount,
    },
  };
}

export function applyDhikrReset(
  current: DailyAdhkarProgress,
  id: string,
  now: Date | number = new Date(),
): DailyAdhkarProgress {
  const today = adhkarDateKey(now);
  const baseCounts = current.date === today ? current.counts : {};
  const nextCounts = { ...baseCounts };
  delete nextCounts[id];
  return {
    date: today,
    counts: nextCounts,
  };
}

export function applyPeriodReset(
  current: DailyAdhkarProgress,
  period: AdhkarPeriod,
  now: Date | number = new Date(),
): DailyAdhkarProgress {
  const today = adhkarDateKey(now);
  const baseCounts = current.date === today ? current.counts : {};
  const prefix = `${period}:`;
  const nextCounts: Record<string, number> = {};
  for (const [key, value] of Object.entries(baseCounts)) {
    if (!key.startsWith(prefix)) {
      nextCounts[key] = value;
    }
  }
  return {
    date: today,
    counts: nextCounts,
  };
}

export function readAdhkarPrefs(): AdhkarReaderPrefs {
  if (typeof window === 'undefined') return DEFAULT_ADHKAR_PREFS;
  try {
    const raw = window.localStorage.getItem(ADHKAR_PREFS_KEY);
    if (!raw) return DEFAULT_ADHKAR_PREFS;
    const parsed = JSON.parse(raw) as Partial<AdhkarReaderPrefs> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_ADHKAR_PREFS;
    return {
      viewMode: parsed.viewMode === 'focus' ? 'focus' : 'list',
      autoAdvance: typeof parsed.autoAdvance === 'boolean' ? parsed.autoAdvance : DEFAULT_ADHKAR_PREFS.autoAdvance,
      hideCompleted: typeof parsed.hideCompleted === 'boolean' ? parsed.hideCompleted : DEFAULT_ADHKAR_PREFS.hideCompleted,
    };
  } catch {
    return DEFAULT_ADHKAR_PREFS;
  }
}

export function writeAdhkarPrefs(prefs: AdhkarReaderPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADHKAR_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // private mode / storage unavailable
  }
}
