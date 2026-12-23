import { describe, expect, it } from 'vitest';
import { moonLitPath } from './LunarPhaseDial';
import { solarElevationNorm } from './DaylightHorizonBar';

describe('LunarPhaseDial terminator geometry', () => {
  it('omits lit path at New Moon and draws a full disc at Full Moon', () => {
    expect(moonLitPath(110, 110, 71, 0)).toBeNull();
    const full = moonLitPath(110, 110, 71, Math.PI);
    expect(full).toContain('0 1 1');
  });

  it('uses the right limb when waxing and the left limb when waning', () => {
    const waxCrescent = moonLitPath(110, 110, 71, Math.PI / 4);
    expect(waxCrescent).toMatch(/A 71\.00 71\.00 0 0 1 110 181\.00 A [0-9.]+ 71\.00 0 0 0 110 39\.00 Z$/);

    const waxGibbous = moonLitPath(110, 110, 71, (3 * Math.PI) / 4);
    expect(waxGibbous).toMatch(/A 71\.00 71\.00 0 0 1 110 181\.00 A [0-9.]+ 71\.00 0 0 1 110 39\.00 Z$/);

    const wanGibbous = moonLitPath(110, 110, 71, (5 * Math.PI) / 4);
    expect(wanGibbous).toMatch(/A 71\.00 71\.00 0 0 0 110 181\.00 A [0-9.]+ 71\.00 0 0 0 110 39\.00 Z$/);

    const wanCrescent = moonLitPath(110, 110, 71, (7 * Math.PI) / 4);
    expect(wanCrescent).toMatch(/A 71\.00 71\.00 0 0 0 110 181\.00 A [0-9.]+ 71\.00 0 0 1 110 39\.00 Z$/);
  });
});

describe('DaylightHorizonBar solar elevation curve', () => {
  it('crosses zero at Sunrise and Maghrib, peaks at +1 at solar noon, and dips below 0 at night', () => {
    const sunrise = 7.5;
    const sunset = 17.5;
    const noon = 12.5;

    expect(solarElevationNorm(sunrise, sunrise, sunset)).toBeCloseTo(0, 6);
    expect(solarElevationNorm(sunset, sunrise, sunset)).toBeCloseTo(0, 6);
    expect(solarElevationNorm(noon, sunrise, sunset)).toBeCloseTo(1, 6);
    expect(solarElevationNorm(0.5, sunrise, sunset)).toBeCloseTo(-1, 6);
    expect(solarElevationNorm(10, sunrise, sunset)).toBeGreaterThan(0);
    expect(solarElevationNorm(21, sunrise, sunset)).toBeLessThan(0);

    // Polar days stay strictly above zero; polar nights strictly below zero
    expect(solarElevationNorm(0, 0, 0, 'midnight-sun', 12)).toBeGreaterThan(0);
    expect(solarElevationNorm(12, 0, 0, 'polar-night', 12)).toBeLessThan(0);

    // Cross-midnight daylight (21:00 -> 09:00) is positive at 00:00 and crosses zero at 21:00 and 09:00
    expect(solarElevationNorm(21, 21, 9)).toBeCloseTo(0, 6);
    expect(solarElevationNorm(9, 21, 9)).toBeCloseTo(0, 6);
    expect(solarElevationNorm(3, 21, 9)).toBeCloseTo(1, 6);
    expect(solarElevationNorm(15, 21, 9)).toBeCloseTo(-1, 6);
  });
});
