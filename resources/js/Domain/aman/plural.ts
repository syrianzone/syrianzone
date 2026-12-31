import type { ArabicCountForms } from '@/Lib/arabicCount';

export { formatArabicCount } from '@/Lib/arabicCount';

export const ARABIC_COUNTS = {
  card: {
    one: 'بطاقة واحدة',
    two: 'بطاقتان',
    few: 'بطاقات',
    many: 'بطاقة',
  },
  round: {
    one: 'جولة واحدة',
    two: 'جولتان',
    few: 'جولات',
    many: 'جولة',
  },
  step: {
    one: 'خطوة واحدة',
    two: 'خطوتان',
    few: 'خطوات',
    many: 'خطوة',
  },
  minute: {
    one: 'دقيقة واحدة',
    two: 'دقيقتان',
    few: 'دقائق',
    many: 'دقيقة',
  },
  safeSituation: {
    one: 'موقف آمن واحد',
    two: 'موقفان آمنان',
    few: 'مواقف آمنة',
    many: 'موقفاً آمناً',
    hundred: 'موقف آمن',
  },
  trapSpotted: {
    one: 'حيلة مكشوفة واحدة',
    two: 'حيلتان مكشوفتان',
    few: 'حيل مكشوفة',
    many: 'حيلة مكشوفة',
  },
  flag: {
    one: 'علامة واحدة',
    two: 'علامتان',
    few: 'علامات',
    many: 'علامة',
  },
} as const satisfies Record<string, ArabicCountForms>;
