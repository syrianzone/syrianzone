import { describe, expect, it } from 'vitest';
import { BAR, OFF } from './board';
import { moveName, turnName } from './names';

describe('a move in words', () => {
  it('counts the points from the side of whoever listens', () => {
    expect(moveName({ from: 24, to: 18, die: 6 }, 0, 0)).toBe('من 24 إلى 18');
    expect(moveName({ from: 24, to: 18, die: 6 }, 1, 0)).toBe('من 1 إلى 7');
    expect(turnName([{ from: 24, to: 18, die: 6 }, { from: 18, to: 13, die: 5 }], 1)).toBe('من 24 إلى 18، من 18 إلى 13');
  });

  it('says who comes in, and who goes off', () => {
    expect(moveName({ from: BAR, to: 21, die: 4 }, 1, 0)).toBe('دخول إلى 4');
    expect(moveName({ from: 3, to: OFF, die: 3 }, 1, 0)).toBe('من 22 لبرّا');
  });
});
