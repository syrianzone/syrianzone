import type {
  MealPlanEntryType,
  MealPlanPresetType,
  RecipeCitySummary,
  RecipeDifficulty,
  RecipeIngredientItem,
  RecipeListStatus,
  RecipeReportStatus,
  RecipeReportType,
  RecipeStatus,
  RecipeTimeEntry,
} from './types';

export const RECIPE_DIFFICULTIES: readonly RecipeDifficulty[] = [
  'سهلة جداً',
  'سهلة',
  'متوسطة',
  'صعبة',
  'صعبة جداً',
] as const;

export interface ToneMeta {
  label: string;
  variant: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'info' | 'saffron';
  toneClass: string;
}

export const DIFFICULTY_META: Record<RecipeDifficulty, ToneMeta> = {
  'سهلة جداً': {
    label: 'سهلة جداً',
    variant: 'success',
    toneClass: 'border-success/30 bg-success/10 text-success',
  },
  'سهلة': {
    label: 'سهلة',
    variant: 'info',
    toneClass: 'border-info/30 bg-info/10 text-info',
  },
  'متوسطة': {
    label: 'متوسطة',
    variant: 'saffron',
    toneClass: 'border-sz-node/30 bg-sz-node-soft text-sz-node-ink',
  },
  'صعبة': {
    label: 'صعبة',
    variant: 'warning',
    toneClass: 'border-warning/30 bg-warning/10 text-warning',
  },
  'صعبة جداً': {
    label: 'صعبة جداً',
    variant: 'destructive',
    toneClass: 'border-destructive/30 bg-destructive/10 text-destructive',
  },
};

export const RECIPE_STATUS_META: Record<RecipeStatus, ToneMeta> = {
  draft: {
    label: 'مسودة',
    variant: 'outline',
    toneClass: 'border-border bg-muted text-muted-foreground',
  },
  pending: {
    label: 'قيد المراجعة',
    variant: 'warning',
    toneClass: 'border-warning/30 bg-warning/10 text-warning',
  },
  approved: {
    label: 'منشورة',
    variant: 'success',
    toneClass: 'border-success/30 bg-success/10 text-success',
  },
  rejected: {
    label: 'مرفوضة',
    variant: 'destructive',
    toneClass: 'border-destructive/30 bg-destructive/10 text-destructive',
  },
  unpublished: {
    label: 'غير منشورة',
    variant: 'secondary',
    toneClass: 'border-border bg-secondary text-secondary-foreground',
  },
};

export const REPORT_TYPE_LABELS: Record<RecipeReportType, string> = {
  content_issue: 'مشكلة في المحتوى',
  feedback: 'ملاحظة أو اقتراح',
};

export const REPORT_STATUS_META: Record<RecipeReportStatus, ToneMeta> = {
  pending: {
    label: 'قيد المراجعة',
    variant: 'warning',
    toneClass: 'border-warning/30 bg-warning/10 text-warning',
  },
  fixed: {
    label: 'تمت المعالجة',
    variant: 'success',
    toneClass: 'border-success/30 bg-success/10 text-success',
  },
  rejected: {
    label: 'مرفوض',
    variant: 'destructive',
    toneClass: 'border-destructive/30 bg-destructive/10 text-destructive',
  },
};

export const LIST_STATUS_META: Record<RecipeListStatus, ToneMeta> = {
  draft: {
    label: 'خاصة',
    variant: 'outline',
    toneClass: 'border-border bg-muted text-muted-foreground',
  },
  review: {
    label: 'بانتظار الموافقة',
    variant: 'warning',
    toneClass: 'border-warning/30 bg-warning/10 text-warning',
  },
  approved: {
    label: 'منشورة',
    variant: 'success',
    toneClass: 'border-success/30 bg-success/10 text-success',
  },
  rejected: {
    label: 'مرفوضة',
    variant: 'destructive',
    toneClass: 'border-destructive/30 bg-destructive/10 text-destructive',
  },
};

export const MEAL_TYPE_LABELS: Record<MealPlanEntryType, string> = {
  breakfast: 'فطور',
  lunch: 'غداء',
  dinner: 'عشاء',
  suhoor: 'سحور',
  iftar: 'إفطار',
  main: 'وجبة رئيسية',
  dessert: 'حلويات',
  snack: 'وجبة خفيفة',
};

export const PRESET_TYPE_LABELS: Record<MealPlanPresetType, string> = {
  ramadan: 'رمضاني',
  custom: 'مخصص',
};

const EASTERN_ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/** Convert Arabic-Indic and Eastern Persian numerals to Western ASCII digits (0-9). */
export function toWesternDigits(value: string | number): string {
  return String(value).replace(/[٠-٩۰-۹]/g, (ch) => {
    const arIdx = EASTERN_ARABIC_DIGITS.indexOf(ch);
    if (arIdx !== -1) return String(arIdx);
    const faIdx = PERSIAN_DIGITS.indexOf(ch);
    return faIdx !== -1 ? String(faIdx) : ch;
  });
}

/** Format `time_needed` pairs into a compact Arabic summary with Western digits. */
export function formatTimeNeeded(entries: readonly RecipeTimeEntry[] | null | undefined): string {
  if (!entries || entries.length === 0) return '';
  const cleaned = entries
    .map((entry) => ({
      label: entry.label?.trim() ?? '',
      value: toWesternDigits(entry.value?.trim() ?? ''),
    }))
    .filter((entry) => entry.value !== '');

  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0].value;
  return cleaned
    .map((entry) => (entry.label ? `${entry.label}: ${entry.value}` : entry.value))
    .join(' · ');
}

/** Format a single ingredient row into natural Arabic phrasing with Western digits. */
export function formatIngredientLine(
  item: Pick<RecipeIngredientItem, 'name' | 'amount' | 'unit' | 'descriptor'>,
): string {
  const parts = [
    item.amount ? toWesternDigits(item.amount.trim()) : '',
    item.unit ? item.unit.trim() : '',
    item.name.trim(),
    item.descriptor ? `(${item.descriptor.trim()})` : '',
  ].filter(Boolean);

  return parts.join(' ');
}

/** True when a city represents a real Syrian city/region rather than the generic placeholder. */
export function isDisplayableCity(city: RecipeCitySummary | null | undefined): boolean {
  if (!city) return false;
  if (city.slug === 'general' || city.name.trim() === 'غير محدد') return false;
  return true;
}

/** Format a count of recipes using proper Arabic plurals and Western digits. */
export function formatRecipeCount(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return 'لا توجد وصفات';
  if (n === 1) return 'وصفة واحدة';
  if (n === 2) return 'وصفتان';

  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) {
    return `${toWesternDigits(n)} وصفات`;
  }

  return `${toWesternDigits(n)} وصفة`;
}

export function getDifficultyMeta(difficulty: string): ToneMeta {
  return (
    DIFFICULTY_META[difficulty as RecipeDifficulty] ?? {
      label: difficulty || 'متوسطة',
      variant: 'secondary',
      toneClass: 'border-border bg-secondary text-secondary-foreground',
    }
  );
}
