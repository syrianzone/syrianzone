import { describe, expect, it } from 'vitest';
import { LANE_POWERS, laneCardId, lanePlaces } from './trixLanes';

const placesAre = (laid: number[], place: string) =>
  LANE_POWERS.filter((power) => lanePlaces(laid)[power] === place);

describe('trix lanes', () => {
  it('opens an untouched suit at the Jack only', () => {
    expect(placesAre([], 'open')).toEqual([11]);
    expect(placesAre([], 'laid')).toEqual([]);
  });

  it('opens the card above and the card below a run', () => {
    expect(placesAre([11], 'open')).toEqual([12, 10]);
    expect(placesAre([11, 10, 12], 'open')).toEqual([13, 9]);
    expect(placesAre([11, 10, 12], 'laid')).toEqual([12, 11, 10]);
  });

  it('opens nothing past the ace or the two', () => {
    expect(placesAre([11, 12, 13, 14], 'open')).toEqual([10]);
    expect(placesAre(Array.from({ length: 13 }, (_, i) => i + 2), 'open')).toEqual([]);
  });

  it('names cards as the deck does, the ace as 1', () => {
    expect(laneCardId('H', 14)).toBe('H1');
    expect(laneCardId('S', 10)).toBe('S10');
  });
});
