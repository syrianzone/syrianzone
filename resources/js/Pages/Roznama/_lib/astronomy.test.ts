import { describe, expect, it } from 'vitest';
import {
  SYNODIC_MONTH_DAYS,
  formatClockHHMM,
  formatDaylightDeltaAr,
  formatDaysCountdownAr,
  formatHoursMinutesAr,
  getLunarMilestones,
  getMoonState,
  getSolarDaylightState,
  parseClockHours,
  resolveDaylightTimeline,
} from './astronomy';

const utc = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  new Date(Date.UTC(year, month - 1, day, hour, minute, 0));

const phaseDistance = (a: number, b: number) => {
  let d = (a - b) % 1;
  if (d < 0) d += 1;
  return Math.min(d, 1 - d);
};

describe('lunar ephemeris (Meeus Ch. 47/48/53)', () => {
  it('matches 2026 principal syzygies accurately', () => {
    const cases = [
      { label: 'Full Moon 2026-01-03', date: utc(2026, 1, 3, 10, 3), phase: 0.5, illum: 1, key: 'full', ar: 'بدر مكتمل' },
      { label: 'Last Quarter 2026-01-10', date: utc(2026, 1, 10, 15, 48), phase: 0.75, illum: 0.5, key: 'last-quarter', ar: 'تربيع أخير' },
      { label: 'New Moon 2026-01-18', date: utc(2026, 1, 18, 19, 52), phase: 0.0, illum: 0, key: 'new', ar: 'محاق' },
      { label: 'First Quarter 2026-01-26', date: utc(2026, 1, 26, 4, 47), phase: 0.25, illum: 0.5, key: 'first-quarter', ar: 'تربيع أول' },
    ] as const;

    for (const c of cases) {
      const s = getMoonState(c.date);
      expect(phaseDistance(s.phase, c.phase), c.label).toBeLessThan(0.01);
      expect(Math.abs(s.illumination - c.illum), c.label).toBeLessThan(0.01);
      expect(s.phaseKey, c.label).toBe(c.key);
      expect(s.phaseNameAr, c.label).toBe(c.ar);
    }
  });

  it('matches Meeus Example 48.a (1992-04-12 0h TD: k = 0.6786)', () => {
    const s = getMoonState(utc(1992, 4, 12, 0, 0));
    expect(s.illumination).toBeCloseTo(0.6786, 2);
    expect(s.isWaxing).toBe(true);
    expect(s.phaseKey).toBe('waxing-gibbous');
  });

  it('covers all 8 Arabic lunar phases and keeps optical libration bounded', () => {
    const start = utc(2026, 1, 1);
    const seen = new Set<string>();
    for (let h = 0; h < 30 * 24; h += 3) {
      const s = getMoonState(new Date(start.getTime() + h * 3_600_000));
      seen.add(s.phaseNameAr);
      expect(s.ageDays).toBeGreaterThanOrEqual(0);
      expect(s.ageDays).toBeLessThan(SYNODIC_MONTH_DAYS);
      expect(Math.abs(s.librationLonRad)).toBeLessThan(0.15);
      expect(Math.abs(s.librationLatRad)).toBeLessThan(0.15);
    }
    expect(seen.size).toBe(8);
  });

  it('locates upcoming Full Moon and New Moon within an hour of published UTC instants', () => {
    const from = utc(2026, 1, 12, 12, 0);
    const milestones = getLunarMilestones(from, 'UTC');
    const expectedNew = utc(2026, 1, 18, 19, 52).getTime();
    const expectedFull = utc(2026, 2, 1, 22, 9).getTime();

    expect(Math.abs(milestones.nextNewMoon.getTime() - expectedNew)).toBeLessThan(3_600_000);
    expect(Math.abs(milestones.nextFullMoon.getTime() - expectedFull)).toBeLessThan(3_600_000);
    expect(milestones.daysToNewMoon).toBe(6);
    expect(milestones.daysToFullMoon).toBe(20);
  });

  it('keeps an imminent Full Moon (<1h away) as today rather than skipping to next month', () => {
    // Full Moon is 2026-02-01 22:09Z; 30 minutes before, target - current < 0.002.
    const justBefore = utc(2026, 2, 1, 21, 39);
    const milestones = getLunarMilestones(justBefore, 'UTC');
    expect(milestones.nextFullMoon.getTime() - justBefore.getTime()).toBeLessThan(2 * 3_600_000);
    expect(milestones.daysToFullMoon).toBe(0);
  });

  it('computes lunar countdowns by calendar day in the active time zone rather than rounding hours', () => {
    // Full Moon is 2026-02-01 22:09 UTC = 2026-02-02 01:09 Asia/Damascus.
    // At 2026-02-01 07:00 UTC (15h before, still Feb 1 in UTC): calendar-day diff in UTC is 0 ("اليوم"), not 1.
    expect(getLunarMilestones(utc(2026, 2, 1, 7, 0), 'UTC').daysToFullMoon).toBe(0);
    // At 2026-02-01 19:00 UTC = 2026-02-01 22:00 Damascus (3h before, crosses Damascus midnight to Feb 2):
    // calendar-day diff in Damascus is 1 ("غداً"), not 0.
    expect(getLunarMilestones(utc(2026, 2, 1, 19, 0), 'Asia/Damascus').daysToFullMoon).toBe(1);
  });

  it('handles invalid dates gracefully without throwing', () => {
    const s = getMoonState(new Date(NaN));
    expect(Number.isFinite(s.phase)).toBe(true);
    expect(s.illuminationPct).toBeGreaterThanOrEqual(0);
    expect(s.illuminationPct).toBeLessThanOrEqual(100);
  });
});

