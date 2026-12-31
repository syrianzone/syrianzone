import { describe, expect, it } from 'vitest';
import { STEPS, placeOf, streakText } from './place';

describe('the place in the gathering', () => {
  it('starts at the door and moves up with the first win', () => {
    expect(placeOf(0)).toEqual({ name: 'على الباب', step: 0, progress: 0 });
    expect(placeOf(1)).toEqual({ name: 'طرف القعدة', step: 1, progress: 0 });
  });

  it('shows how far the next place is', () => {
    expect(placeOf(3)).toMatchObject({ step: 1, progress: 0.5 });
    expect(placeOf(11).progress).toBeCloseTo(6 / 7);
  });

  it('ends at the head of the table, whatever comes after', () => {
    expect(placeOf(50)).toEqual({ name: 'راس الطاولة', step: STEPS, progress: 0 });
    expect(placeOf(900)).toEqual(placeOf(50));
  });
});

describe('wins in a row', () => {
  it('are worth a word from the second one on', () => {
    expect([0, 1, 2, 3, 11].map(streakText)).toEqual([null, null, 'فوز مرتين ورا بعض', 'فوز 3 مرات ورا بعض', 'فوز 11 مرة ورا بعض']);
  });
});
