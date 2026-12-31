import { describe, expect, it } from 'vitest';
import { EMPTY_ROUND, nextRound, seenInRound } from './suggestionRound';
import type { RecipeDetail, RecipeRandomizerResult } from './types';

/** What the server answers: `pool_count` is what is left to suggest, this recipe included. */
const answer = (left: number, id?: number): RecipeRandomizerResult => ({
  pool_count: left,
  recipe: id === undefined ? null : ({ id } as RecipeDetail),
});

describe('a round of recipe suggestions', () => {
  it('keeps one total while the recipes left run down', () => {
    const first = nextRound('حلب', [], answer(3, 7));
    const second = nextRound('حلب', first.seenIds, answer(2, 9));

    expect(first).toEqual({ preferences: 'حلب', seenIds: [7], matching: 3 });
    expect(second).toEqual({ preferences: 'حلب', seenIds: [7, 9], matching: 3 });
  });

  it('tells "you have seen them all" from "nothing matches"', () => {
    expect(nextRound('حلب', [7, 9], answer(0)).matching).toBe(2);
    expect(nextRound('حلب', [], answer(0)).matching).toBe(0);
  });

  it('starts over when the preferences change', () => {
    const round = nextRound('حلب', [], answer(3, 7));

    expect(seenInRound(round, 'حلب')).toEqual([7]);
    expect(seenInRound(round, 'حمص')).toEqual([]);
    expect(seenInRound(EMPTY_ROUND, 'حلب')).toEqual([]);
  });
});
