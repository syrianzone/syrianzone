import { murmured, plucked, rushed, struck, type Ears, type Rushed, type Struck, type Vowel } from './samples';

// What the games are made of. Everything here is one touch of one material; what
// happens in a game is a few of them put together (`gameSounds`).

/** Things that are hit, at the pitch of their own size. */
const HIT = {
  /** A card meeting the cloth, and the table under it. */
  cloth: {
    hz: 128,
    modes: [[0.74, 0.35, 0.11], [1, 1, 0.09], [1.9, 0.75, 0.055], [2.9, 0.5, 0.038], [4.4, 0.3, 0.026], [6.6, 0.16, 0.018]],
    contact: { hz: 1_100, seconds: 0.026, level: 1 },
  },
  /** The edge of a card let go: a thin stiff thing, gone at once. */
  snap: {
    hz: 1_180,
    modes: [[0.46, 0.4, 0.022], [1, 1, 0.026], [1.62, 0.8, 0.02], [2.55, 0.62, 0.015], [3.8, 0.45, 0.011], [5.7, 0.3, 0.008]],
    contact: { hz: 4_800, seconds: 0.011, level: 0.9 },
  },
  /** The table top under a knuckle or a flat hand. */
  board: {
    hz: 196,
    modes: [[0.52, 0.32, 0.16], [1, 1, 0.15], [1.52, 0.75, 0.11], [2.14, 0.5, 0.08], [2.9, 0.42, 0.06], [3.9, 0.3, 0.045], [5.2, 0.2, 0.03], [7.6, 0.12, 0.02]],
    contact: { hz: 1_700, seconds: 0.01, level: 0.5 },
  },
  /** A small turned piece of wood. */
  wood: {
    hz: 610,
    modes: [[0.36, 0.55, 0.09], [1, 1, 0.095], [1.73, 0.3, 0.06], [2.57, 0.5, 0.055], [3.6, 0.24, 0.04], [4.64, 0.28, 0.034], [6.98, 0.16, 0.022], [9.6, 0.08, 0.014]],
    contact: { hz: 3_400, seconds: 0.007, level: 0.45 },
  },
  /** A weighted chess piece on its felt, on an inlaid board. */
  chessman: {
    hz: 940,
    modes: [[0.12, 0.35, 0.13], [0.19, 0.9, 0.11], [0.42, 0.5, 0.065], [0.71, 0.35, 0.05], [1, 0.8, 0.055], [1.62, 0.36, 0.04], [2.2, 0.42, 0.034], [3.9, 0.24, 0.022], [6.1, 0.12, 0.014]],
    contact: { hz: 2_700, seconds: 0.008, level: 0.4 },
  },
  /** A checker of «طاولة»: a thick disc of wood on an inlaid box. */
  checker: {
    hz: 780,
    modes: [[0.24, 0.7, 0.12], [0.51, 0.55, 0.08], [1, 1, 0.062], [1.58, 0.5, 0.045], [2.31, 0.5, 0.032], [3.6, 0.3, 0.022], [5.4, 0.2, 0.014]],
    contact: { hz: 3_900, seconds: 0.006, level: 0.7 },
  },
  /** A die of bone. */
  bone: {
    hz: 2_050,
    modes: [[0.38, 0.45, 0.045], [1, 1, 0.042], [1.44, 0.6, 0.034], [2.2, 0.5, 0.024], [3.3, 0.28, 0.015]],
    contact: { hz: 6_200, seconds: 0.004, level: 0.6 },
  },
  /** A bead of coloured glass. */
  glass: {
    hz: 1_568,
    modes: [[1, 1, 0.55], [2.32, 0.5, 0.32], [2.74, 0.2, 0.26], [4.25, 0.28, 0.17], [6.63, 0.14, 0.09], [8.9, 0.07, 0.05]],
    contact: { hz: 6_800, seconds: 0.004, level: 0.3 },
  },
  /** A cowrie. */
  shell: {
    hz: 2_350,
    modes: [[0.41, 0.3, 0.05], [1, 1, 0.07], [1.36, 0.45, 0.05], [1.83, 0.7, 0.048], [2.95, 0.42, 0.03], [4.3, 0.22, 0.018]],
    contact: { hz: 5_600, seconds: 0.005, level: 0.6 },
  },
  /** The sweets tin. */
  tin: {
    hz: 740,
    modes: [[0.38, 0.4, 0.2], [1, 1, 0.42], [1.47, 0.75, 0.36], [2.09, 0.65, 0.28], [2.56, 0.5, 0.22], [3.39, 0.45, 0.17], [4.6, 0.32, 0.12], [6.1, 0.22, 0.09], [8.3, 0.12, 0.06]],
    contact: { hz: 5_000, seconds: 0.006, level: 0.45 },
  },
  /** A boiled sweet landing on another. */
  sweet: {
    hz: 1_180,
    modes: [[0.3, 0.6, 0.075], [0.62, 0.3, 0.06], [1, 1, 0.06], [1.8, 0.3, 0.04], [2.6, 0.45, 0.032], [4.9, 0.22, 0.018], [7.4, 0.1, 0.01]],
    contact: { hz: 4_200, seconds: 0.006, level: 0.45 },
  },
  /** A copper pot in the kitchen of «برسيس». */
  copper: {
    hz: 523,
    modes: [[0.5, 0.45, 1.5], [1, 1, 1.7], [1.51, 0.5, 1.2], [2.03, 0.5, 0.95], [2.74, 0.42, 0.65], [3.76, 0.26, 0.42], [5.1, 0.16, 0.26], [7.2, 0.08, 0.14]],
    contact: { hz: 4_200, seconds: 0.006, level: 0.25 },
  },
  /** Two tea glasses touching. */
  teaGlass: {
    hz: 2_640,
    modes: [[1, 1, 0.9], [1.52, 0.18, 0.5], [2.35, 0.4, 0.45], [4.1, 0.2, 0.22], [5.3, 0.08, 0.12]],
    contact: { hz: 8_000, seconds: 0.003, level: 0.2 },
  },
  /** The drum, in the middle and at its edge. */
  dum: {
    hz: 88,
    bend: 0.8,
    modes: [[1, 1, 0.42], [1.59, 0.55, 0.22], [2.14, 0.4, 0.15], [2.65, 0.26, 0.1], [3.6, 0.2, 0.07], [5.2, 0.12, 0.045]],
    contact: { hz: 1_100, seconds: 0.016, level: 0.35 },
  },
  tak: {
    hz: 430,
    modes: [[0.5, 0.35, 0.07], [1, 0.8, 0.1], [1.59, 1, 0.08], [2.14, 0.75, 0.065], [2.65, 0.65, 0.055], [3.5, 0.45, 0.04], [5.1, 0.3, 0.026], [7.4, 0.18, 0.017]],
    contact: { hz: 4_200, seconds: 0.016, level: 0.8 },
  },
  /** The little cymbals of a riq. */
  jingle: {
    hz: 5_300,
    modes: [[1, 1, 0.16], [1.19, 0.8, 0.13], [1.43, 0.7, 0.12], [1.71, 0.6, 0.1], [2.04, 0.45, 0.08], [2.5, 0.35, 0.06]],
    contact: { hz: 9_000, seconds: 0.03, level: 0.5 },
  },
} satisfies Record<string, Struck>;

