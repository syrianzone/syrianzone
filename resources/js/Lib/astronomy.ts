/**
 * Dependency-free lunar and solar ephemeris, shared by Roznama and the atlas night sky.
 *
 * Reference: Jean Meeus, "Astronomical Algorithms", 2nd ed.
 *   - Chapter 25: Low-precision solar coordinates
 *   - Chapter 12 / 28: Sidereal time & Equation of Time
 *   - Chapter 47: Moon position (truncated ELP-2000/82 series, tables 47.A/47.B)
 *   - Chapter 48: Illuminated fraction of the Moon's disk
 *   - Chapter 53: Optical libration of the Moon
 *
 * Adapted cleanly to strict TypeScript from the companion
 * `kde-moonphase-wallpaper` astronomical engine and extended with Syrian
 * daylight length, daily daylight delta, and sky-phase helpers.
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const MS_PER_DAY = 86_400_000;
const J2000_JD = 2451545.0;
const J2000_MS = 946_728_000_000; // 2000-01-01T12:00:00Z
const OBLIQUITY_DEG = 23.4392911;

export const SYNODIC_MONTH_DAYS = 29.530588853;

/** Meeus table 47.A: D, M, M', F, sum_l (1e-6 deg), sum_r (1e-3 km). */
const MOON_LR_TERMS: readonly (readonly [number, number, number, number, number, number])[] = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322],
  [2, -2, 0, 0, 2236, -9884],
  [0, 1, 2, 0, -2120, 5751],
  [0, 2, 0, 0, -2069, 0],
  [2, -2, -1, 0, 2048, -4950],
  [2, 0, 1, -2, -1773, 4130],
  [2, 0, 0, 2, -1595, 0],
  [4, -1, -1, 0, 1215, -3958],
  [0, 0, 2, 2, -1110, 0],
  [3, 0, -1, 0, -892, 3258],
  [2, 1, 1, 0, -810, 2616],
  [4, -1, -2, 0, 759, -1897],
  [0, 2, -1, 0, -713, -2117],
  [2, 2, -1, 0, -700, 2354],
  [2, 1, -2, 0, 691, 0],
  [2, -1, 0, -2, 596, 0],
  [4, 0, 1, 0, 549, -1423],
  [0, 0, 4, 0, 537, -1117],
  [4, -1, 0, 0, 520, -1571],
  [1, 0, -2, 0, -487, -1739],
  [2, 1, 0, -2, -399, 0],
  [0, 0, 2, -2, -381, -4421],
  [1, 1, 1, 0, 351, 0],
  [3, 0, -2, 0, -340, 0],
  [4, 0, -3, 0, 330, 0],
  [2, -1, 2, 0, 327, 0],
  [0, 2, 1, 0, -323, 1165],
  [1, 1, -1, 0, 299, 0],
  [2, 0, 3, 0, 294, 0],
  [2, 0, -1, -2, 0, 8752],
];

/** Meeus table 47.B: D, M, M', F, sum_b (1e-6 deg). */
const MOON_B_TERMS: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
  [0, 1, -1, -1, -1870],
  [4, 0, -1, -1, 1828],
  [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749],
  [0, 1, -1, 1, -1565],
  [1, 0, 0, 1, -1491],
  [0, 1, 1, 1, -1475],
  [0, 1, 1, -1, -1410],
  [0, 1, 0, -1, -1344],
  [1, 0, 0, -1, -1335],
  [0, 0, 3, 1, 1107],
  [4, 0, 0, -1, 1021],
  [4, 0, -1, 1, 833],
  [0, 0, 1, -3, 777],
  [4, 0, -2, 1, 671],
  [2, 0, 0, -3, 607],
  [2, 0, 2, -1, 596],
  [2, -1, 1, -1, 491],
  [2, 0, -2, 1, -451],
  [0, 0, 3, -1, 439],
  [2, 0, 2, 1, 422],
  [2, 0, -3, -1, 421],
  [2, 1, -1, 1, -366],
  [2, 1, 0, 1, -351],
  [4, 0, 0, 1, 331],
  [2, -1, 1, 1, 315],
  [2, -2, 0, -1, 302],
  [0, 0, 1, 3, -283],
  [2, 1, 1, -1, -229],
  [1, 1, 0, -1, 223],
  [1, 1, 0, 1, 223],
  [0, 1, -2, -1, -220],
  [2, 1, -1, -1, -220],
  [1, 0, 1, 1, -185],
  [2, -1, -2, -1, 181],
  [0, 1, 2, 1, -177],
  [4, 0, -2, -1, 176],
  [4, -1, -1, -1, 166],
  [1, 0, 1, -1, -164],
  [4, 0, 1, -1, 132],
  [1, 0, -1, -1, -119],
  [4, -1, 0, -1, 115],
  [2, -2, 0, 1, 107],
];

export type MoonPhaseKey =
  | 'new'
  | 'waxing-crescent'
  | 'first-quarter'
  | 'waxing-gibbous'
  | 'full'
  | 'waning-gibbous'
  | 'last-quarter'
  | 'waning-crescent';

