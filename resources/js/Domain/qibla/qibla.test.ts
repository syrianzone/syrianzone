import { describe, expect, it } from 'vitest';
import { checkAlignment, UNALIGNED } from './alignment';
import { KAABA, qiblaBearing, signedTurn } from './bearing';
import { magneticDeclination } from './declination';
import { readOrientation, smoothHeading } from './orientation';
import { qiblaRoute } from './route';

describe('Qibla direction', () => {
  it.each([
    [33.5138, 36.2765, 164.546],
    [51.5072, -0.1276, 118.987],
    [-33.8688, 151.2093, 277.500],
  ])('computes the true-north bearing from %s, %s', (lat, lng, expected) => {
    const result = qiblaBearing({ lat, lng, accuracy: 25 });
    expect(result?.degrees).toBeCloseTo(expected, 2);
    expect(result?.distanceKm).toBeGreaterThan(1000);
  });

  it('withholds indeterminate bearings and accounts for location accuracy', () => {
    expect(qiblaBearing({ ...KAABA, accuracy: 0 })).toBeNull();
    expect(qiblaBearing({ lat: -KAABA.lat, lng: KAABA.lng - 180, accuracy: 0 })).toBeNull();
    expect(qiblaBearing({ lat: 90, lng: 30, accuracy: 1 })).toBeNull();
    expect(qiblaBearing({ lat: KAABA.lat + 0.001, lng: KAABA.lng, accuracy: 50 })?.uncertainty).toBeGreaterThan(20);
    expect(qiblaBearing({ lat: KAABA.lat + 0.001, lng: KAABA.lng, accuracy: 200 })).toBeNull();
  });

  it('splits a route crossing the date line and uses a continuous viewport', () => {
    const route = qiblaRoute({ lat: 37.5, lng: -179 })!;
    expect(route.lines).toHaveLength(2);
    expect(route.lines[0].at(-1)?.[0]).toBe(-180);
    expect(route.lines[1][0][0]).toBe(180);
    expect(route.lines[1].at(-1)?.[0]).toBeCloseTo(KAABA.lng);
    expect(route.bounds?.[1][0]).toBeCloseTo(-179);
  });
});

describe('Compass readings', () => {
  const event = { alpha: 90, beta: 0, gamma: 0, absolute: false };

  it('distinguishes relative, magnetic and unverified readings', () => {
    expect(readOrientation(event, false, true, true)).toBeNull();
    expect(readOrientation(event, true, true, true)).toBeNull();
    expect(readOrientation({ ...event, absolute: true }, true, true, false)).toEqual({ kind: 'unverified' });
    expect(readOrientation({ ...event, absolute: true }, true, true, true))
      .toEqual({ kind: 'heading', degrees: 270, accuracy: null });
    expect(readOrientation({ ...event, webkitCompassHeading: 0, webkitCompassAccuracy: 5 }, false, true, false))
      .toEqual({ kind: 'heading', degrees: 0, accuracy: 5 });
    expect(readOrientation({ ...event, webkitCompassHeading: 120, webkitCompassAccuracy: 25 }, false, true, false))
      .toEqual({ kind: 'heading', degrees: 120, accuracy: 25 });
    expect(readOrientation({ ...event, webkitCompassHeading: 0, webkitCompassAccuracy: -1 }, false, true, false))
      .toEqual({ kind: 'calibration' });
    expect(readOrientation({ ...event, webkitCompassHeading: 120, webkitCompassAccuracy: 90 }, false, true, false))
      .toEqual({ kind: 'calibration' });
    expect(readOrientation({ ...event, absolute: true, beta: 60 }, true, true, true)).toEqual({ kind: 'posture' });
  });

  it('uses the shortest turn at north and holds alignment across the exit threshold', () => {
    expect(signedTurn(359, 1)).toBe(2);
    expect(signedTurn(1, 359)).toBe(-2);
    expect(smoothHeading(359, 1)).toBeCloseTo(359.7);
    const near = checkAlignment(UNALIGNED, 4, true, 0);
    expect(checkAlignment(near, 4, true, 499).aligned).toBe(false);
    const aligned = checkAlignment(near, 4, true, 500);
    expect(aligned.aligned).toBe(true);
    expect(checkAlignment(aligned, 7, true, 501).aligned).toBe(true);
    expect(checkAlignment(aligned, 9, true, 501)).toBe(UNALIGNED);
    expect(checkAlignment(aligned, 1, false, 501)).toBe(UNALIGNED);
  });

  it('matches the NOAA WMM2025 surface fixtures and rejects unsupported dates', () => {
    const epoch = new Date('2025-01-01T00:00:00Z');
    expect(magneticDeclination({ lat: 80, lng: 0 }, epoch)).toBeCloseTo(1.28, 2);
    expect(magneticDeclination({ lat: 0, lng: 120 }, epoch)).toBeCloseTo(-0.16, 2);
    expect(magneticDeclination({ lat: -80, lng: -120 }, epoch)).toBeCloseTo(68.78, 2);
    expect(magneticDeclination(KAABA, new Date('2030-01-01T00:00:00Z'))).toBeNull();
  });
});
