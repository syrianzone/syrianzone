import { getMoonAltitudeDeg, getMoonState, getSunAltitudeDeg, type MoonState } from '@/Lib/astronomy';

const STEP_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
/** Below this the Sun adds no light to the sky (astronomical twilight ends). */
const SUN_DARK_DEG = -18;
/** The Moon's upper limb touches the horizon. */
const MOON_SET_DEG = -0.83;
/** Syria has kept UTC+3 all year since October 2022. */
const OFFSET = '+03:00';
export const NIGHT_TIME_ZONE = 'Asia/Damascus';

export interface NightWindow {
  start: Date;
  end: Date;
}

export interface NightSky {
  moon: MoonState;
  /** The Sun is far enough below the horizon. Missing when it never gets there. */
  night?: NightWindow;
  /** The parts of that night with the Moon down, in order. */
  moonless: NightWindow[];
}

/** `2026-12-23`: the calendar date in Syria at an instant. */
export function syriaDate(at: Date): string {
  return new Date(at.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** The night a reader means by "tonight": before 07:00 it is still the one that began yesterday. */
export function currentNight(at: Date): string {
  return syriaDate(new Date(at.getTime() - 7 * 3_600_000));
}

/** The evening of `date` through the next morning, seen from one place. */
export function nightSky(date: string, lat: number, lng: number): NightSky {
  const noon = Date.parse(`${date}T12:00:00${OFFSET}`);
  if (!Number.isFinite(noon)) throw new Error('Invalid night date.');
  let night: NightWindow | undefined;
  const moonless: NightWindow[] = [];
  let open: NightWindow | undefined;
  for (let at = noon; at <= noon + DAY_MS; at += STEP_MS) {
    const time = new Date(at);
    if (getSunAltitudeDeg(time, lat, lng) > SUN_DARK_DEG) {
      open = undefined;
      continue;
    }
    if (night) night.end = time;
    else night = { start: time, end: time };
    if (getMoonAltitudeDeg(time, lat, lng) > MOON_SET_DEG) {
      open = undefined;
      continue;
    }
    if (open) open.end = time;
    else {
      open = { start: time, end: time };
      moonless.push(open);
    }
  }
  const middle = night ? (night.start.getTime() + night.end.getTime()) / 2 : noon + DAY_MS / 2;
  return { moon: getMoonState(new Date(middle)), night, moonless: moonless.filter(({ start, end }) => end > start) };
}

export function windowHours({ start, end }: NightWindow) {
  return (end.getTime() - start.getTime()) / 3_600_000;
}