export const MOON_PHASE_LABELS_AR: Record<MoonPhaseKey, string> = {
  new: 'محاق',
  'waxing-crescent': 'هلال متزايد',
  'first-quarter': 'تربيع أول',
  'waxing-gibbous': 'أحدب متزايد',
  full: 'بدر مكتمل',
  'waning-gibbous': 'أحدب متناقص',
  'last-quarter': 'تربيع أخير',
  'waning-crescent': 'هلال متناقص',
};

export interface MoonState {
  /** Normalized lunar phase in [0, 1): 0=new, 0.25=first quarter, 0.5=full, 0.75=last quarter. */
  phase: number;
  /** Phase angle in radians [0, 2π). */
  phaseAngleRad: number;
  /** Illuminated disk fraction in [0, 1]. */
  illumination: number;
  /** Rounded illumination percentage [0..100]. */
  illuminationPct: number;
  /** Lunar age in days [0, 29.53). */
  ageDays: number;
  /** True from New Moon to Full Moon (Northern Hemisphere right limb illuminated). */
  isWaxing: boolean;
  phaseKey: MoonPhaseKey;
  phaseNameAr: string;
  /** Optical libration in longitude (radians). */
  librationLonRad: number;
  /** Optical libration in latitude (radians). */
  librationLatRad: number;
  /** Geocentric Earth-Moon distance (km). */
  distanceKm: number;
  /** Unit vector toward the Sun in Moon-view space (Z+ toward observer, X+ right). */
  sunDirection: { x: number; y: number; z: number };
}

export interface LunarMilestones {
  nextFullMoon: Date;
  nextNewMoon: Date;
  daysToFullMoon: number;
  daysToNewMoon: number;
}

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASON_LABELS_AR: Record<SeasonKey, string> = {
  spring: 'الربيع',
  summer: 'الصيف',
  autumn: 'الخريف',
  winter: 'الشتاء',
};

export type SkyPhaseKey = 'night' | 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk';

export const SKY_PHASE_LABELS_AR: Record<SkyPhaseKey, string> = {
  night: 'ليل',
  dawn: 'فجر',
  morning: 'صباح',
  noon: 'ظهيرة',
  afternoon: 'عصر',
  dusk: 'شفق',
};

export type PolarDaylightState = 'normal' | 'midnight-sun' | 'polar-night';

export interface SolarDaylightState {
  /** Exact UTC epoch milliseconds this state was computed for. */
  instantMs: number;
  /** Optional IANA time zone used for wall-clock fields (undefined = device zone). */
  timeZone?: string;
  /** Apparent ecliptic longitude of the Sun in [0, 2π): 0=March equinox, π/2=June solstice. */
  solarLongitudeRad: number;
  /** Solar declination in radians. */
  declinationRad: number;
  /** Equation of Time in minutes (apparent minus mean). */
  equationOfTimeMin: number;
  /** Current solar altitude in degrees at the observer's coordinates. */
  solarAltitudeDeg: number;
  /** Wall-clock local hour in [0, 24) for the given time zone. */
  localClockHours: number;
  /** Wall-clock hour of local solar noon in [0, 24). */
  solarNoonHours: number;
  /** Wall-clock hour of astronomical sunrise (-0.833°) in [0, 24). */
  sunriseHours: number;
  /** Wall-clock hour of astronomical sunset (-0.833°) in [0, 24). */
  sunsetHours: number;
  /** Wall-clock hour of civil dawn (-6°) in [0, 24). */
  civilDawnHours: number;
  /** Wall-clock hour of civil dusk (-6°) in [0, 24). */
  civilDuskHours: number;
  /** Total daylight duration in minutes for this date & latitude. */
  daylightMinutes: number;
  /** Total night duration in minutes (1440 - daylightMinutes). */
  nightMinutes: number;
  /** Signed difference in daylight seconds compared to 24 hours earlier. */
  daylightDeltaSeconds: number;
  /** Polar boundary status when the Sun never sets or never rises at this latitude/date. */
  polarState: PolarDaylightState;
  /** Season for the observer's hemisphere. */
  seasonKey: SeasonKey;
  seasonNameAr: string;
  /** 1-based day of the Gregorian year (1..366). */
  dayOfYear: number;
  /** Total days in this Gregorian year (365 or 366). */
  daysInYear: number;
  /** Progress through the Gregorian year in [0, 1]. */
  yearProgress: number;
}

export interface DaylightTimeline {
  localClockHours: number;
  solarNoonHours: number;
  fajrHours: number | null;
  sunriseHours: number;
  dhuhrHours: number | null;
  asrHours: number | null;
  maghribHours: number;
  ishaHours: number | null;
  daylightMinutes: number;
  nightMinutes: number;
  daylightRatio: number;
  daylightDeltaSeconds: number;
  polarState: PolarDaylightState;
  isDaytime: boolean;
  /** 0..1 position of the Sun across the daylight span, or null at night / polar extremes. */
  daylightProgress: number | null;
  minutesUntilSunset: number | null;
  minutesUntilSunrise: number | null;
  skyPhaseKey: SkyPhaseKey;
  skyPhaseAr: string;
  /** True when Sunrise/Maghrib came from fetched prayer timings rather than solar fallback. */
  usesPrayerTimings: boolean;
}

