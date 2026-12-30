import { formatArabicCount } from '@/Lib/arabicCount'
import { formatNumber } from '@/Lib/number'

/** The counted nouns and measures of the transit pages. */

export const stopsText = (n: number) =>
  n === 0 ? 'لا مواقف مسجلة' : formatArabicCount(n, { one: 'موقف واحد', two: 'موقفان', few: 'مواقف', many: 'موقفاً', hundred: 'موقف' })

export const linesText = (n: number) =>
  n === 0 ? 'لا خطوط' : formatArabicCount(n, { one: 'خط واحد', two: 'خطان', few: 'خطوط', many: 'خطاً', hundred: 'خط' })

export const pointsText = (n: number) =>
  formatArabicCount(n, { one: 'نقطة واحدة', two: 'نقطتان', few: 'نقاط', many: 'نقطة', hundred: 'نقطة' })

export const ridesText = (rides: number) =>
  rides === 0 ? 'سيراً على الأقدام' : rides === 1 ? 'خط واحد مباشر' : rides === 2 ? 'تبديل واحد' : 'تبديلان'

export const fareText = (fare: number | null | undefined) => (fare ? `${formatNumber(fare)} ل.س` : null)

/** «350 م», «1.2 كم»: rounded, because the lines are hand-drawn and the walk is straight. */
export function distanceText(meters: number): string {
  if (meters >= 950) return `${formatNumber(meters / 1000, 1)} كم`
  return `${formatNumber(Math.max(10, Math.round(meters / (meters < 100 ? 10 : 50)) * (meters < 100 ? 10 : 50)))} م`
}
