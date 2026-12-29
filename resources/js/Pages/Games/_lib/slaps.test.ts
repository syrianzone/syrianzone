import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import { slapsFeared, slapsTrump } from './slaps';

const card = (suit: Suit, rank: number): Card => ({ id: `${suit}${rank}`, suit, rank, faceUp: true });

describe('slapped cards', () => {
  it('cut another suit, or end the hand', () => {
    expect(slapsTrump('S', 'H', 3)(card('S', 2))).toBe(true);
    expect(slapsTrump('S', 'S', 3)(card('S', 1))).toBe(false);
    expect(slapsTrump('S', 'H', 3)(card('H', 1))).toBe(false);
    expect(slapsTrump('S', 'H', 12)(card('H', 4))).toBe(true);
  });

  it('are the ones nobody wants in تركس', () => {
    expect(slapsFeared('queens')(card('D', 12))).toBe(true);
    expect(slapsFeared('kingOfHearts')(card('H', 13))).toBe(true);
    expect(slapsFeared('kingOfHearts')(card('S', 13))).toBe(false);
    expect(slapsFeared('diamonds')(card('D', 12))).toBe(false);
    expect(slapsFeared('complex')(card('S', 12)) && slapsFeared('complex')(card('H', 13))).toBe(true);
    expect(slapsFeared('complex')(card('D', 5))).toBe(false);
  });
});