function norm360(x: number): number {
  const r = x % 360;
  return r < 0 ? r + 360 : r;
}

function norm2pi(x: number): number {
  const r = x % (2 * Math.PI);
  return r < 0 ? r + 2 * Math.PI : r;
}

function norm24(x: number): number {
  const r = x % 24;
  return r < 0 ? r + 24 : r;
}

function wrapPi(x: number): number {
  let r = x % (2 * Math.PI);
  if (r >= Math.PI) r -= 2 * Math.PI;
  else if (r < -Math.PI) r += 2 * Math.PI;
  return r;
}

function wrap180(x: number): number {
  let r = x % 360;
  if (r >= 180) r -= 360;
  else if (r < -180) r += 360;
  return r;
}

function sind(deg: number): number {
  return Math.sin(deg * RAD);
}

function cosd(deg: number): number {
  return Math.cos(deg * RAD);
}

function safeTimestamp(date: Date): number {
  const ms = date instanceof Date ? date.getTime() : NaN;
  return Number.isFinite(ms) ? ms : J2000_MS;
}

function julianDayFromMs(ms: number): number {
  return ms / MS_PER_DAY + 2440587.5;
}

function moonPosition(T: number) {
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;

  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000);
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000);
  const F = norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000);

  const E = 1 - 0.002516 * T - 0.0000074 * T2;

  let sumL = 0;
  let sumR = 0;
  for (const term of MOON_LR_TERMS) {
    let factor = 1;
    if (term[1] === 1 || term[1] === -1) factor = E;
    else if (term[1] === 2 || term[1] === -2) factor = E * E;
    const arg = term[0] * D + term[1] * M + term[2] * Mp + term[3] * F;
    sumL += term[4] * factor * sind(arg);
    sumR += term[5] * factor * cosd(arg);
  }

  let sumB = 0;
  for (const term of MOON_B_TERMS) {
    let factor = 1;
    if (term[1] === 1 || term[1] === -1) factor = E;
    else if (term[1] === 2 || term[1] === -2) factor = E * E;
    const arg = term[0] * D + term[1] * M + term[2] * Mp + term[3] * F;
    sumB += term[4] * factor * sind(arg);
  }

  const A1 = 119.75 + 131.849 * T;
  const A2 = 53.09 + 479264.29 * T;
  const A3 = 313.45 + 481266.484 * T;

  sumL += 3958 * sind(A1) + 1962 * sind(Lp - F) + 318 * sind(A2);
  sumB +=
    -2235 * sind(Lp) +
    382 * sind(A3) +
    175 * sind(A1 - F) +
    175 * sind(A1 + F) +
    127 * sind(Lp - Mp) -
    115 * sind(Lp + Mp);

  return {
    lambda: norm360(Lp + sumL / 1_000_000),
    beta: sumB / 1_000_000,
    distanceKm: 385000.56 + sumR / 1000,
    Lp,
  };
}

function sunPosition(T: number) {
  const T2 = T * T;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T2;
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T2;
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T2;

  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T2) * sind(M) +
    (0.019993 - 0.000101 * T) * sind(2 * M) +
    0.000289 * sind(3 * M);

  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = norm360(trueLong - 0.00569 - 0.00478 * sind(omega));
  const nu = M + C;
  const distanceAu = (1.000001018 * (1 - e * e)) / (1 + e * cosd(nu));

  return { lambda, distanceAu };
}

function moonNode(T: number): number {
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  return norm360(125.0445479 - 1934.1362891 * T + 0.0020754 * T2 + T3 / 467441 - T4 / 60616000);
}

function greenwichMeanSiderealDeg(jd: number): number {
  const d = jd - J2000_JD;
  const T = d / 36525;
  const T2 = T * T;
  const T3 = T2 * T;
  return norm360(280.46061837 + 360.98564736629 * d + 0.000387933 * T2 - T3 / 38710000);
}

function sunEquatorial(jd: number) {
  const T = (jd - J2000_JD) / 36525;
  const sun = sunPosition(T);
  const lambdaRad = sun.lambda * RAD;
  const epsRad = OBLIQUITY_DEG * RAD;
  const raRad = norm2pi(Math.atan2(Math.cos(epsRad) * Math.sin(lambdaRad), Math.cos(lambdaRad)));
  const decRad = Math.asin(Math.sin(epsRad) * Math.sin(lambdaRad));
  return { lambdaRad, raRad, decRad, distanceAu: sun.distanceAu };
}

export function phaseKeyForPhase(phase: number): MoonPhaseKey {
  const p = norm2pi(phase * 2 * Math.PI) / (2 * Math.PI);
  // Tight ~1.8-day windows around the 4 principal instants (New, Quarters, Full)
  // so a 68%-lit Moon reads as Waxing Gibbous rather than First Quarter.
  if (p < 0.03 || p >= 0.97) return 'new';
  if (p < 0.22) return 'waxing-crescent';
  if (p < 0.28) return 'first-quarter';
  if (p < 0.47) return 'waxing-gibbous';
  if (p < 0.53) return 'full';
  if (p < 0.72) return 'waning-gibbous';
  if (p < 0.78) return 'last-quarter';
  return 'waning-crescent';
}

