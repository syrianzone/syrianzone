import { SYRIA_TIMEZONE } from '@/Domain/geography/syria';

export type AdhkarPeriod = 'morning' | 'evening';

/** Compact `[order, count]` pairs so hub pages can compute daily progress without bundling `adhkar.json`. */
export const ADHKAR_PERIOD_SPECS: Record<AdhkarPeriod, ReadonlyArray<readonly [order: number, count: number]>> = {
  morning: [
    [1, 1], [2, 1], [4, 3], [5, 3], [6, 3], [7, 1], [9, 1], [11, 1], [12, 4], [14, 1],
    [16, 3], [17, 7], [18, 1], [19, 1], [20, 3], [21, 3], [22, 1], [23, 1], [25, 1], [27, 1],
    [28, 10], [29, 10], [31, 3], [32, 100], [33, 100], [34, 100],
  ],
  evening: [
    [1, 1], [2, 1], [3, 1], [4, 3], [5, 3], [6, 3], [8, 1], [10, 1], [11, 1], [13, 4],
    [15, 1], [16, 3], [17, 7], [18, 1], [19, 1], [20, 3], [21, 3], [22, 1], [24, 1], [26, 1],
    [28, 10], [29, 10], [30, 3], [34, 100],
  ],
};

const DAMASCUS_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: SYRIA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dhikrId(period: AdhkarPeriod, order: number): string {
  return `${period}:${order}`;
}

/** Calendar day in Asia/Damascus (YYYY-MM-DD), matching prayer timings and logs. */
export function adhkarDateKey(now: Date | number = new Date()): string {
  const date = typeof now === 'number' ? new Date(now) : now;
  return DAMASCUS_DATE_FORMATTER.format(date);
}

export interface PeriodProgressSummary {
  completedItems: number;
  totalItems: number;
  completedReps: number;
  totalReps: number;
  /** Completion percentage across dhikr items (0–100). */
  percent: number;
  isComplete: boolean;
  hasAnyProgress: boolean;
  /** Index of the first incomplete dhikr in the period, or -1 if all are complete. */
  firstIncompleteIndex: number;
}

export function computePeriodProgress(
  period: AdhkarPeriod,
  counts: Readonly<Record<string, number>>,
): PeriodProgressSummary {
  const specs = ADHKAR_PERIOD_SPECS[period];
  let completedItems = 0;
  let completedReps = 0;
  let totalReps = 0;
  let firstIncompleteIndex = -1;

  for (let i = 0; i < specs.length; i++) {
    const [order, targetCount] = specs[i];
    const id = dhikrId(period, order);
    const raw = counts[id] ?? 0;
    const clamped = Math.max(0, Math.min(targetCount, Math.floor(raw)));
    totalReps += targetCount;
    completedReps += clamped;
    if (clamped >= targetCount) {
      completedItems += 1;
    } else if (firstIncompleteIndex === -1) {
      firstIncompleteIndex = i;
    }
  }

  const totalItems = specs.length;
  const percent = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  return {
    completedItems,
    totalItems,
    completedReps,
    totalReps,
    percent,
    isComplete: totalItems > 0 && completedItems === totalItems,
    hasAnyProgress: completedReps > 0,
    firstIncompleteIndex,
  };
}
