import { describe, expect, it } from 'vitest';
import { groupAt } from './ParliamentChart2026';

// Two seats on the outer row (radius 178 around 200,188), one per section.
const DOTS = [
    { x: 74, y: 62, g: 'left' },
    { x: 326, y: 62, g: 'right' },
];

describe('groupAt', () => {
    it('gives the space between seats to the nearest section', () => {
        expect(groupAt(DOTS, 90, 90)).toBe('left');
        expect(groupAt(DOTS, 190, 30)).toBe('left');
        expect(groupAt(DOTS, 210, 30)).toBe('right');
    });

    it('gives no section outside the half circle', () => {
        expect(groupAt(DOTS, 200, 150)).toBeNull(); // the hole in the middle
        expect(groupAt(DOTS, 5, 5)).toBeNull(); // the corner above the arc
        expect(groupAt(DOTS, 60, 198)).toBeNull(); // below the baseline
    });

    it('gives no section when there are no seats', () => {
        expect(groupAt([], 90, 90)).toBeNull();
    });
});
