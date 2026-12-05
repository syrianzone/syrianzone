import type {
  AmanChecklistId,
  AmanRankTier,
  AmanReel,
  AmanStats,
  AmanTrackId,
  AmanTrackMeta,
} from './types';

export const AMAN_TRACKS: readonly AmanTrackMeta[] = [
  {
    id: 'fintech',
    title: 'المال والمحافظ والبطاقات',
    shortTitle: 'المال والبطاقات',
    description: 'حماية شام كاش والمحافظ الرقمية والبطاقات البنكية الجديدة، وتجنّب مشاركة الشاشة وروابط الفيزا الوهمية.',
  },
  {
    id: 'post_sanctions',
    title: 'تنظيف عادات ما بعد العقوبات',
    shortTitle: 'ما بعد العقوبات',
    description: 'الانتقال الآمن من النسخ المعدّلة وتطبيقات VPN المجانية إلى المتاجر الرسمية وحساباتك الشخصية.',
  },
  {
    id: 'social',
    title: 'واتساب وفيسبوك والهندسة الاجتماعية',
    shortTitle: 'واتساب والاحتيال',
    description: 'كشف حيلة رمز الـ 6 أرقام، وانتحال الأقرباء، واستمارات المساعدات الوهمية، ومكالمات تخويف الأهل.',
  },
  {
    id: 'privacy',
    title: 'كلمات المرور والخصوصية والابتزاز',
    shortTitle: 'الخصوصية والابتزاز',
    description: 'اختيار عبارات مرور قوية وفريدة، وحماية الهاتف عند الصيانة، والتعامل الواعي مع الابتزاز الإلكتروني.',
  },
  {
    id: 'misinfo',
    title: 'الأخبار المزيّفة والذكاء الاصطناعي',
    shortTitle: 'الأخبار المزيّفة',
    description: 'تمييز المراسيم المفبركة، والمقاطع المعاد تدويرها، وسلاسل الإشاعات في مجموعات واتساب.',
  },
  {
    id: 'first_aid',
    title: 'الاستجابة السريعة بعد الاختراق',
    shortTitle: 'الاستجابة السريعة',
    description: 'ما يجب فعله في الدقائق الأولى بعد مشاركة رمز OTP أو تثبيت تطبيق مشبوه.',
  },
];

export const AMAN_TRACK_MAP = new Map<AmanTrackId, AmanTrackMeta>(
  AMAN_TRACKS.map((track) => [track.id, track]),
);

export function getAmanTrack(id: AmanTrackId): AmanTrackMeta {
  return AMAN_TRACK_MAP.get(id) ?? AMAN_TRACKS[0];
}

export const AMAN_SIMULATOR_ROUND_SIZE = 8;

/**
 * Lightweight ID indexes kept in sync with the JSON datasets by content.test.ts
 * so the Aman hub can hydrate local progress without bundling all JSON payloads.
 */
export const AMAN_REEL_IDS: readonly string[] = [
  'r01', 'r02', 'r03', 'r04', 'r05', 'r06', 'r07', 'r08', 'r09', 'r10',
  'r11', 'r12', 'r13', 'r14', 'r15', 'r16', 'r17', 'r18', 'r19', 'r20',
];

export const AMAN_CHECKLIST_IDS: readonly AmanChecklistId[] = [
  'post_sanctions_cleanup',
  'whatsapp_lockdown',
  'wallet_card_safety',
  'parents_phone_setup',
];

export const AMAN_CHECKLIST_ITEM_IDS: readonly string[] = [
  'psc_1', 'psc_2', 'psc_3', 'psc_4', 'psc_5',
  'wa_1', 'wa_2', 'wa_3', 'wa_4', 'wa_5',
  'wcs_1', 'wcs_2', 'wcs_3', 'wcs_4', 'wcs_5', 'wcs_6',
  'pps_1', 'pps_2', 'pps_3', 'pps_4', 'pps_5',
];

export const AMAN_SHARE_URLS = {
  hub: 'https://syrian.zone/aman',
  reels: 'https://syrian.zone/aman/reels',
  simulator: 'https://syrian.zone/aman/simulator',
  firstAid: 'https://syrian.zone/aman/first-aid',
  checklist: 'https://syrian.zone/aman/checklist',
  fakenews: 'https://syrian.zone/aman/fakenews',
} as const;

