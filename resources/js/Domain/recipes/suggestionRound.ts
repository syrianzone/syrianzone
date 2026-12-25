import type { RecipeRandomizerResult } from './types';

/** The recipes suggested so far for one set of preferences. */
export interface SuggestionRound {
  preferences: string;
  seenIds: number[];
  /** Every recipe that fits the preferences, suggested or not. */
  matching: number;
}

export const EMPTY_ROUND: SuggestionRound = { preferences: '', seenIds: [], matching: 0 };

/** The recipes already suggested for these preferences; none once they change. */
export function seenInRound(round: SuggestionRound, preferences: string): number[] {
  return round.preferences === preferences ? round.seenIds : [];
}

/** The round after an answer. The server counts only what it has not suggested yet. */
export function nextRound(
  preferences: string,
  seenIds: number[],
  result: RecipeRandomizerResult,
): SuggestionRound {
  return {
    preferences,
    seenIds: result.recipe ? [...seenIds, result.recipe.id] : seenIds,
    matching: result.pool_count + seenIds.length,
  };
}
