import rawChecklists from '../../../data/aman-checklist.json';
import rawFirstAid from '../../../data/aman-first-aid.json';
import rawReels from '../../../data/aman-reels.json';
import rawSimulator from '../../../data/aman-simulator.json';
import type {
  AmanChecklist,
  AmanChecklistId,
  AmanFirstAidId,
  AmanFirstAidScenario,
  AmanRankTier,
  AmanReel,
  AmanReelChoice,
  AmanReelsProgress,
  AmanSavedSimulatorRun,
  AmanSimulatorAnswerRecord,
  AmanSimulatorScenario,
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

const TRACK_MAP = new Map<AmanTrackId, AmanTrackMeta>(AMAN_TRACKS.map((track) => [track.id, track]));

export function getAmanTrack(id: AmanTrackId): AmanTrackMeta {
  return TRACK_MAP.get(id) ?? AMAN_TRACKS[0];
}

export const AMAN_REELS: readonly AmanReel[] = rawReels as AmanReel[];

const REEL_MAP = new Map<string, AmanReel>(AMAN_REELS.map((reel) => [reel.id, reel]));

export function getAmanReelById(id: string): AmanReel | undefined {
  return REEL_MAP.get(id);
}

export function getAmanReelsByTrack(track: AmanTrackId | 'all' = 'all'): readonly AmanReel[] {
  if (track === 'all') return AMAN_REELS;
  return AMAN_REELS.filter((reel) => reel.track === track);
}

export const AMAN_SIMULATOR_SCENARIOS: readonly AmanSimulatorScenario[] = (
  rawSimulator as AmanSimulatorScenario[]
)
  .slice()
  .sort((a, b) => a.order - b.order);

export const AMAN_SIMULATOR_ROUND_SIZE = 8;

const SIMULATOR_MAP = new Map<string, AmanSimulatorScenario>(
  AMAN_SIMULATOR_SCENARIOS.map((scenario) => [scenario.id, scenario]),
);

export function getAmanSimulatorScenarioById(id: string): AmanSimulatorScenario | undefined {
  return SIMULATOR_MAP.get(id);
}

export const AMAN_FIRST_AID: readonly AmanFirstAidScenario[] =
  rawFirstAid as AmanFirstAidScenario[];

const FIRST_AID_MAP = new Map<AmanFirstAidId, AmanFirstAidScenario>(
  AMAN_FIRST_AID.map((item) => [item.id, item]),
);

export function getAmanFirstAidById(id: AmanFirstAidId): AmanFirstAidScenario | undefined {
  return FIRST_AID_MAP.get(id);
}

export const AMAN_CHECKLISTS: readonly AmanChecklist[] = rawChecklists as AmanChecklist[];

const CHECKLIST_MAP = new Map<AmanChecklistId, AmanChecklist>(
  AMAN_CHECKLISTS.map((checklist) => [checklist.id, checklist]),
);

export function getAmanChecklistById(id: AmanChecklistId): AmanChecklist | undefined {
  return CHECKLIST_MAP.get(id);
}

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
    subtitle: 'خطوات بسيطة بـ 3 دقائق تصنع فرقاً كبيراً في حماية واتساب والمحافظ.',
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
    `المزيد من البطاقات التوعوية: ${AMAN_SHARE_URLS.reels}`,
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
  const safeTotal = total > 0 ? total : AMAN_REELS.length;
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

export const COMFORT_MODE_KEY = 'sz-aman-comfort-v1';
const CHECKLIST_STORAGE_KEY = 'sz-aman-checklist-v1';
const SIMULATOR_STORAGE_KEY = 'sz-aman-simulator-run-v1';
const REELS_STORAGE_KEY = 'sz-aman-reels-v1';

export function readComfortMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COMFORT_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeComfortMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMFORT_MODE_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore storage quota or privacy mode errors */
  }
}

