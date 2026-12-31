import { describe, expect, it } from 'vitest';
import { damascusSky } from './sky';

describe('Damascus skyline', () => {
    it('uses the time and solar elevation in Damascus regardless of the browser location', () => {
        const noon = damascusSky(new Date('2025-06-21T09:00:59Z'), 'auto');
        const midnight = damascusSky(new Date('2025-06-20T21:00:00Z'), 'auto');
        expect([noon.scene, noon.time]).toEqual(['day', '12:00']);
        expect([midnight.scene, midnight.time]).toEqual(['night', '00:00']);
    });

    it('changes the sun position for previews without changing the date or lunar phase', () => {
        const now = new Date('2025-03-22T13:48:00Z');
        const sunrise = damascusSky(now, 'dawn');
        const noon = damascusSky(now, 'day');
        const sunset = damascusSky(now, 'dusk');
        const night = damascusSky(now, 'night');
        expect(sunrise.sunX).toBeLessThan(noon.sunX);
        expect(sunset.sunX).toBeGreaterThan(noon.sunX);
        expect(noon.sunY).toBeLessThan(sunrise.sunY);
        expect(noon.sunY).toBeLessThan(sunset.sunY);
        expect(night.moon.phaseAngleRad).toEqual(noon.moon.phaseAngleRad);
        expect(night.time).toEqual(noon.time);
    });
});
