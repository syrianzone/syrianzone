import { describe, expect, it } from 'vitest';
import { rowCurve } from './lightLayer';
import { FINE } from './townLights';

describe('the rows of the light on the map', () => {
    it('follow the exact latitude within a hundredth of a 500 m cell', () => {
        const mercator = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
        const [a, b, c] = rowCurve(FINE);
        const [top, bottom] = [mercator(FINE.north), mercator(FINE.north + FINE.down)];
        for (let row = 0; row <= FINE.rows; row += 55) {
            const t = (mercator(FINE.north + (FINE.down * row) / FINE.rows) - top) / (bottom - top);
            expect(Math.abs(t * (a + t * (b + t * c)) * FINE.rows - row)).toBeLessThan(0.01);
        }
    });
});