export function readChecklistState(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key === 'string' && typeof value === 'boolean') {
        out[key] = value;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function writeChecklistState(state: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function readSimulatorRun(): AmanSavedSimulatorRun | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SIMULATOR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AmanSavedSimulatorRun>;
    if (!Array.isArray(parsed.answers)) return null;

    const seenScenarios = new Set<string>();
    const validAnswers = parsed.answers.filter(
      (a): a is AmanSimulatorAnswerRecord => {
        if (
          !a ||
          typeof a.scenarioId !== 'string' ||
          !SIMULATOR_MAP.has(a.scenarioId) ||
          seenScenarios.has(a.scenarioId) ||
          typeof a.isSafe !== 'boolean' ||
          typeof a.riskImpact !== 'number'
        ) {
          return false;
        }
        seenScenarios.add(a.scenarioId);
        return true;
      },
    );

    const maxIndex = Math.max(0, AMAN_SIMULATOR_SCENARIOS.length - 1);
    const currentIndex =
      typeof parsed.currentIndex === 'number'
        ? Math.max(0, Math.min(maxIndex, Math.trunc(parsed.currentIndex)))
        : 0;
    const phase =
      parsed.phase === 'playing' || parsed.phase === 'feedback' || parsed.phase === 'results'
        ? parsed.phase
        : 'playing';

    return {
      currentIndex,
      answers: validAnswers,
      phase,
      resultSubmitted: Boolean(parsed.resultSubmitted),
    };
  } catch {
    return null;
  }
}

export function isResumableSimulatorRun(saved: AmanSavedSimulatorRun | null): boolean {
  if (!saved || saved.answers.length === 0) return false;
  if (saved.resultSubmitted || saved.phase === 'results') return false;
  if (saved.answers.length < AMAN_SIMULATOR_ROUND_SIZE) return true;
  return saved.answers.length === AMAN_SIMULATOR_ROUND_SIZE && saved.phase === 'feedback';
}

export function resolveSimulatorResumeTarget(saved: AmanSavedSimulatorRun): {
  index: number;
  phase: 'app' | 'feedback';
} {
  const maxIndex = Math.max(0, AMAN_SIMULATOR_SCENARIOS.length - 1);
  const clampedSavedIndex = Math.max(0, Math.min(maxIndex, saved.currentIndex));
  const scenarioAtSavedIndex = AMAN_SIMULATOR_SCENARIOS[clampedSavedIndex];
  const hasAnswerForSavedIndex =
    scenarioAtSavedIndex !== undefined &&
    saved.answers.some((entry) => entry.scenarioId === scenarioAtSavedIndex.id);

  if (saved.phase === 'feedback' && hasAnswerForSavedIndex) {
    return { index: clampedSavedIndex, phase: 'feedback' };
  }

  const firstUnansweredIndex = AMAN_SIMULATOR_SCENARIOS.findIndex(
    (scenario) => !saved.answers.some((entry) => entry.scenarioId === scenario.id),
  );

  if (firstUnansweredIndex >= 0) {
    return { index: firstUnansweredIndex, phase: 'app' };
  }

  return { index: maxIndex, phase: 'feedback' };
}

export function saveSimulatorRun(state: AmanSavedSimulatorRun): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIMULATOR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function clearSimulatorRun(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SIMULATOR_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function readReelsProgress(): AmanReelsProgress {
  const fallback: AmanReelsProgress = { answered: {}, activeTrack: 'all' };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(REELS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AmanReelsProgress>;
    const answered: AmanReelsProgress['answered'] = {};

    if (parsed.answered && typeof parsed.answered === 'object' && !Array.isArray(parsed.answered)) {
      for (const [id, entry] of Object.entries(parsed.answered as Record<string, unknown>)) {
        if (!REEL_MAP.has(id) || !entry || typeof entry !== 'object') continue;
        const candidate = entry as { choiceId?: unknown; isSafe?: unknown };
        if (
          (candidate.choiceId === 'a' || candidate.choiceId === 'b') &&
          typeof candidate.isSafe === 'boolean'
        ) {
          answered[id] = {
            choiceId: candidate.choiceId,
            isSafe: candidate.isSafe,
          };
        }
      }
    }

    const activeTrack: AmanTrackId | 'all' =
      parsed.activeTrack === 'all' ||
      (typeof parsed.activeTrack === 'string' && TRACK_MAP.has(parsed.activeTrack as AmanTrackId))
        ? (parsed.activeTrack as AmanTrackId | 'all')
        : 'all';

    return { answered, activeTrack };
  } catch {
    return fallback;
  }
}

export function saveReelsProgress(progress: AmanReelsProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REELS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* ignore */
  }
}

export function findSafeReelChoice(reel: AmanReel): AmanReelChoice {
  return reel.choices.find((choice) => choice.isSafe) ?? reel.choices[0];
}
