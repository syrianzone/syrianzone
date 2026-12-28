// What happens in the house, as it is heard: relays and plugs, a kettle, water in the pipes, and a whole street that
// shouts when the power is back.
import { oneOf } from '../microbus/chance';
import { joy, metal, wah } from '../microbus/busSounds';
import type { Desk, Vowel } from '../microbus/desk';
import type { PersonId } from './talk';

/** What there is to know about a moment; a sound uses what it needs. */
export interface HouseMoment {
  who?: PersonId;
  /** How many things are done tonight. */
  streak?: number;
}

const VOICES: Readonly<Record<PersonId, number>> = { grandma: 205, sister: 252, mother: 226, father: 104, neighbour: 118, brother: 152, aunt: 238 };
const VOWELS: readonly Vowel[] = ['a', 'e', 'o', 'u', 'i'];
/** «حجاز» from D: the notes a good night climbs. */
const LADDER = [294, 370, 440, 587, 740, 880, 1_175, 1_480];
/** The street: how high each of them shouts, and how late. */
const STREET = [
  [118, 0], [152, 0.05], [226, 0.02], [252, 0.1], [98, 0.13], [285, 0.17], [190, 0.22], [136, 0.27], [240, 0.31],
] as const;

const click = (desk: Desk, at: number, hz: number, loud: number): void => {
  desk.noise(at, 0.03, loud, hz, 1.2);
  desk.tone([[0, hz / 4], [0.04, hz / 9]], at, 0.05, loud * 0.7, 'triangle');
};

/** Something heavy falls into its place. */
function clunk(desk: Desk, at: number, loud: number): void {
  desk.tone([[0, 170], [0.2, 44]], at, 0.26, loud);
  desk.noise(at, 0.09, loud * 0.7, 1_300, 0.7, 260);
  metal(desk, at + 0.01, loud * 0.16);
}

/** «إجت!» from the whole street. */
function hurray(desk: Desk): void {
  for (const [hz, late] of STREET) {
    desk.throat([[0, hz * 1.1], [0.09, hz * 1.2]], 0.2 + late, 0.1, 0.09, 'i');
    desk.throat([[0, hz * 1.45], [0.12, hz * 1.75], [0.55, hz * 1.35]], 0.32 + late, 0.58, 0.12, 'a');
  }
  desk.noise(0.35, 1.5, 0.24, 1_150, 0.5, 900, { attack: 0.35 });
  for (let i = 0; i < 12; i++) desk.noise(0.85 + i * 0.1 + Math.random() * 0.05, 0.05, 0.16, 1_600 + Math.random() * 500, 0.9);
  joy(desk, 1, 0.045);
}

function speak(desk: Desk, who: PersonId): void {
  const hz = VOICES[who] * (0.96 + Math.random() * 0.08);
  const tones = oneOf([[1, 1.16, 1.05], [1.1, 0.95, 1.12, 0.9], [1.2, 1.32, 1.05], [0.95, 1.1, 1.25, 1]]);
  tones.forEach((tone, i) => desk.throat([[0, hz * tone * 0.94], [0.05, hz * tone], [0.13, hz * tone * 0.92]], i * 0.12, 0.135, 0.1, oneOf(VOWELS)));
}

/** Air and water in the pipes. */
function gurgle(desk: Desk, at: number, times: number, up: boolean): void {
  for (let i = 0; i < times; i++) {
    const hz = 240 + Math.random() * 260 + (up ? i * 26 : (times - i) * 22);
    desk.tone([[0, hz], [0.07, hz * 1.9]], at + i * 0.085 + Math.random() * 0.03, 0.085, 0.16);
  }
}

/** The bell of an old door: a bird. */
function bird(desk: Desk, at: number): void {
  for (let i = 0; i < 9; i++) desk.tone([[0, 2_500], [0.03, 3_500], [0.06, 2_700]], at + i * 0.072, 0.066, 0.05);
}

const puff = (desk: Desk, at: number): void => desk.noise(at, 0.3, 0.5, 1_900, 0.6, 320, { attack: 0.05 });

