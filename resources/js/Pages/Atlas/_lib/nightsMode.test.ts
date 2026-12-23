import { describe, expect, it } from 'vitest';
import { NIGHTS_MODES, nightsModeOf, nightsModeView } from './nightsMode';

describe('night-lights stage modes', () => {
  it('maps each selection view onto one of three layers', () => {
    expect(nightsModeOf('single')).toBe('light');
    expect(nightsModeOf('swipe')).toBe('change');
    expect(nightsModeOf('change')).toBe('change');
    expect(nightsModeOf('recurrence')).toBe('recurrence');
    expect(NIGHTS_MODES).toEqual(['light', 'change', 'recurrence']);
  });

  it('opens each mode on its default view', () => {
    expect(nightsModeView('light')).toBe('single');
    expect(nightsModeView('change')).toBe('change');
    expect(nightsModeView('recurrence')).toBe('recurrence');
  });
});
