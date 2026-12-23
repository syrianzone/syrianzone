import { describe, expect, it } from 'vitest';
import { bannedTermsIn, fillNightsCopy, nightsCopy } from './nightsCopy';

describe('night-lights reader copy', () => {
  it('never uses the power-grid, radiation or cell metaphors in reader strings', () => {
    const problems: string[] = [];
    for (const [key, value] of Object.entries(nightsCopy)) {
      for (const term of bannedTermsIn(value)) problems.push(`${key}: ${term}`);
    }
    expect(problems).toEqual([]);
  });

  it('has a non-empty string for every key', () => {
    for (const [key, value] of Object.entries(nightsCopy)) {
      expect(value.trim().length, key).toBeGreaterThan(0);
    }
  });

  it('fills placeholders and leaves unknown ones alone silently out of the template', () => {
    expect(fillNightsCopy(nightsCopy.compareSample, { from: '2012', to: '2026' })).toBe('قارن 2012 بـ2026');
    expect(fillNightsCopy('{known} و{missing}', { known: 'قيمة' })).toBe('قيمة و');
  });
});