/**
 * Real-time geocentric Moon phase, illumination, age, and optical libration.
 */
export function getMoonState(date: Date): MoonState {
  const jd = julianDayFromMs(safeTimestamp(date));
  const T = (jd - J2000_JD) / 36525;

  const moon = moonPosition(T);
  const sun = sunPosition(T);

  const elongationDeg = norm360(moon.lambda - sun.lambda);
  const phaseAngleRad = norm2pi(elongationDeg * RAD);
  let phase = elongationDeg / 360;
  if (phase >= 1) phase -= 1;
  if (phase < 0) phase += 1;

  const illumination = 0.5 * (1 - Math.cos(phaseAngleRad));
  const ageDays = phase * SYNODIC_MONTH_DAYS;

  // Optical libration (Meeus ch. 53)
  const omega = moonNode(T);
  const inc = 1.54242 * RAD;
  const beta = moon.beta * RAD;
  const W = (moon.lambda - omega) * RAD;

  const A = Math.atan2(
    Math.sin(W) * Math.cos(beta) * Math.cos(inc) - Math.sin(beta) * Math.sin(inc),
    Math.cos(W) * Math.cos(beta),
  );
  const F = (moon.Lp - omega) * RAD;
  const librationLonRad = wrapPi(A - F);
  const sinLat = Math.max(-1, Math.min(1, -Math.sin(W) * Math.cos(beta) * Math.sin(inc) - Math.sin(beta) * Math.cos(inc)));
  const librationLatRad = Math.asin(sinLat);

  const phaseKey = phaseKeyForPhase(phase);

  // Sun direction in Moon-view space (Z+ toward observer, X+ right for Northern Hemisphere).
  const sunTilt = 0.0269 * Math.sin((sun.lambda - omega) * RAD);
  const sx = Math.sin(phaseAngleRad);
  const sy = sunTilt;
  const sz = -Math.cos(phaseAngleRad);
  const slen = Math.hypot(sx, sy, sz) || 1;

  return {
    phase,
    phaseAngleRad,
    illumination,
    illuminationPct: Math.round(illumination * 100),
    ageDays,
    isWaxing: phase < 0.5,
    phaseKey,
    phaseNameAr: MOON_PHASE_LABELS_AR[phaseKey],
    librationLonRad,
    librationLatRad,
    distanceKm: moon.distanceKm,
    sunDirection: { x: sx / slen, y: sy / slen, z: sz / slen },
  };
}

/**
 * Compute the SVG path of the sunlit hemisphere for a Northern-Hemisphere
 * observer (waxing lights the right limb, waning lights the left limb).
 * Used as the instant SSR / pre-decode fallback beneath the NASA LRO canvas.
 */
export function moonLitPath(cx: number, cy: number, r: number, phaseAngleRad: number): string | null {
  const cosP = Math.cos(phaseAngleRad);
  const illum = 0.5 * (1 - cosP);
  if (illum <= 0.003) return null;
  if (illum >= 0.997) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  }

  const waxing = phaseAngleRad < Math.PI;
  const rx = Math.max(0.05, Math.abs(cosP) * r);
  const topY = (cy - r).toFixed(2);
  const botY = (cy + r).toFixed(2);
  const rStr = r.toFixed(2);
  const rxStr = rx.toFixed(2);

  const limbSweep = waxing ? 1 : 0;
  const termSweep = waxing ? (cosP > 0 ? 0 : 1) : cosP > 0 ? 1 : 0;

  return `M ${cx} ${topY} A ${rStr} ${rStr} 0 0 ${limbSweep} ${cx} ${botY} A ${rxStr} ${rStr} 0 0 ${termSweep} ${cx} ${topY} Z`;
}

function altitudeDeg(jd: number, raRad: number, decRad: number, latitude: number, longitude: number): number {
  const hourAngleRad = wrap180(greenwichMeanSiderealDeg(jd) + longitude - raRad * DEG) * RAD;
  const latRad = latitude * RAD;
  const sinAlt = Math.sin(latRad) * Math.sin(decRad) + Math.cos(latRad) * Math.cos(decRad) * Math.cos(hourAngleRad);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * DEG;
}

/** Altitude of the Sun's centre in degrees, without refraction. */
export function getSunAltitudeDeg(date: Date, latitude: number, longitude: number): number {
  const jd = julianDayFromMs(safeTimestamp(date));
  const sun = sunEquatorial(jd);
  return altitudeDeg(jd, sun.raRad, sun.decRad, latitude, longitude);
}

/** Apparent altitude of the Moon's centre in degrees, corrected for parallax. The Moon rises and sets near -0.83. */
export function getMoonAltitudeDeg(date: Date, latitude: number, longitude: number): number {
  const jd = julianDayFromMs(safeTimestamp(date));
  const moon = moonPosition((jd - J2000_JD) / 36525);
  const lambda = moon.lambda * RAD;
  const beta = moon.beta * RAD;
  const eps = OBLIQUITY_DEG * RAD;
  const raRad = norm2pi(Math.atan2(Math.sin(lambda) * Math.cos(eps) - Math.tan(beta) * Math.sin(eps), Math.cos(lambda)));
  const decRad = Math.asin(Math.sin(beta) * Math.cos(eps) + Math.cos(beta) * Math.sin(eps) * Math.sin(lambda));
  const geocentric = altitudeDeg(jd, raRad, decRad, latitude, longitude);
  return geocentric - Math.asin(6378.14 / moon.distanceKm) * DEG * Math.cos(geocentric * RAD);
}

