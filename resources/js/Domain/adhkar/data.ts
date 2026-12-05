import rawAdhkar from '../../../data/adhkar.json';
import { SYRIA_TIMEZONE } from '@/Domain/geography/syria';

export type AdhkarPeriod = 'morning' | 'evening';

/** 0 = both morning and evening, 1 = morning only, 2 = evening only. */
export type DhikrType = 0 | 1 | 2;

export interface DhikrEntry {
  order: number;
  type: DhikrType;
  content: string;
  count: number;
  count_description: string;
  fadl: string;
  source: string;
  hadith_text: string;
  explanation: string;
}

export interface AdhkarPeriodMeta {
  key: AdhkarPeriod;
  label: string;
  shortLabel: string;
  type: 1 | 2;
  subtitle: string;
  completionPrayer: string;
  completionWish: string;
}

export const ADHKAR_PERIODS: readonly AdhkarPeriodMeta[] = [
  {
    key: 'morning',
    label: 'أذكار الصباح',
    shortLabel: 'الصباح',
    type: 1,
    subtitle: 'تُقال من بعد صلاة الفجر وحتى ارتفاع الضحى',
    completionPrayer: 'أتممت أذكار الصباح، نسأل الله أن يطمئن قلبك، ويشرح صدرك، ويحفظك من كل سوء.',
    completionWish: 'جعل الله يومك عامراً بذكره ورضاه.',
  },
  {
    key: 'evening',
    label: 'أذكار المساء',
    shortLabel: 'المساء',
    type: 2,
    subtitle: 'تُقال من بعد صلاة العصر وحتى غروب الشمس أو أول الليل',
    completionPrayer: 'أتممت أذكار المساء، نسأل الله أن يسكّن قلبك، ويغفر ذنبك، ويرزقك ليلةً هادئة مطمئنة.',
    completionWish: 'جعل الله ليلتك سكينةً وراحة.',
  },
] as const;

export const ADHKAR_ENTRIES: readonly DhikrEntry[] = (rawAdhkar as DhikrEntry[])
  .slice()
  .sort((a, b) => a.order - b.order);

const PERIOD_ENTRIES: Record<AdhkarPeriod, readonly DhikrEntry[]> = {
  morning: ADHKAR_ENTRIES.filter((entry) => entry.type === 0 || entry.type === 1),
  evening: ADHKAR_ENTRIES.filter((entry) => entry.type === 0 || entry.type === 2),
};

export function getPeriodMeta(period: AdhkarPeriod): AdhkarPeriodMeta {
  return ADHKAR_PERIODS[0].key === period ? ADHKAR_PERIODS[0] : ADHKAR_PERIODS[1];
}

export function getAdhkarForPeriod(period: AdhkarPeriod): readonly DhikrEntry[] {
  return PERIOD_ENTRIES[period];
}

export function dhikrId(period: AdhkarPeriod, order: number): string {
  return `${period}:${order}`;
}

/** Calendar day in Asia/Damascus (YYYY-MM-DD), matching prayer timings and logs. */
export function adhkarDateKey(now: Date | number = new Date()): string {
  const date = typeof now === 'number' ? new Date(now) : now;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SYRIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Picks morning before 15:00 Damascus time and evening from 15:00 onward,
 * matching the natural morning/evening recitation windows.
 */
export function defaultPeriodForNow(now: Date | number = new Date()): AdhkarPeriod {
  const date = typeof now === 'number' ? new Date(now) : now;
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: SYRIA_TIMEZONE,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  const hour = Number(hourStr);
  return Number.isFinite(hour) && hour >= 15 ? 'evening' : 'morning';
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
  const entries = getAdhkarForPeriod(period);
  let completedItems = 0;
  let completedReps = 0;
  let totalReps = 0;
  let firstIncompleteIndex = -1;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const id = dhikrId(period, entry.order);
    const raw = counts[id] ?? 0;
    const clamped = Math.max(0, Math.min(entry.count, Math.floor(raw)));
    totalReps += entry.count;
    completedReps += clamped;
    if (clamped >= entry.count) {
      completedItems += 1;
    } else if (firstIncompleteIndex === -1) {
      firstIncompleteIndex = i;
    }
  }

  const totalItems = entries.length;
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
