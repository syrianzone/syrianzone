import { expect, it } from 'vitest';
import { NIGHTS_MODES, nightsModeOf } from './nightsMode';

it('puts every selection view under one of the two lights tabs', () => {
  expect(NIGHTS_MODES).toEqual(['sky', 'light', 'change', 'returned']);
  expect(nightsModeOf('single')).toBe('light');
  expect(nightsModeOf('recurrence')).toBe('light');
  expect(nightsModeOf('swipe')).toBe('change');
  expect(nightsModeOf('change')).toBe('change');
});
