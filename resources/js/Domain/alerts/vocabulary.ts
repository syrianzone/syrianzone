import type { StatusTone } from '@/Components/brand/StatusBadge';
import type { AlertCategory, AlertLifecycleStatus, AlertSeverity } from './types';

export interface SeverityMeta {
  key: AlertSeverity;
  label: string;
  shortLabel: string;
  capLevelHint: string;
  tone: StatusTone;
  /** Semantic Tailwind token classes for banner/card surfaces across all 14 themes. */
  bannerClass: string;
  accentBorderClass: string;
  iconClass: string;
  /** Data-driven CAP severity colors for MapLibre polygon fill/stroke (not UI chrome). */
  mapFill: string;
  mapStroke: string;
  rank: number;
}

export const SEVERITY_META: Record<AlertSeverity, SeverityMeta> = {
  Extreme: {
    key: 'Extreme',
    label: 'بالغ الخطورة',
    shortLabel: 'خطر بالغ',
    capLevelHint: 'مستوى أحمر',
    tone: 'late',
    bannerClass: 'border-destructive/50 bg-destructive/10 text-foreground',
    accentBorderClass: 'border-s-destructive',
    iconClass: 'text-destructive',
    mapFill: '#dc2626',
    mapStroke: '#991b1b',
    rank: 4,
  },
  Severe: {
    key: 'Severe',
    label: 'شديد الخطورة',
    shortLabel: 'خطر شديد',
    capLevelHint: 'مستوى برتقالي',
    tone: 'late',
    bannerClass: 'border-destructive/40 bg-destructive/10 text-foreground',
    accentBorderClass: 'border-s-destructive',
    iconClass: 'text-destructive',
    mapFill: '#ea580c',
    mapStroke: '#9a3412',
    rank: 3,
  },
  Moderate: {
    key: 'Moderate',
    label: 'متوسط الخطورة',
    shortLabel: 'خطر متوسط',
    capLevelHint: 'مستوى أصفر',
    tone: 'warning',
    bannerClass: 'border-warning/50 bg-warning/15 text-foreground',
    accentBorderClass: 'border-s-warning',
    iconClass: 'text-warning',
    mapFill: '#d97706',
    mapStroke: '#92400e',
    rank: 2,
  },
  Minor: {
    key: 'Minor',
    label: 'طفيف',
    shortLabel: 'تنبيه طفيف',
    capLevelHint: 'مستوى أزرق',
    tone: 'progress',
    bannerClass: 'border-info/40 bg-info/15 text-foreground',
    accentBorderClass: 'border-s-info',
    iconClass: 'text-info',
    mapFill: '#0284c7',
    mapStroke: '#075985',
    rank: 1,
  },
  Unknown: {
    key: 'Unknown',
    label: 'غير محدد',
    shortLabel: 'تنبيه رسمي',
    capLevelHint: 'تنبيه عام',
    tone: 'pending',
    bannerClass: 'border-border bg-muted/40 text-foreground',
    accentBorderClass: 'border-s-muted-foreground',
    iconClass: 'text-muted-foreground',
    mapFill: '#64748b',
    mapStroke: '#334155',
    rank: 0,
  },
};

export const SEVERITY_OPTIONS: readonly SeverityMeta[] = [
  SEVERITY_META.Extreme,
  SEVERITY_META.Severe,
  SEVERITY_META.Moderate,
  SEVERITY_META.Minor,
];

export function severityMeta(severity: string | null | undefined): SeverityMeta {
  if (severity && severity in SEVERITY_META) {
    return SEVERITY_META[severity as AlertSeverity];
  }
  return SEVERITY_META.Unknown;
}

export interface LifecycleMeta {
  key: AlertLifecycleStatus;
  label: string;
  tone: StatusTone;
}

export const LIFECYCLE_META: Record<AlertLifecycleStatus, LifecycleMeta> = {
  active: { key: 'active', label: 'سارٍ الآن', tone: 'late' },
  upcoming: { key: 'upcoming', label: 'قادم', tone: 'warning' },
  expired: { key: 'expired', label: 'منتهٍ', tone: 'pending' },
  cancelled: { key: 'cancelled', label: 'ملغى', tone: 'pending' },
  superseded: { key: 'superseded', label: 'محدّث بنسخة أحدث', tone: 'progress' },
};

export function lifecycleMeta(status: string | null | undefined): LifecycleMeta {
  if (status && status in LIFECYCLE_META) {
    return LIFECYCLE_META[status as AlertLifecycleStatus];
  }
  return LIFECYCLE_META.expired;
}

export const CATEGORY_LABELS: Record<AlertCategory, string> = {
  Met: 'أحوال جوية وبحرية',
  Geo: 'جيولوجي وزلازل',
  Infra: 'بنى تحتية ومياه وسدود',
  CBRNE: 'مخلفات حرب ومواد خطرة',
  Fire: 'حرائق',
  Safety: 'سلامة عامة',
  Security: 'أمني',
  Rescue: 'إنقاذ وإغاثة',
  Health: 'صحة عامة',
  Env: 'بيئي وتلوث',
  Transport: 'نقل وطرق',
  Other: 'تنبيهات أخرى',
};

export const CATEGORY_OPTIONS: ReadonlyArray<{ value: AlertCategory; label: string }> = (
  Object.entries(CATEGORY_LABELS) as Array<[AlertCategory, string]>
).map(([value, label]) => ({ value, label }));

export function categoryLabel(category: string | null | undefined): string {
  if (category && category in CATEGORY_LABELS) {
    return CATEGORY_LABELS[category as AlertCategory];
  }
  return CATEGORY_LABELS.Other;
}

export const URGENCY_LABELS: Record<string, string> = {
  Immediate: 'فوري — استجابة الآن',
  Expected: 'متوقع خلال ساعة',
  Future: 'محتمل قريباً',
  Past: 'منقضٍ',
  Unknown: 'غير محدد',
};

export function urgencyLabel(urgency: string | null | undefined): string {
  return (urgency && URGENCY_LABELS[urgency]) || URGENCY_LABELS.Unknown;
}

export const CERTAINTY_LABELS: Record<string, string> = {
  Observed: 'مرصود ومؤكّد',
  Likely: 'مرجّح بدرجة عالية',
  Possible: 'محتمل',
  Unlikely: 'غير مرجّح',
  Unknown: 'غير محدد',
};

export function certaintyLabel(certainty: string | null | undefined): string {
  return (certainty && CERTAINTY_LABELS[certainty]) || CERTAINTY_LABELS.Unknown;
}

export const MSG_TYPE_LABELS: Record<string, string> = {
  Alert: 'إصدار أولي',
  Update: 'تحديث للتحذير',
  Cancel: 'إلغاء التحذير',
};

export function msgTypeLabel(msgType: string | null | undefined): string {
  return (msgType && MSG_TYPE_LABELS[msgType]) || 'إشعار رسمي';
}

/**
 * Split multi-line official ClimWeb Arabic descriptions / instructions cleanly
 * into individual bullet lines, stripping decorative emoji/dash prefixes.
 */
export function parseOfficialLines(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^(?:🔹|🔸|▪️|▪|▫️|•|●|◆|◇|⚠️|⚠|[-–—*]+)\s*/u, '')
        .trim(),
    )
    .filter((line) => line.length > 0);
}

/** Allow only http(s) URLs from external feeds before putting them in an anchor href. */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function isCurrentLifecycle(status: string): boolean {
  return status === 'active' || status === 'upcoming';
}
