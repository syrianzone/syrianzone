import { describe, expect, it } from 'vitest';
import { COMPARE_LIMIT, highestOf, parseCompared, toggleCompared } from './compare';

describe('the compare tray', () => {
  it('adds and removes units, three at most', () => {
    expect(toggleCompared([], 'gov:aleppo')).toEqual(['gov:aleppo']);
    expect(toggleCompared(['gov:aleppo', 'gov:homs'], 'gov:aleppo')).toEqual(['gov:homs']);
    const full = ['gov:aleppo', 'gov:homs', 'gov:hama'];
    expect(full).toHaveLength(COMPARE_LIMIT);
    expect(toggleCompared(full, 'gov:idlib')).toEqual(full);
  });

  it('reads the address back without unknown, repeated or extra units', () => {
    const known = (id: string) => id !== 'gov:atlantis';
    expect(parseCompared('gov:aleppo,gov:atlantis,gov:aleppo,dist:hama/masyaf,gov:homs,gov:idlib', known)).toEqual(['gov:aleppo', 'dist:hama/masyaf', 'gov:homs']);
    expect(parseCompared(null, known)).toEqual([]);
  });

  it('marks a row\'s highest value only when it is one unit\'s', () => {
    expect(highestOf([3, 9, 5])).toBe(1);
    expect(highestOf([9, undefined, 9])).toBeNull();
    expect(highestOf([4, undefined])).toBeNull();
  });
});