const SOUNDS = {
  voice: (desk, { who }) => speak(desk, who),
  night: (desk) => {
    [147, 220, 294].forEach((hz, i) => {
      desk.tone(hz, i * 0.17, 0.9, 0.13, 'triangle');
      desk.tone(hz * 2.01, i * 0.17, 0.4, 0.04, 'sawtooth');
    });
  },
  came: (desk) => {
    clunk(desk, 0, 0.85);
    desk.tone([[0, 52], [0.5, 104], [1.4, 100]], 0.04, 1.6, 0.22, 'triangle', { attack: 0.3, hold: 0.5 });
    LADDER.slice(0, 6).forEach((hz, i) => {
      desk.tone(hz, 0.06 + i * 0.055, 0.7, 0.13, 'triangle');
      desk.tone(hz * 2, 0.06 + i * 0.055, 0.35, 0.03);
    });
    hurray(desk);
  },
  went: (desk) => {
    clunk(desk, 0, 0.6);
    const dying = desk.filter('lowpass', 1_400);
    desk.lead(dying.frequency, 0, [[0, 1_400], [1.1, 110]]);
    dying.connect(desk.fx);
    for (const apart of [1, 1.012, 1.5]) desk.tone([[0, 330 * apart], [1.15, 38 * apart]], 0, 1.2, 0.13, 'sawtooth', { to: dying, hold: 0.55 });
    STREET.slice(0, 6).forEach(([hz, late]) => desk.throat([[0, hz * 1.3], [0.2, hz * 1.35], [0.85, hz * 0.72]], 0.5 + late, 0.9, 0.09, 'o'));
  },
  trembles: (desk) => {
    for (const at of [0, 0.13, 0.22, 0.5, 0.58, 0.95]) {
      desk.noise(at, 0.06, 0.28, 4_300, 1.4, 2_600);
      desk.tone(100, at, 0.09, 0.12, 'square', { hold: 0.8 });
    }
  },
  plug: (desk) => {
    click(desk, 0, 2_100, 0.5);
    click(desk, 0.05, 3_200, 0.35);
    desk.noise(0.055, 0.03, 0.16, 6_500, 2);
  },
  unplug: (desk) => {
    click(desk, 0, 1_500, 0.45);
    desk.tone([[0, 420], [0.08, 190]], 0.02, 0.09, 0.12, 'triangle');
  },
  done: (desk, { streak }) => {
    const hz = LADDER[Math.min(Math.max(streak, 1), LADDER.length) - 1];
    [1, 2, 3.01].forEach((part, i) => desk.tone(hz * part, 0, 0.9 - i * 0.22, 0.2 / (i + 1), i ? 'sine' : 'triangle'));
    desk.tone(hz * 1.5, 0.1, 0.8, 0.13, 'triangle');
  },
  /** The kettle is boiling. */
  whistle: (desk) => {
    for (const [hz, loud] of [[1_980, 0.07], [2_490, 0.05]] as const) desk.tone([[0, hz * 0.6], [0.35, hz], [0.9, hz * 1.03], [1.2, hz * 0.5]], 0.12, 1.2, loud, 'sine', { attack: 0.25, hold: 0.8 });
    desk.noise(0.1, 1.1, 0.14, 5_200, 1.2, 4_400, { attack: 0.3 });
  },
  trip: (desk) => {
    clunk(desk, 0, 1);
    desk.noise(0, 0.16, 0.6, 6_400, 0.8, 1_800);
    desk.tone([[0, 640], [0.5, 46]], 0.03, 0.55, 0.2, 'sawtooth', { hold: 0.4 });
    metal(desk, 0.16, 0.12);
  },
  stillHot: (desk) => desk.noise(0, 0.42, 0.34, 5_600, 1, 3_400, { attack: 0.03 }),
  lifted: (desk) => {
    for (const at of [0, 0.05]) click(desk, at, 900, 0.5);
    clunk(desk, 0.1, 0.8);
    desk.tone([[0, 60], [0.35, 118]], 0.14, 0.5, 0.22, 'triangle', { hold: 0.5 });
  },
  dropped: (desk) => clunk(desk, 0, 0.7),
  /** Strong current: everything in the house sings too high. */
  surge: (desk) => {
    for (const apart of [1, 1.017]) desk.tone([[0, 420 * apart], [1.6, 1_500 * apart], [2.2, 1_640 * apart]], 0, 2.3, 0.055, 'sawtooth', { attack: 0.2, hold: 0.85 });
    for (const at of [0, 0.36, 0.72, 1.08]) desk.tone(988, at, 0.17, 0.13, 'square', { hold: 0.8 });
  },
  burnt: (desk) => {
    desk.noise(0, 0.2, 0.7, 5_000, 0.7, 900);
    desk.tone([[0, 1_500], [0.3, 60]], 0, 0.32, 0.26, 'sawtooth');
    desk.noise(0.15, 0.9, 0.2, 6_200, 1, 4_200);
    wah(desk, 0.45, [[196, 0.6]]);
  },
  flat: (desk) => [784, 659, 523].forEach((hz, i) => desk.tone(hz, i * 0.15, 0.12, 0.08, 'square', { hold: 0.8 })),
  water: (desk) => {
    gurgle(desk, 0, 12, true);
    desk.noise(0.35, 1.3, 0.26, 1_500, 0.6, 2_800, { attack: 0.5 });
  },
  waterGone: (desk) => {
    gurgle(desk, 0, 7, false);
    desk.tone([[0, 300], [0.14, 90]], 0.66, 0.18, 0.25);
  },
  /** The pump swallows air. */
  dry: (desk) => {
    for (const at of [0, 0.24, 0.5]) desk.noise(at, 0.17, 0.4, 500, 1.6, 1_500, { attack: 0.06 });
  },
  rides: (desk) => {
    desk.tone(784, 0, 0.5, 0.16, 'triangle');
    desk.tone(622, 0.2, 0.7, 0.16, 'triangle');
    desk.noise(0.35, 0.6, 0.2, 380, 0.9, 700, { attack: 0.2 });
  },
  stuck: (desk) => {
    clunk(desk, 0, 0.7);
    for (let i = 0; i < 14; i++) metal(desk, 0.25 + i * 0.07, 0.11);
  },
  pull: (desk) => {
    for (const at of [0, 0.045, 0.09]) click(desk, at, 1_250, 0.4);
    desk.tone([[0, 210], [0.12, 290]], 0.02, 0.14, 0.09, 'sawtooth', { hold: 0.7 });
  },
  freed: (desk) => {
    desk.tone(1_047, 0, 0.6, 0.15, 'triangle');
    joy(desk, 0.25, 0.07);
  },
  knock: (desk) => {
    bird(desk, 0);
    for (const at of [0.85, 1.02, 1.19]) desk.tone([[0, 250], [0.07, 130]], at, 0.09, 0.5);
  },
  gift: (desk) => {
    LADDER.slice(1, 6).forEach((hz, i) => desk.tone(hz, i * 0.08, 0.5, 0.14, 'triangle'));
    joy(desk, 0.4, 0.07);
  },
  /** A candle is blown out. */
  strike: (desk) => {
    puff(desk, 0.15);
    wah(desk, 0.5, [[233, 0.3], [208, 0.6]]);
  },
  won: (desk) => {
    [0, 2, 3, 5].forEach((note, i) => desk.tone(LADDER[note], i * 0.12, 0.6, 0.18, 'triangle'));
    for (let i = 0; i < 9; i++) desk.noise(0.4 + i * 0.12, 0.05, 0.3, 1_700, 0.8);
    joy(desk, 0.5, 0.1);
  },
  over: (desk) => {
    puff(desk, 0);
    wah(desk, 0.5, [[233, 0.34], [220, 0.34], [196, 0.34], [185, 1.2]]);
  },
  record: (desk) => {
    joy(desk, 0.1, 0.14);
    joy(desk, 0.75, 0.1);
  },
} satisfies Record<string, (desk: Desk, moment: Required<HouseMoment>) => void>;

export type HouseSoundName = keyof typeof SOUNDS;
export const HOUSE_SOUNDS = Object.keys(SOUNDS) as HouseSoundName[];

export function playIn(desk: Desk, name: HouseSoundName, { who = 'mother', streak = 1 }: HouseMoment = {}): void {
  SOUNDS[name](desk, { who, streak });
}
