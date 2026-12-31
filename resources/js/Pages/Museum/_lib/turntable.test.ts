import { describe, expect, it } from 'vitest';
import { reach, turned } from './turntable';

describe('turned', () => {
    const { corners, order } = turned([0.1, 0.3, 0.2], 0.62);
    const corner = (i: number) => corners.slice(i * 8, i * 8 + 8);

    it('stands one unit tall around the axis, at the radius of its outline', () => {
        const heights = Array.from({ length: corners.length / 8 }, (_, i) => corner(i)[1]);
        expect(Math.max(...heights)).toBeCloseTo(0.5);
        expect(Math.min(...heights)).toBeCloseTo(-0.5);
        const middle = corners.length / 8 / 2;
        const [x, , z] = corner(Math.floor(middle));
        expect(Math.hypot(x, z)).toBeCloseTo(0.3);
    });

    it('faces outwards and wears the photograph within its edges', () => {
        for (let i = 0; i < corners.length / 8; i++) {
            const [x, , z, nx, ny, nz, u, v] = corner(i);
            expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1);
            expect(x * nx + z * nz).toBeGreaterThan(0);
            expect(u).toBeGreaterThanOrEqual(0);
            expect(u).toBeLessThanOrEqual(1);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
        }
    });

    it('uses every corner it makes', () => {
        expect(Math.max(...order)).toBe(corners.length / 8 - 1);
    });
});

describe('reach', () => {
    it('turns a statue less than a relief, and neither to its unseen side', () => {
        expect(reach({ rest: 'stand' })).toBeLessThan(reach({ rest: 'hang' }));
        expect(reach({ rest: 'hang' })).toBeLessThan(Math.PI / 4);
    });
});