function signedPhaseDelta(phase: number, target: number): number {
  let d = (phase - target) % 1;
  if (d > 0.5) d -= 1;
  if (d <= -0.5) d += 1;
  return d;
}

/** Find the next instant strictly after `fromMs` where lunar phase equals `target` (0 or 0.5). */
function findNextPhaseInstant(fromMs: number, target: number): Date {
  const current = getMoonState(new Date(fromMs)).phase;
  let forward = target - current;
  // Advance a full synodic cycle only when the target has already passed (within ~3s epsilon).
  if (forward <= 1e-6) forward += 1;

  const estMs = fromMs + forward * SYNODIC_MONTH_DAYS * MS_PER_DAY;
  let lo = Math.max(fromMs, estMs - 2.5 * MS_PER_DAY);
  let hi = estMs + 2.5 * MS_PER_DAY;

  // Narrow bracket in 6-hour steps to guarantee monotonic sign change across target.
  const step = 6 * 3_600_000;
  let prevT = lo;
  let prevD = signedPhaseDelta(getMoonState(new Date(prevT)).phase, target);
  for (let t = lo + step; t <= hi; t += step) {
    const d = signedPhaseDelta(getMoonState(new Date(t)).phase, target);
    if (prevD <= 0 && d >= 0 && d - prevD < 0.5) {
      lo = prevT;
      hi = t;
      break;
    }
    prevT = t;
    prevD = d;
  }

  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const dm = signedPhaseDelta(getMoonState(new Date(mid)).phase, target);
    if (dm < 0) lo = mid;
    else hi = mid;
  }

  return new Date((lo + hi) / 2);
}

/** Whole calendar-day difference between two instants in `timeZone` (or device zone). */
function calendarDaysBetween(fromDate: Date, toDate: Date, timeZone?: string): number {
  const a = readWallFields(fromDate, timeZone);
  const b = readWallFields(toDate, timeZone);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.max(0, Math.round((utcB - utcA) / MS_PER_DAY));
}

/**
 * Upcoming Full Moon and New Moon instants and calendar-day countdowns in
 * `timeZone` so "اليوم" / "غداً" always agrees with the displayed calendar date.
 */
export function getLunarMilestones(date: Date, timeZone?: string): LunarMilestones {
  const fromMs = safeTimestamp(date);
  const fromDate = new Date(fromMs);
  const nextFullMoon = findNextPhaseInstant(fromMs, 0.5);
  const nextNewMoon = findNextPhaseInstant(fromMs, 0.0);
  return {
    nextFullMoon,
    nextNewMoon,
    daysToFullMoon: calendarDaysBetween(fromDate, nextFullMoon, timeZone),
    daysToNewMoon: calendarDaysBetween(fromDate, nextNewMoon, timeZone),
  };
}

const tzFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getTzFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = tzFormatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    tzFormatterCache.set(timeZone, fmt);
  }
  return fmt;
}