/** How long the recording of a fall is. */
export const FALL_S = 0.2;

/** Things that slide. */
const SLID = {
  /** One card leaving a hand or a pack. */
  flick: { from: 4_600, to: 1_700, q: 0.6, seconds: 0.085, rise: 0.12, grit: 0.45 },
  /** Four cards gathered up. */
  sweep: { from: 800, to: 2_800, q: 0.7, seconds: 0.32, rise: 0.5, grit: 0.4 },
  /** A page turned. */
  page: { from: 1_700, to: 4_000, q: 0.6, seconds: 0.19, rise: 0.55, grit: 0.6 },
  /** Woven cloth unrolled. */
  unroll: { from: 380, to: 1_050, q: 0.9, seconds: 0.7, rise: 0.5, grit: 0.8 },
  /** A lid along the rim of its tin. */
  lid: { from: 1_200, to: 2_900, q: 4.5, seconds: 0.45, rise: 0.35, grit: 0.7 },
  /** Something small falling past the front of the tin. */
  fall: { from: 2_600, to: 1_100, q: 1.8, seconds: FALL_S, rise: 0.85, grit: 0.3 },
  /** Felt over wood. */
  felt: { from: 700, to: 1_100, q: 0.8, seconds: 0.16, rise: 0.4, grit: 0.4 },
} satisfies Record<string, Rushed>;

