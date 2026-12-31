import type { City, Sky } from './cities';

/** The hour of the day in a street. */
interface Hour {
  /** The sky, from above to the horizon. */
  sky: readonly [string, string];
  /** What it lays over the houses, and how much of it. */
  tint: readonly [string, number];
  /** How dark it is inside the bus. */
  dark: number;
  road: string;
  roof: string;
  side: string;
  /** How many windows are lit, up to 1. */
  lit: number;
}
export interface Light extends Hour {
  /** The houses of the city in this light: in front, in shade, in light. */
  wall: readonly string[];
}

const HOURS: Record<Sky, Hour> = {
  dawn: { sky: ['#8fa9d8', '#ffd2b0'], tint: ['#a07fb0', 0.18], dark: 0.12, road: '#6f7183', roof: '#e9e1d2', side: '#d6ccb9', lit: 0.2 },
  morning: { sky: ['#5fb4ee', '#d5eefc'], tint: ['#ffffff', 0], dark: 0, road: '#7f828d', roof: '#f3eee1', side: '#e0d8c5', lit: 0 },
  noon: { sky: ['#3fa0e8', '#bfe6fb'], tint: ['#fff2c8', 0.12], dark: 0, road: '#8b8d95', roof: '#f7f2e6', side: '#e6dfcd', lit: 0 },
  sunset: { sky: ['#5b4a9b', '#ff9a5a'], tint: ['#c0502f', 0.3], dark: 0.08, road: '#5f546b', roof: '#e6cdb4', side: '#cbb09b', lit: 0.45 },
  night: { sky: ['#0d1236', '#363a7c'], tint: ['#23264f', 0.66], dark: 0.06, road: '#2c2e4d', roof: '#57527f', side: '#454170', lit: 1 },
};

const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `a` with a share `t` of `b` in it. */
export function mix(a: string, b: string, t: number): string {
  const other = channels(b);
  return `rgb(${channels(a).map((v, i) => Math.round(v + (other[i] - v) * t)).join(' ')})`;
}

const lights = new Map<string, Light>();

/** The same object for a city every time, so that a painter can tell whether it changed. */
export function lightOf(city: City): Light {
  const known = lights.get(city.id);
  if (known) return known;
  const hour = HOURS[city.sky];
  const light = { ...hour, wall: city.wall.map((wall) => mix(wall, ...hour.tint)) };
  lights.set(city.id, light);
  return light;
}

/** The sky of a city before its canvas is there. */
export const skyOf = (city: City): string => `linear-gradient(${HOURS[city.sky].sky.join(', ')} 50%, ${HOURS[city.sky].road} 50%)`;
