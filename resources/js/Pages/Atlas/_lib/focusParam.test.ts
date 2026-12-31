import { describe, expect, it } from 'vitest';
import { focusFromParam, focusParam } from './focusParam';

describe('the focused governorate in an atlas link', () => {
  const homs = { governorate_id: 'homs' };

  it('reopens what was on screen', () => {
    for (const [focused, selectedId, unit] of [
      ['homs', 'gov:homs', homs],
      ['aleppo', null, undefined],
      [null, 'gov:homs', homs], // picked Homs, then «كل سوريا»
      [null, null, undefined],
    ] as const) {
      expect(focusFromParam(focusParam(focused, selectedId), unit)).toBe(focused);
    }
  });

  it('still focuses the unit of a link that has no usable f', () => {
    expect(focusFromParam(null, homs)).toBe('homs');
    expect(focusFromParam('nowhere', homs)).toBe('homs');
  });
});
