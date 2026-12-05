import type { RecipeDifficulty } from './types';

export type CityRarityTier = 'rare' | 'uncommon' | 'common' | 'abundant';

export interface CityRarityTone {
  tier: CityRarityTier;
  label: string;
  badgeClass: string;
  borderClass: string;
}

/**
 * Token-only visual cue reflecting how rich a Syrian city's recipe collection is.
 * Never returns literal colors so all 14 Al-Madar themes remain consistent.
 */
export function cityRarityTone(recipesCount: number): CityRarityTone {
  if (recipesCount <= 3) {
    return {
      tier: 'rare',
      label: 'نادرة',
      badgeClass: 'border-warning/30 bg-warning/10 text-warning',
      borderClass: 'border-warning/30',
    };
  }

  if (recipesCount <= 12) {
    return {
      tier: 'uncommon',
      label: 'متنامية',
      badgeClass: 'border-info/30 bg-info/10 text-info',
      borderClass: 'border-info/30',
    };
  }

  if (recipesCount <= 30) {
    return {
      tier: 'common',
      label: 'غنية',
      badgeClass: 'border-primary/30 bg-primary/10 text-primary',
      borderClass: 'border-primary/30',
    };
  }

  return {
    tier: 'abundant',
    label: 'زاخرة',
    badgeClass: 'border-success/30 bg-success/10 text-success',
    borderClass: 'border-success/30',
  };
}

const DIFFICULTY_WEIGHTS: Record<RecipeDifficulty, number> = {
  'سهلة جداً': 1,
  'سهلة': 2,
  'متوسطة': 3,
  'صعبة': 4,
  'صعبة جداً': 5,
};

/** Numeric difficulty weight (1..5) for sorting and visual meters. */
export function recipeDifficultyWeight(difficulty: string): number {
  return DIFFICULTY_WEIGHTS[difficulty as RecipeDifficulty] ?? 3;
}
