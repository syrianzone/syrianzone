import rawAdhkar from '../../../data/adhkar.json';
import { SYRIA_TIMEZONE } from '@/Domain/geography/syria';
import {
  adhkarDateKey,
  computePeriodProgress,
  dhikrId,
  type AdhkarPeriod,
  type PeriodProgressSummary,
} from './meta';

export { adhkarDateKey, computePeriodProgress, dhikrId, type AdhkarPeriod, type PeriodProgressSummary };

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

const DAMASCUS_HOUR_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: SYRIA_TIMEZONE,
  hour: '2-digit',
  hourCycle: 'h23',
});

/**
 * Picks morning before 15:00 Damascus time and evening from 15:00 onward,
 * matching the natural morning/evening recitation windows.
 */
export function defaultPeriodForNow(now: Date | number = new Date()): AdhkarPeriod {
  const date = typeof now === 'number' ? new Date(now) : now;
  const hourStr = DAMASCUS_HOUR_FORMATTER.format(date);
  const hour = Number(hourStr);
  return Number.isFinite(hour) && hour >= 15 ? 'evening' : 'morning';
}
