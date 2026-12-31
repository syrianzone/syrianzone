import { describe, expect, it } from 'vitest';
import { moveSound, playMove } from './chessSounds';

describe('chess sound cues', () => {
  it('distinguishes captures, promotions and both castles, with check taking priority', () => {
    expect(moveSound({ san: 'e4' })).toBe('move');
    expect(moveSound({ san: 'exd6', captured: 'p' })).toBe('take');
    expect(moveSound({ san: 'O-O' })).toBe('castle');
    expect(moveSound({ san: 'O-O-O' })).toBe('castle');
    expect(moveSound({ san: 'e8=Q', promotion: 'q' })).toBe('promotion');
    expect(moveSound({ san: 'Qxd5+', captured: 'p' })).toBe('check');
  });

  it('can receive events before audio is available', () => {
    expect(() => playMove({ san: 'e4', piece: 'p', to: 'e4' }, 'w')).not.toThrow();
  });
});
