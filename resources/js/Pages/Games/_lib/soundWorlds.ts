import type { Lead, Material } from './soundBank';

// Each game is heard in its own place: its scale, the instrument that carries
// its phrases, what its buttons are made of and the room around it.

/** The scales of the region, in cents above their first note. The third and seventh of «راست» and the second of «بياتي» sit between a piano's keys. */
export const MAQAMAT = {
  rast: [0, 200, 350, 500, 700, 900, 1_050],
  nahawand: [0, 200, 300, 500, 700, 800, 1_000],
  bayati: [0, 150, 300, 500, 700, 800, 1_000],
  ajam: [0, 200, 400, 500, 700, 900, 1_100],
  hijaz: [0, 100, 400, 500, 700, 800, 1_000],
  kurd: [0, 100, 300, 500, 700, 800, 1_000],
  /** For losing, everywhere: the saddest of them. */
  saba: [0, 150, 300, 400, 700, 800, 1_000],
} as const;
export type Maqam = keyof typeof MAQAMAT;

export interface Room {
  /** Until the last echo is gone. */
  seconds: number;
  /** How much of it is heard beside the sound itself. */
  level: number;
  /** How dull the walls are, in hertz: what is above goes first. */
  hz: number;
}

export interface SoundWorld {
  maqam: Maqam;
  /** The first note of its scale, in hertz. */
  root: number;
  lead: Lead;
  /** A pure tone is heard louder than a string: how much of it is left. */
  leadLevel: number;
  /** What a button is made of, and its pitch. */
  touch: Material;
  touchHz?: number;
  touchLevel: number;
  room: Room;
}

const CAFE: Room = { seconds: 0.5, level: 0.16, hz: 3_200 };

const WORLDS = {
  tarneeb: { maqam: 'rast', root: 196, lead: 'oud', leadLevel: 1, touch: 'wood', touchLevel: 1, room: CAFE },
  trix: { maqam: 'nahawand', root: 220, lead: 'oud', leadLevel: 1, touch: 'wood', touchLevel: 1, touchHz: 540, room: CAFE },
  barsis: { maqam: 'bayati', root: 220, lead: 'oud', leadLevel: 1, touch: 'wood', touchLevel: 1, touchHz: 480, room: { seconds: 0.9, level: 0.2, hz: 2_600 } },
  ludo: { maqam: 'ajam', root: 523.25, lead: 'bell', leadLevel: 0.65, touch: 'glass', touchLevel: 0.4, room: { seconds: 1.1, level: 0.22, hz: 6_000 } },
  arbaa: { maqam: 'ajam', root: 587.33, lead: 'tine', leadLevel: 0.68, touch: 'sweet', touchLevel: 1.1, room: { seconds: 0.35, level: 0.14, hz: 5_000 } },
  solitare: { maqam: 'kurd', root: 196, lead: 'oud', leadLevel: 0.9, touch: 'teaGlass', touchLevel: 0.45, touchHz: 1_700, room: { seconds: 1.2, level: 0.24, hz: 3_800 } },
  2048: { maqam: 'rast', root: 293.66, lead: 'tine', leadLevel: 0.7, touch: 'sweet', touchLevel: 0.9, touchHz: 620, room: { seconds: 1.7, level: 0.26, hz: 2_600 } },
  microbus: { maqam: 'bayati', root: 293.66, lead: 'bell', leadLevel: 0.6, touch: 'copper', touchLevel: 0.5, room: { seconds: 0.25, level: 0.12, hz: 2_400 } },
  kahraba: { maqam: 'hijaz', root: 293.66, lead: 'tine', leadLevel: 0.7, touch: 'copper', touchLevel: 0.45, touchHz: 900, room: { seconds: 0.4, level: 0.14, hz: 3_000 } },
  chess: { maqam: 'hijaz', root: 146.83, lead: 'oud', leadLevel: 1.05, touch: 'chessman', touchLevel: 1.1, touchHz: 1_150, room: { seconds: 0.7, level: 0.18, hz: 2_200 } },
  tawla: { maqam: 'rast', root: 174.61, lead: 'oud', leadLevel: 1, touch: 'checker', touchLevel: 0.7, touchHz: 900, room: { seconds: 0.8, level: 0.2, hz: 2_900 } },
  siniyeh: { maqam: 'ajam', root: 392, lead: 'bell', leadLevel: 0.6, touch: 'sweet', touchLevel: 0.9, touchHz: 840, room: { seconds: 0.45, level: 0.15, hz: 4_600 } },
} satisfies Record<string, SoundWorld>;

export type SoundWorldName = keyof typeof WORLDS;
export const SOUND_WORLDS = Object.keys(WORLDS) as SoundWorldName[];

/** A game without a place of its own yet is heard at the card table. */
export const worldNamed = (slug: string): SoundWorldName => (slug in WORLDS ? (slug as SoundWorldName) : 'tarneeb');
export const soundWorld = (name: SoundWorldName): SoundWorld => WORLDS[name];

/** The pitch of a note of a scale; degree 7 is the first one an octave up. */
export function pitch(maqam: Maqam, root: number, degree: number): number {
  const scale = MAQAMAT[maqam];
  const octave = Math.floor(degree / scale.length);
  return root * 2 ** (octave + scale[degree - octave * scale.length] / 1_200);
}