interface WallFields {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function readWallFields(date: Date, timeZone?: string): WallFields {
  if (!timeZone) {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
    };
  }
  const parts: Record<string, number> = {};
  for (const part of getTzFormatter(timeZone).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/** Fractional wall-clock hours in [0, 24) for `date` in `timeZone` (or device zone). */
export function localWallHours(date: Date, timeZone?: string): number {
  const ms = safeTimestamp(date);
  const w = readWallFields(new Date(ms), timeZone);
  return norm24(w.hour + w.minute / 60 + w.second / 3600);
}

/** Signed UTC offset in hours at `date` (e.g. +3 for Asia/Damascus). */
function timeZoneOffsetHours(date: Date, timeZone?: string): number {
  if (!timeZone) return -date.getTimezoneOffset() / 60;
  const w = readWallFields(date, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  const truncatedInstant = Math.floor(date.getTime() / 1000) * 1000;
  return (asUtc - truncatedInstant) / 3_600_000;
}

function equationOfTimeHours(jd: number, raRad: number): number {
  const gmstDeg = greenwichMeanSiderealDeg(jd);
  const hourAngleDeg = wrap180(gmstDeg - raRad * DEG);
  const ms = (jd - 2440587.5) * MS_PER_DAY;
  let dayMs = ms % MS_PER_DAY;
  if (dayMs < 0) dayMs += MS_PER_DAY;
  const utcHours = dayMs / 3_600_000;
  const apparentGreenwichHours = norm24(hourAngleDeg / 15 + 12);
  let eotHours = apparentGreenwichHours - utcHours;
  if (eotHours >= 12) eotHours -= 24;
  else if (eotHours < -12) eotHours += 24;
  return eotHours;
}

/** Half-daylight span in hours for solar altitude threshold `altDeg` (e.g. -0.833° for sunrise/sunset). */
function halfSpanHoursForAltitude(latRad: number, decRad: number, altDeg: number): number {
  const sinAlt = Math.sin(altDeg * RAD);
  const cosH = (sinAlt - Math.sin(latRad) * Math.sin(decRad)) / (Math.cos(latRad) * Math.cos(decRad));
  if (cosH >= 1) return 0; // polar night
  if (cosH <= -1) return 12; // midnight sun
  return (Math.acos(cosH) * DEG) / 15;
}

function seasonFromSolarLongitude(lambdaRad: number, latitude: number): SeasonKey {
  const north: SeasonKey =
    lambdaRad < Math.PI / 2
      ? 'spring'
      : lambdaRad < Math.PI
        ? 'summer'
        : lambdaRad < (3 * Math.PI) / 2
          ? 'autumn'
          : 'winter';
  if (latitude >= 0) return north;
  switch (north) {
    case 'spring':
      return 'autumn';
    case 'summer':
      return 'winter';
    case 'autumn':
      return 'spring';
    case 'winter':
      return 'summer';
  }
}

function daylightDurationForDay(middayJd: number, latRad: number): number {
  const sun = sunEquatorial(middayJd);
  return halfSpanHoursForAltitude(latRad, sun.decRad, -0.833) * 2 * 60;
}

/**
 * Solar daylight geometry, twilight bounds, season, and year progress for a
 * given instant, observer coordinate, and time zone.
 */
export function getSolarDaylightState(
  date: Date,
  latitude: number,
  longitude: number,
  timeZone?: string,
): SolarDaylightState {
  const ms = safeTimestamp(date);
  const safeDate = new Date(ms);
  const lat = Math.max(-89.9, Math.min(89.9, Number.isFinite(latitude) ? latitude : 33.5138));
  const lon = wrap180(Number.isFinite(longitude) ? longitude : 36.2765);
  const latRad = lat * RAD;

  const jd = julianDayFromMs(ms);
  const sun = sunEquatorial(jd);
  const eotHours = equationOfTimeHours(jd, sun.raRad);

  const tzOffset = timeZoneOffsetHours(safeDate, timeZone);
  const wall = readWallFields(safeDate, timeZone);
  const localClockHours = norm24(wall.hour + wall.minute / 60 + wall.second / 3600);

  // Evaluate sunrise/sunset around local midday using the offset active at local noon
  // so DST transition days don't shift fallback solar noon/sunrise/sunset by 1 hour.
  const noonUtcGuessMs = Date.UTC(wall.year, wall.month - 1, wall.day, 12, 0, 0) - tzOffset * 3_600_000;
  const noonTzOffset = timeZoneOffsetHours(new Date(noonUtcGuessMs), timeZone);
  const localNoonUtcMs = Date.UTC(wall.year, wall.month - 1, wall.day, 12, 0, 0) - noonTzOffset * 3_600_000;
  const middayJd = julianDayFromMs(localNoonUtcMs);
  const middaySun = sunEquatorial(middayJd);
  const middayEotHours = equationOfTimeHours(middayJd, middaySun.raRad);

  const solarNoonHours = norm24(12 + noonTzOffset - lon / 15 - middayEotHours);
  const halfDayHours = halfSpanHoursForAltitude(latRad, middaySun.decRad, -0.833);
  const halfCivilHours = halfSpanHoursForAltitude(latRad, middaySun.decRad, -6.0);
  const polarState: PolarDaylightState =
    halfDayHours >= 11.99 ? 'midnight-sun' : halfDayHours <= 0.01 ? 'polar-night' : 'normal';

  const sunriseHours = norm24(solarNoonHours - halfDayHours);
  const sunsetHours = norm24(solarNoonHours + halfDayHours);
  const civilDawnHours = norm24(solarNoonHours - halfCivilHours);
  const civilDuskHours = norm24(solarNoonHours + halfCivilHours);

  const daylightMinutes = halfDayHours * 2 * 60;
  const nightMinutes = Math.max(0, 1440 - daylightMinutes);
  const yesterdayDaylightMinutes = daylightDurationForDay(middayJd - 1, latRad);
  const daylightDeltaSeconds = Math.round((daylightMinutes - yesterdayDaylightMinutes) * 60);

  // Instantaneous solar altitude
  const gmstDeg = greenwichMeanSiderealDeg(jd);
  const localHourAngleRad = wrap180(gmstDeg + lon - sun.raRad * DEG) * RAD;
  const sinAlt = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(sun.decRad) + Math.cos(latRad) * Math.cos(sun.decRad) * Math.cos(localHourAngleRad)),
  );
  const solarAltitudeDeg = Math.asin(sinAlt) * DEG;

  // Calendar year progress in the wall calendar
  const yearStartUtc = Date.UTC(wall.year, 0, 1);
  const nextYearStartUtc = Date.UTC(wall.year + 1, 0, 1);
  const daysInYear = Math.round((nextYearStartUtc - yearStartUtc) / MS_PER_DAY);
  const currentWallUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const yearProgress = Math.max(0, Math.min(1, (currentWallUtc - yearStartUtc) / (nextYearStartUtc - yearStartUtc)));
  const dayOfYear = Math.max(1, Math.min(daysInYear, Math.floor((currentWallUtc - yearStartUtc) / MS_PER_DAY) + 1));

  const seasonKey = seasonFromSolarLongitude(sun.lambdaRad, lat);

  return {
    instantMs: ms,
    timeZone,
    solarLongitudeRad: sun.lambdaRad,
    declinationRad: sun.decRad,
    equationOfTimeMin: eotHours * 60,
    solarAltitudeDeg,
    localClockHours,
    solarNoonHours,
    sunriseHours,
    sunsetHours,
    civilDawnHours,
    civilDuskHours,
    daylightMinutes,
    nightMinutes,
    daylightDeltaSeconds,
    polarState,
    seasonKey,
    seasonNameAr: SEASON_LABELS_AR[seasonKey],
    dayOfYear,
    daysInYear,
    yearProgress,
  };
}

/** Convert a wall-clock hour on `wall + dayOffset` in `timeZone` (or device zone) to UTC ms. */
function wallHourToUtcMs(
  wall: { year: number; month: number; day: number },
  hour: number,
  dayOffset: number,
  timeZone?: string,
): number {
  const totalSeconds = Math.round(norm24(hour) * 3600);
  const wholeHours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (!timeZone) {
    return new Date(wall.year, wall.month - 1, wall.day + dayOffset, wholeHours, minutes, seconds).getTime();
  }
  const wallUtc = Date.UTC(wall.year, wall.month - 1, wall.day + dayOffset, wholeHours, minutes, seconds);
  let guess = wallUtc - timeZoneOffsetHours(new Date(wallUtc), timeZone) * 3_600_000;
  guess = wallUtc - timeZoneOffsetHours(new Date(guess), timeZone) * 3_600_000;
  return guess;
}

/** Elapsed minutes from `solar`'s instant to the next wall-clock `targetHour` (DST-aware). */
function minutesUntilTargetHour(solar: SolarDaylightState, clock: number, targetHour: number): number {
  if (Math.abs(clock - solar.localClockHours) < 1e-4) {
    const wall = readWallFields(new Date(solar.instantMs), solar.timeZone);
    const dayOffset = norm24(targetHour) >= clock ? 0 : 1;
    const targetMs = wallHourToUtcMs(wall, targetHour, dayOffset, solar.timeZone);
    if (targetMs >= solar.instantMs) {
      return Math.max(0, Math.round((targetMs - solar.instantMs) / 60_000));
    }
  }
  return Math.max(0, Math.round(norm24(targetHour - clock) * 60));
}

/** True when `hour` falls within the clockwise 24-hour arc `[start, end)` (handles midnight wrap). */
function isHourInSpan(hour: number, start: number, end: number): boolean {
  const h = norm24(hour);
  const s = norm24(start);
  const e = norm24(end);
  if (Math.abs(e - s) < 1e-6) return false;
  return s < e ? h >= s && h < e : h >= s || h < e;
}

/** Parse an `HH:MM` prayer time string into fractional hours `[0, 24)`. */
export function parseClockHours(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours + minutes / 60;
}

/**
 * Blend fetched prayer timings (when present) with the Meeus solar state so the
 * daylight arc always agrees with the displayed timings, while cleanly handling
 * polar days/nights and daylight spans that wrap across midnight.
 */
export function resolveDaylightTimeline(
  timings: Record<string, string> | null | undefined,
  solar: SolarDaylightState,
  localClockHours = solar.localClockHours,
): DaylightTimeline {
  const clock = norm24(localClockHours);
  const fajrHours = parseClockHours(timings?.Fajr);
  const apiSunrise = parseClockHours(timings?.Sunrise);
  const dhuhrHours = parseClockHours(timings?.Dhuhr);
  const asrHours = parseClockHours(timings?.Asr);
  const apiMaghrib = parseClockHours(timings?.Maghrib);
  const ishaHours = parseClockHours(timings?.Isha);

  const usesPrayerTimings = apiSunrise !== null && apiMaghrib !== null && Math.abs(apiMaghrib - apiSunrise) > 1e-3;
  const polarState: PolarDaylightState = usesPrayerTimings ? 'normal' : solar.polarState;
  const sunriseHours = usesPrayerTimings ? apiSunrise : solar.sunriseHours;
  const maghribHours = usesPrayerTimings ? apiMaghrib : solar.sunsetHours;
  const noonPivot = dhuhrHours ?? solar.solarNoonHours;
  const dawnStart = fajrHours ?? solar.civilDawnHours;
  const duskEnd = ishaHours ?? solar.civilDuskHours;

  if (polarState === 'midnight-sun') {
    const signedFromNoon = ((clock - noonPivot + 36) % 24) - 12;
    const skyPhaseKey: SkyPhaseKey =
      signedFromNoon < -1.5 ? 'morning' : signedFromNoon < 3.0 ? 'noon' : 'afternoon';
    return {
      localClockHours: clock,
      solarNoonHours: noonPivot,
      fajrHours,
      sunriseHours,
      dhuhrHours,
      asrHours,
      maghribHours,
      ishaHours,
      daylightMinutes: 1440,
      nightMinutes: 0,
      daylightRatio: 1,
      daylightDeltaSeconds: solar.daylightDeltaSeconds,
      polarState,
      isDaytime: true,
      daylightProgress: null,
      minutesUntilSunset: null,
      minutesUntilSunrise: null,
      skyPhaseKey,
      skyPhaseAr: SKY_PHASE_LABELS_AR[skyPhaseKey],
      usesPrayerTimings: false,
    };
  }

  if (polarState === 'polar-night') {
    return {
      localClockHours: clock,
      solarNoonHours: noonPivot,
      fajrHours,
      sunriseHours,
      dhuhrHours,
      asrHours,
      maghribHours,
      ishaHours,
      daylightMinutes: 0,
      nightMinutes: 1440,
      daylightRatio: 0,
      daylightDeltaSeconds: solar.daylightDeltaSeconds,
      polarState,
      isDaytime: false,
      daylightProgress: null,
      minutesUntilSunset: null,
      minutesUntilSunrise: null,
      skyPhaseKey: 'night',
      skyPhaseAr: SKY_PHASE_LABELS_AR.night,
      usesPrayerTimings: false,
    };
  }

  const rawDaySpan = norm24(maghribHours - sunriseHours);
  const daylightMinutes = Math.max(0, Math.min(1440, Math.round(rawDaySpan * 60)));
  const nightMinutes = Math.max(0, 1440 - daylightMinutes);
  const daylightRatio = daylightMinutes / 1440;

  const isDaytime = isHourInSpan(clock, sunriseHours, maghribHours);
  const elapsedDay = norm24(clock - sunriseHours);
  const daylightProgress =
    isDaytime && rawDaySpan > 0 ? Math.max(0, Math.min(1, elapsedDay / rawDaySpan)) : null;

  const minutesUntilSunset = isDaytime ? minutesUntilTargetHour(solar, clock, maghribHours) : null;
  const minutesUntilSunrise = !isDaytime ? minutesUntilTargetHour(solar, clock, sunriseHours) : null;

  let skyPhaseKey: SkyPhaseKey;
  if (!isDaytime && isHourInSpan(clock, dawnStart, sunriseHours)) {
    skyPhaseKey = 'dawn';
  } else if (isDaytime) {
    const noonOffset = norm24(noonPivot - sunriseHours);
    const asrOffset = asrHours !== null ? norm24(asrHours - sunriseHours) : Math.min(rawDaySpan, noonOffset + 2.5);
    if (elapsedDay < Math.max(0, noonOffset - 0.75)) {
      skyPhaseKey = 'morning';
    } else if (elapsedDay < asrOffset) {
      skyPhaseKey = 'noon';
    } else {
      skyPhaseKey = 'afternoon';
    }
  } else if (!isDaytime && isHourInSpan(clock, maghribHours, duskEnd)) {
    skyPhaseKey = 'dusk';
  } else {
    skyPhaseKey = 'night';
  }

  return {
    localClockHours: clock,
    solarNoonHours: noonPivot,
    fajrHours,
    sunriseHours,
    dhuhrHours,
    asrHours,
    maghribHours,
    ishaHours,
    daylightMinutes,
    nightMinutes,
    daylightRatio,
    daylightDeltaSeconds: solar.daylightDeltaSeconds,
    polarState,
    isDaytime,
    daylightProgress,
    minutesUntilSunset,
    minutesUntilSunrise,
    skyPhaseKey,
    skyPhaseAr: SKY_PHASE_LABELS_AR[skyPhaseKey],
    usesPrayerTimings,
  };
}

/** Compact Arabic hours/minutes span using Western 123 numerals, e.g. "9 س 54 د". */
export function formatHoursMinutesAr(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (hours === 0) return `${minutes} د`;
  if (minutes === 0) return `${hours} س`;
  return `${hours} س ${String(minutes).padStart(2, '0')} د`;
}

/** Format `HH:MM` from fractional hours `[0, 24)`. */
export function formatClockHHMM(hours: number): string {
  const totalMinutes = Math.round(norm24(hours) * 60) % 1440;
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Natural Arabic daily daylight delta (e.g. "أطول بـ 1 د عن الأمس"), or null right at the solstice. */
export function formatDaylightDeltaAr(deltaSeconds: number): string | null {
  const abs = Math.abs(Math.round(deltaSeconds));
  if (abs < 10) return null;
  const dir = deltaSeconds > 0 ? 'أطول' : 'أقصر';
  if (abs < 60) return `${dir} بـ ${abs} ث عن الأمس`;
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  return secs >= 15 ? `${dir} بـ ${mins} د ${secs} ث عن الأمس` : `${dir} بـ ${mins} د عن الأمس`;
}

/** Arabic countdown phrasing for lunar days ("اليوم", "غداً", "بعد يومين", "بعد 5 أيام", "بعد 14 يوماً"). */
export function formatDaysCountdownAr(days: number): string {
  const n = Math.max(0, Math.round(days));
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غداً';
  if (n === 2) return 'بعد يومين';
  if (n <= 10) return `بعد ${n} أيام`;
  return `بعد ${n} يوماً`;
}