export function getSimulatorRank(score: number, total: number = AMAN_SIMULATOR_ROUND_SIZE): AmanRankTier {
  const safeTotal = total > 0 ? total : AMAN_SIMULATOR_ROUND_SIZE;
  const clampedScore = Math.max(0, Math.min(safeTotal, score));
  const pct = Math.round((clampedScore / safeTotal) * 100);

  if (pct >= 90) {
    return {
      id: 'digital-shield',
      title: 'درع أمان متكامل',
      subtitle: 'انتباهك عالٍ جداً؛ لم تنطلِ عليك الحيل المالية أو روابط التصيّد وحافظت على سلامة هاتفك.',
    };
  }
  if (pct >= 75) {
    return {
      id: 'sharp-protector',
      title: 'حارس رقمي فطِن',
      subtitle: 'تلتقط أغلب علامات الخطر بسهولة، وتعرف كيف تحمي محفظتك وحسابات عائلتك.',
    };
  }
  if (pct >= 50) {
    return {
      id: 'aware-user',
      title: 'مستخدم متيقّظ',
      subtitle: 'بداية ممتازة؛ مع التريّث أمام الرسائل المستعجلة والروابط الغريبة ستتجنّب كل الفخاخ.',
    };
  }
  return {
    id: 'needs-practice',
    title: 'رحلة الأمان بدأت للتو',
    subtitle: 'المحتالون يتقنون استغلال العجلة والثقة؛ جولة واحدة أخرى مع البطاقات السريعة ستمنحك مناعة أكبر.',
  };
}

export function getChecklistRank(completed: number, total: number): AmanRankTier {
  const safeTotal = total > 0 ? total : 1;
  const clamped = Math.max(0, Math.min(safeTotal, completed));
  const pct = Math.round((clamped / safeTotal) * 100);

  if (pct >= 100) {
    return {
      id: 'digital-shield',
      title: 'درع أمان مكتمل',
      subtitle: 'أنهيت جميع خطوات تحصين هاتفك وحساباتك وحافظت على أمان عائلتك.',
    };
  }
  if (pct >= 75) {
    return {
      id: 'sharp-protector',
      title: 'حماية قوية ومحصّنة',
      subtitle: 'أغلب عادات الأمان الأساسية مفعّلة على جهازك — بقي القليل للدرع الكامل.',
    };
  }
  if (pct >= 40) {
    return {
      id: 'aware-user',
      title: 'تقدّم ممتاز في التحصين',
      subtitle: 'أنشأتَ قاعدة أمان جيدة؛ أكمل بقية الخطوات لإغلاق الثغرات اليومية.',
    };
  }
  return {
    id: 'needs-practice',
    title: 'بداية فحص الأمان',
    subtitle: 'خطوات بسيطة في 3 دقائق تصنع فرقاً كبيراً في حماية واتساب والمحافظ.',
  };
}

export function getItemTrapPercentage(
  stats: AmanStats | null | undefined,
  itemId: string,
): number | null {
  const entry = stats?.items?.[itemId];
  if (!entry) return null;
  const safeCount = Math.max(0, Number(entry.safe) || 0);
  const trappedCount = Math.max(0, Number(entry.trapped) || 0);
  const total = safeCount + trappedCount;
  if (total === 0) return null;
  return Math.round((trappedCount / total) * 100);
}

export function buildReelFamilyShareText(reel: AmanReel): string {
  return [
    `تنبيه من مركز «أمان» — ${reel.hookTitle}`,
    reel.familyShareText,
    `القاعدة الذهبية: ${reel.goldenRule}`,
    `المزيد من البطاقات التوعوية: ${AMAN_SHARE_URLS.reels}?reel=${reel.id}`,
  ].join('\n');
}

export function buildSimulatorShareText(
  score: number,
  total: number = AMAN_SIMULATOR_ROUND_SIZE,
): string {
  const safeTotal = total > 0 ? total : AMAN_SIMULATOR_ROUND_SIZE;
  const clampedScore = Math.max(0, Math.min(safeTotal, score));
  const rank = getSimulatorRank(clampedScore, safeTotal);
  const pct = Math.round((clampedScore / safeTotal) * 100);

  return [
    'محاكي الأمان الرقمي السوري | مركز أمان',
    `النتيجة: ${clampedScore}/${safeTotal} (${pct}%) — ${rank.title}`,
    `اختبر جاهزيتك أمام حيل اليوم: ${AMAN_SHARE_URLS.simulator}`,
  ].join('\n');
}

export function buildReelsScoreShareText(
  score: number,
  total: number,
  trackLabel?: string,
): string {
  const safeTotal = total > 0 ? total : AMAN_REEL_IDS.length;
  const clampedScore = Math.max(0, Math.min(safeTotal, score));
  const rank = getSimulatorRank(clampedScore, safeTotal);
  const pct = Math.round((clampedScore / safeTotal) * 100);
  const heading = trackLabel
    ? `ريلز الأمان (${trackLabel}) | مركز أمان`
    : 'ريلز الأمان | مركز أمان';

  return [
    heading,
    `النتيجة: ${clampedScore}/${safeTotal} (${pct}%) — ${rank.title}`,
    `اختبر وعيك أمام حيل الاحتيال في سوريا: ${AMAN_SHARE_URLS.reels}`,
  ].join('\n');
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
