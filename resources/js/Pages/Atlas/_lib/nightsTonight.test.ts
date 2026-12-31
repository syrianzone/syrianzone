import { describe, expect, it } from 'vitest';
import { currentNight, nightSky, syriaDate, windowHours } from './nightsTonight';

const DAMASCUS = [33.51, 36.29] as const;
const hourIn = (date: Date) => (date.getUTCHours() + 3 + date.getUTCMinutes() / 60) % 24;

describe('the chosen night in Syria', () => {
  it('leaves the whole night dark at new moon', () => {
    const { night, moonless, moon } = nightSky('2026-01-18', ...DAMASCUS);
    expect(moon.illuminationPct).toBeLessThanOrEqual(1);
    expect(windowHours(night!)).toBeGreaterThan(10.5);
    expect(moonless).toHaveLength(1);
    expect(windowHours(moonless[0])).toBeCloseTo(windowHours(night!), 5);
  });

  it('leaves almost no dark time at full moon', () => {
    const { moonless, moon } = nightSky('2026-01-03', ...DAMASCUS);
    expect(moon.illuminationPct).toBeGreaterThanOrEqual(98);
    expect(moonless.reduce((sum, window) => sum + windowHours(window), 0)).toBeLessThan(1);
  });

  it('opens the dark window after moonset at first quarter and before moonrise at last quarter', () => {
    const first = nightSky('2026-01-26', ...DAMASCUS);
    expect(first.moonless[0].start.getTime()).toBeGreaterThan(first.night!.start.getTime());
    expect(first.moonless.at(-1)!.end).toEqual(first.night!.end);
    expect(hourIn(first.moonless[0].start)).toBeLessThan(4);
    const last = nightSky('2026-01-10', ...DAMASCUS);
    expect(last.moonless[0].start).toEqual(last.night!.start);
    expect(last.moonless[0].end.getTime()).toBeLessThan(last.night!.end.getTime());
  });

  it('has a shorter astronomical night in June than in December', () => {
    const june = windowHours(nightSky('2026-06-21', ...DAMASCUS).night!);
    expect(june).toBeGreaterThan(5);
    expect(june).toBeLessThan(7);
    expect(windowHours(nightSky('2026-12-21', ...DAMASCUS).night!)).toBeGreaterThan(10.5);
  });

  it('still means the running night after midnight', () => {
    expect(currentNight(new Date('2026-12-23T22:30:00Z'))).toBe('2026-12-23');
    expect(currentNight(new Date('2026-12-24T05:00:00Z'))).toBe('2026-12-24');
    expect(currentNight(new Date('2026-12-24T18:00:00Z'))).toBe('2026-12-24');
  });

  it('names the date in Syria, not in UTC', () => {
    expect(syriaDate(new Date('2026-12-23T21:30:00Z'))).toBe('2026-12-24');
    expect(() => nightSky('', ...DAMASCUS)).toThrow();
  });
});