/** Things that sing: `hz` is the pitch they are asked for. */
const SUNG = {
  oud: (hz: number) => plucked(hz, 2.1),
  bell: (hz: number) =>
    struck({
      hz,
      modes: [[0.5, 0.28, 1.5], [1, 1, 1.7], [2, 0.26, 1.1], [2.76, 0.34, 0.8], [4.1, 0.1, 0.5], [5.4, 0.15, 0.35], [8.9, 0.05, 0.16]],
      contact: { hz: hz * 5, seconds: 0.004, level: 0.16 },
    }),
  /** A tooth of a music box. */
  tine: (hz: number) =>
    struck({
      hz,
      modes: [[0.5, 0.12, 0.5], [1, 1, 1.4], [2.01, 0.16, 0.7], [3.02, 0.06, 0.4], [6.27, 0.24, 0.16], [9.1, 0.1, 0.08]],
      contact: { hz: 5_200, seconds: 0.003, level: 0.22 },
    }),
} satisfies Record<string, (hz: number) => Ears>;

const VOWELS: readonly Vowel[] = [
  [700, 1_150],
  [330, 1_950],
  [380, 900],
  [520, 1_650],
];

export type Lead = keyof typeof SUNG;
export type Material = keyof typeof HIT | keyof typeof SLID | Lead | 'voice';

/** One recording, and how much faster than recorded it plays to come out at the pitch asked for. */
interface Take {
  key: string;
  rate: number;
  record: () => Ears;
}

/** How many times each thing is hit or slid for the recording, so that two cards in a row are two cards. */
export const TAKES = 4;

/** Strings and bells are recorded four semitones apart at most: a recording played much faster no longer sounds like its own size. */
const NEAR = 3;

const isKey = <T extends object>(of: T, key: PropertyKey): key is keyof T => key in of;

/** The recording for a material at a pitch: its own, when none is asked for. `kind` is which take of it, or for a voice the vowel. */
export function takeOf(material: Material, hz?: number, kind = 0): Take {
  if (isKey(HIT, material)) {
    const body: Struck = HIT[material];
    return { key: `${material}:${kind % TAKES}`, rate: (hz ?? body.hz) / body.hz, record: () => struck(body, kind % TAKES) };
  }
  if (isKey(SLID, material)) {
    const body: Rushed = SLID[material];
    return { key: `${material}:${kind % TAKES}`, rate: hz ? hz / body.from : 1, record: () => rushed(body, kind % TAKES) };
  }
  const pitch = hz ?? 220;
  if (material === 'voice') {
    // One throat for each speaker: their pitch is the recording's own, and a syllable only leans off it.
    const own = 2 ** (Math.round(Math.log2(pitch) * 4) / 4);
    return { key: `voice:${Math.round(own)}:${kind}`, rate: pitch / own, record: () => murmured(own, VOWELS[kind % VOWELS.length], 0.085) };
  }
  const recorded = 2 ** (Math.round(Math.log2(pitch) * NEAR) / NEAR);
  return { key: `${material}:${Math.round(recorded)}`, rate: pitch / recorded, record: () => SUNG[material](recorded) };
}