describe('solar daylight and seasons (Damascus, 33.5138°N 36.2765°E)', () => {
  const DAMASCUS_LAT = 33.5138;
  const DAMASCUS_LON = 36.2765;
  const TZ = 'Asia/Damascus';

  it('computes accurate daylight durations across solstices and equinoxes', () => {
    const winter = getSolarDaylightState(utc(2026, 12, 21, 9, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);
    const spring = getSolarDaylightState(utc(2026, 3, 21, 9, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);
    const summer = getSolarDaylightState(utc(2026, 6, 21, 9, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);
    const autumn = getSolarDaylightState(utc(2026, 9, 24, 9, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);

    // Winter solstice in Damascus: ~9h 55m (~595 min)
    expect(winter.daylightMinutes).toBeGreaterThan(585);
    expect(winter.daylightMinutes).toBeLessThan(605);
    expect(winter.nightMinutes).toBeCloseTo(1440 - winter.daylightMinutes, 5);

    // Equinox in Damascus: ~12h 08m (~728 min)
    expect(spring.daylightMinutes).toBeGreaterThan(718);
    expect(spring.daylightMinutes).toBeLessThan(738);
    expect(spring.seasonKey).toBe('spring');
    expect(spring.seasonNameAr).toBe('الربيع');

    // Summer solstice in Damascus: ~14h 22m (~862 min)
    expect(summer.daylightMinutes).toBeGreaterThan(850);
    expect(summer.daylightMinutes).toBeLessThan(872);
    expect(summer.seasonKey).toBe('summer');
    expect(summer.seasonNameAr).toBe('الصيف');

    expect(autumn.seasonKey).toBe('autumn');
    expect(autumn.seasonNameAr).toBe('الخريف');
  });

  it('tracks lengthening days in spring and shortening days in autumn', () => {
    const march = getSolarDaylightState(utc(2026, 3, 21, 9, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);
    const sept = getSolarDaylightState(utc(2026, 9, 24, 9, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);
    expect(march.daylightDeltaSeconds).toBeGreaterThan(100);
    expect(sept.daylightDeltaSeconds).toBeLessThan(-100);
  });

  it('blends fetched prayer timings cleanly into the daylight timeline', () => {
    const solar = getSolarDaylightState(utc(2026, 4, 15, 11, 0), DAMASCUS_LAT, DAMASCUS_LON, TZ);
    const timings = {
      Fajr: '04:40',
      Sunrise: '06:06',
      Dhuhr: '12:35',
      Asr: '16:12',
      Maghrib: '19:05',
      Isha: '20:26',
    };

    const daytime = resolveDaylightTimeline(timings, solar, 14.0);
    expect(daytime.usesPrayerTimings).toBe(true);
    expect(daytime.isDaytime).toBe(true);
    expect(daytime.daylightMinutes).toBe((19 * 60 + 5) - (6 * 60 + 6));
    expect(daytime.skyPhaseKey).toBe('noon');
    expect(daytime.minutesUntilSunset).toBe(305);
    expect(daytime.minutesUntilSunrise).toBeNull();
    expect(daytime.daylightProgress).toBeGreaterThan(0.5);
    expect(daytime.daylightProgress).toBeLessThan(0.7);

    const dawn = resolveDaylightTimeline(timings, solar, 5.25);
    expect(dawn.isDaytime).toBe(false);
    expect(dawn.skyPhaseKey).toBe('dawn');
    expect(dawn.minutesUntilSunrise).toBe(51);

    const fallback = resolveDaylightTimeline(null, solar, 22.0);
    expect(fallback.usesPrayerTimings).toBe(false);
    expect(fallback.fajrHours).toBeNull();
    expect(fallback.isDaytime).toBe(false);
    expect(fallback.skyPhaseKey).toBe('night');
  });

  it('handles midnight sun, polar night, and cross-midnight daylight spans explicitly', () => {
    // Tromso, Norway (69.65°N, 18.96°E): midnight sun on June 21, polar night on Dec 21
    const midnightSun = getSolarDaylightState(utc(2026, 6, 21, 12, 0), 69.65, 18.96, 'Europe/Oslo');
    expect(midnightSun.polarState).toBe('midnight-sun');
    const sunTimeline = resolveDaylightTimeline(null, midnightSun, 1.5);
    expect(sunTimeline.polarState).toBe('midnight-sun');
    expect(sunTimeline.isDaytime).toBe(true);
    expect(sunTimeline.daylightMinutes).toBe(1440);
    expect(sunTimeline.nightMinutes).toBe(0);
    expect(sunTimeline.minutesUntilSunrise).toBeNull();

    const polarNight = getSolarDaylightState(utc(2026, 12, 21, 12, 0), 69.65, 18.96, 'Europe/Oslo');
    expect(polarNight.polarState).toBe('polar-night');
    const nightTimeline = resolveDaylightTimeline(null, polarNight, 12.0);
    expect(nightTimeline.polarState).toBe('polar-night');
    expect(nightTimeline.isDaytime).toBe(false);
    expect(nightTimeline.daylightMinutes).toBe(0);
    expect(nightTimeline.nightMinutes).toBe(1440);

    // Cross-midnight daylight span (e.g. sunrise 21:00, sunset 09:00 in an offset zone)
    const crossMidnight = resolveDaylightTimeline(
      { Sunrise: '21:00', Maghrib: '09:00', Dhuhr: '03:00' },
      midnightSun,
      23.0,
    );
    expect(crossMidnight.polarState).toBe('normal');
    expect(crossMidnight.isDaytime).toBe(true);
    expect(crossMidnight.daylightMinutes).toBe(720);
    expect(crossMidnight.minutesUntilSunset).toBe(600);
    expect(crossMidnight.minutesUntilSunrise).toBeNull();
  });

  it('uses the local-noon UTC offset on DST transition days so fallback solar noon does not jump by 1 hour', () => {
    // America/New_York springs forward at 2026-03-08 02:00 EST -> 03:00 EDT (UTC-5 -> UTC-4).
    const beforeSwitch = getSolarDaylightState(utc(2026, 3, 8, 5, 30), 40.7128, -74.006, 'America/New_York');
    const afterSwitch = getSolarDaylightState(utc(2026, 3, 8, 18, 0), 40.7128, -74.006, 'America/New_York');
    expect(beforeSwitch.solarNoonHours).toBeCloseTo(afterSwitch.solarNoonHours, 4);
    expect(beforeSwitch.sunriseHours).toBeCloseTo(afterSwitch.sunriseHours, 4);
    expect(beforeSwitch.sunsetHours).toBeCloseTo(afterSwitch.sunsetHours, 4);
    // Solar noon in NYC on 2026-03-08 EDT is ~13:06
    expect(beforeSwitch.solarNoonHours).toBeGreaterThan(12.9);
    expect(beforeSwitch.solarNoonHours).toBeLessThan(13.3);

    // Sunrise countdown across the spring-forward DST transition must subtract real instants, not wall hours:
    // 01:00 EST (06:00Z) to ~07:17 EDT (~11:17Z) is ~317 elapsed minutes, not ~377.
    const oneAmEst = getSolarDaylightState(utc(2026, 3, 8, 6, 0), 40.7128, -74.006, 'America/New_York');
    const springTimeline = resolveDaylightTimeline(null, oneAmEst);
    expect(springTimeline.isDaytime).toBe(false);
    expect(springTimeline.minutesUntilSunrise).toBeGreaterThan(300);
    expect(springTimeline.minutesUntilSunrise).toBeLessThan(335);

    // Fall-back DST transition (Nov 1, 2026 02:00 EDT -> 01:00 EST):
    // 00:30 EDT (04:30Z) to ~06:26 EST (~11:26Z) is ~416 elapsed minutes (includes the extra hour), not ~356.
    const fallBack = getSolarDaylightState(utc(2026, 11, 1, 4, 30), 40.7128, -74.006, 'America/New_York');
    const fallTimeline = resolveDaylightTimeline(null, fallBack);
    expect(fallTimeline.isDaytime).toBe(false);
    expect(fallTimeline.minutesUntilSunrise).toBeGreaterThan(400);
    expect(fallTimeline.minutesUntilSunrise).toBeLessThan(435);
  });
});

describe('formatters', () => {
  it('formats Arabic durations, clocks, deltas, and countdowns with Western digits', () => {
    expect(parseClockHours('05:30')).toBe(5.5);
    expect(parseClockHours('bad')).toBeNull();
    expect(formatClockHHMM(6.5)).toBe('06:30');
    expect(formatHoursMinutesAr(594)).toBe('9 س 54 د');
    expect(formatHoursMinutesAr(842)).toBe('14 س 02 د');
    expect(formatHoursMinutesAr(45)).toBe('45 د');
    expect(formatHoursMinutesAr(600)).toBe('10 س');
    expect(formatDaylightDeltaAr(4)).toBeNull();
    expect(formatDaylightDeltaAr(42)).toBe('أطول بـ 42 ث عن الأمس');
    expect(formatDaylightDeltaAr(-135)).toBe('أقصر بـ 2 د 15 ث عن الأمس');
    expect(formatDaysCountdownAr(0)).toBe('اليوم');
    expect(formatDaysCountdownAr(1)).toBe('غداً');
    expect(formatDaysCountdownAr(2)).toBe('بعد يومين');
    expect(formatDaysCountdownAr(5)).toBe('بعد 5 أيام');
    expect(formatDaysCountdownAr(14)).toBe('بعد 14 يوماً');
  });
});
