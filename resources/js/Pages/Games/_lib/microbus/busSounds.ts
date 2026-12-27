// What happens on the bus, as it is heard: people, paper, a door that slides, brakes and a hen.
import { oneOf } from './chance';
import type { Desk, Vowel } from './desk';
import type { Horns } from './horns';
import { RIDERS } from './riders';
import type { CarKind } from './writings';

/** What there is to know about a moment; a sound uses what it needs. */
export interface BusMoment {
  /** Who speaks, in `RIDERS`. */
  who?: number;
  /** Right answers in a row. */
  streak?: number;
  kind?: CarKind;
}
interface Stage extends Required<BusMoment> {
  desk: Desk;
  horns: Horns;
}

const VOWELS: readonly Vowel[] = ['a', 'e', 'o', 'u', 'i'];
/** The notes a run of right answers climbs. */
const LADDER = [294, 320, 349, 392, 440, 466, 523, 587, 640, 698, 784];
const PLAIN = { hold: 0.7 };

const pitchOf = (who: number): number => RIDERS[who].voice * (0.96 + Math.random() * 0.08);

/** Somebody says something: one sound for each of its `tones`. */
function speak(desk: Desk, who: number, tones: readonly number[], loud = 0.16): void {
  const hz = pitchOf(who);
  tones.forEach((tone, i) => desk.throat([[0, hz * tone * 0.94], [0.05, hz * tone], [0.13, hz * tone * 0.92]], i * 0.125, 0.14, loud, oneOf(VOWELS)));
}

function laugh(desk: Desk, who: number, at: number, times: number): void {
  const hz = pitchOf(who) * 1.35;
  for (let i = 0; i < times; i++) {
    desk.noise(at + i * 0.135, 0.05, 0.08, 1_500);
    desk.throat([[0, hz * (1.18 - i * 0.07)], [0.1, hz * (1 - i * 0.07)]], at + 0.02 + i * 0.135, 0.105, 0.17);
  }
}

const paper = (desk: Desk, at = 0): void => desk.noise(at, 0.09, 0.8, 2_600 + Math.random() * 900, 0.8, 5_200);

export const metal = (desk: Desk, at: number, loud: number): void =>
  [617, 1_129, 1_713, 2_480].forEach((hz, i) => desk.tone(hz, at, 0.16 - i * 0.025, loud / (i + 1.6), 'triangle'));

/** The door slides along its rail and shuts. */
function door(desk: Desk, at = 0): void {
  for (let i = 0; i < 9; i++) desk.noise(at + i * 0.045, 0.05, 0.1 + i * 0.012, 420 + i * 40, 0.9);
  desk.tone([[0, 150], [0.16, 58]], at + 0.44, 0.2, 0.5);
  metal(desk, at + 0.44, 0.13);
}

function brakes(desk: Desk, long: number): void {
  desk.tone([[0, 2_350], [long, 1_650]], 0, long, 0.045, 'triangle', { attack: 0.08, hold: 0.7 });
  desk.tone([[0, 2_410], [long, 1_700]], 0, long, 0.035, 'sine', { attack: 0.08, hold: 0.7 });
  desk.noise(long * 0.85, 0.5, 0.18, 4_200, 0.7, 2_200);
}

function cluck(desk: Desk, loud = 0.12): void {
  for (const at of [0, 0.13, 0.25]) desk.throat([[0, 520], [0.03, 430], [0.07, 360]], at, 0.08, loud, 'o');
  desk.throat([[0, 480], [0.09, 940], [0.22, 860], [0.36, 520]], 0.4, 0.38, loud * 1.25);
}

/** «زلغوطة». */
export function joy(desk: Desk, at: number, loud = 0.12): void {
  for (let i = 0; i < 17; i++) desk.throat([[0, i % 2 ? 930 : 1_130], [0.06, i % 2 ? 960 : 1_090]], at + i * 0.066, 0.075, loud, i % 2 ? 'u' : 'i');
  desk.throat([[0, 1_080], [0.12, 1_500], [0.24, 1_350]], at + 17 * 0.066, 0.26, loud, 'i');
}

/** A sad trumpet, a note after the other. */
export function wah(desk: Desk, from: number, notes: readonly (readonly [hz: number, long: number])[]): void {
  let at = from;
  for (const [hz, long] of notes) {
    const cup = desk.filter('bandpass', 500, 2.2);
    desk.lead(cup.frequency, at, [[0, 420], [long * 0.4, 1_250], [long, 380]]);
    cup.connect(desk.gain(2.2)).connect(desk.fx);
    desk.tone([[0, hz * 1.02], [long, hz * 0.95]], at, long, 0.17, 'sawtooth', { to: cup, attack: 0.03, hold: 0.75 });
    at += long * 0.86;
  }
}

function snore(desk: Desk, at: number): void {
  for (let i = 0; i < 13; i++) desk.noise(at + i * 0.045, 0.05, 0.34 + 0.2 * Math.sin((i / 13) * Math.PI), 260 + i * 9, 2.2);
  desk.tone([[0, 980], [0.45, 620]], at + 0.68, 0.5, 0.07, 'sine', { attack: 0.1, hold: 0.6 });
}

const SOUNDS = {
  pick: ({ desk }) => paper(desk),
  clear: ({ desk }) => desk.noise(0, 0.16, 0.7, 4_200, 0.8, 1_800),
  ask: ({ desk, who }) => speak(desk, who, [1, 1.16, 1.05]),
  board: ({ desk, who }) => speak(desk, who, [1.1, 0.95], 0.11),
  door: ({ desk }) => door(desk),
  paid: ({ desk, streak }) => {
    const hz = LADDER[Math.min(Math.max(streak, 1), LADDER.length) - 1];
    desk.tone(hz, 0, 0.3, 0.22, 'triangle');
    desk.tone(hz * 1.5, 0.07, 0.36, 0.15, 'triangle');
    desk.tone(hz * 3, 0.07, 0.2, 0.04);
    paper(desk);
  },
  short: ({ desk }) => {
    desk.tone([[0, 230], [0.13, 200]], 0, 0.14, 0.09, 'square', PLAIN);
    desk.tone([[0, 190], [0.2, 155]], 0.13, 0.22, 0.09, 'square', PLAIN);
  },
  empty: ({ desk }) => void desk.tone([[0, 260], [0.12, 220]], 0, 0.13, 0.1, 'square', { hold: 0.6 }),
  strike: ({ desk }) => {
    brakes(desk, 0.45);
    wah(desk, 0, [[233, 0.3], [208, 0.55]]);
  },
  bumpSoon: ({ desk }) => {
    for (const at of [0, 0.16]) desk.tone(520, at, 0.1, 0.15, 'triangle');
  },
  bump: ({ desk }) => {
    desk.tone([[0, 125], [0.32, 40]], 0, 0.34, 0.75);
    desk.noise(0, 0.24, 0.45, 700, 0.6, 200);
    metal(desk, 0.05, 0.12);
    metal(desk, 0.21, 0.1);
    desk.tone([[0, 170], [0.2, 58]], 0.2, 0.24, 0.35);
    [0, 5, 9].forEach((who, i) => desk.throat([[0, pitchOf(who) * 1.5], [0.34, pitchOf(who) * 0.95]], 0.1 + i * 0.03, 0.38, 0.13, 'o'));
  },
  /** A knock on the wall of the bus, and a word. */
  call: ({ desk, who }) => {
    for (const at of [0, 0.15]) {
      desk.tone([[0, 240], [0.08, 130]], at, 0.09, 0.4);
      metal(desk, at, 0.05);
    }
    speak(desk, who, [1.25, 1.35, 1.1]);
  },
  relay: ({ desk }) => {
    brakes(desk, 0.7);
    door(desk, 0.75);
  },
  missed: ({ desk }) => wah(desk, 0, [[262, 0.4]]),
  sleep: ({ desk }) => [0, 1.35, 2.7].forEach((at) => snore(desk, at)),
  woke: ({ desk, who }) => speak(desk, who, [1.2, 1.7, 1.5], 0.2),
  swap: ({ desk }) => {
    for (const at of [0, 0.12, 0.24]) desk.noise(at, 0.09, 0.2, 2_200 + at * 4_000, 0.9);
    [7, 5, 9].forEach((who, i) => desk.throat(pitchOf(who), 0.3 + i * 0.17, 0.12, 0.08, 'e'));
  },
  swapped: ({ desk }) => [0, 0.05, 0.1, 0.15].forEach((at) => paper(desk, at)),
  party: ({ desk }) => {
    joy(desk, 0.05);
    desk.tone([[0, 125], [0.3, 60]], 0, 0.3, 0.6);
    for (const at of [0, 0.14, 0.28]) desk.noise(at, 0.05, 0.3, 3_200, 1.1);
  },
  arrive: ({ desk }) => {
    brakes(desk, 0.8);
    door(desk, 0.85);
    [0, 3, 5, 7].forEach((note, i) => desk.tone(LADDER[note], 0.5 + i * 0.11, 0.42, 0.17, 'triangle'));
  },
  over: ({ desk }) => {
    brakes(desk, 0.9);
    door(desk, 1);
    wah(desk, 1.1, [[233, 0.34], [220, 0.34], [208, 0.34], [196, 1.1]]);
  },
  record: ({ desk }) => {
    joy(desk, 0.1, 0.14);
    joy(desk, 0.75, 0.1);
  },
  honk: ({ horns }) => horns.ours(),
  /** A car comes up behind. */
  car: ({ desk }) => desk.noise(0, 1.2, 0.6, 300, 0.7, 900, { attack: 0.4 }),
  /** It answers, and the bus laughs. */
  answered: ({ desk, horns, kind }) => {
    horns.theirs(kind, true);
    [2, 8, 4, 6].forEach((who, i) => laugh(desk, who, 0.5 + i * 0.17, 4 + (i % 2)));
  },
  carHorn: ({ horns, kind }) => horns.theirs(kind),
  noisy: ({ desk, who }) => speak(desk, who, [1.3, 1.1, 1.25, 0.9], 0.2),
  hen: ({ desk }) => cluck(desk),
  henCaught: ({ desk }) => {
    cluck(desk, 0.14);
    for (const at of [0.1, 0.18, 0.26]) paper(desk, at);
    desk.tone([[0, 400], [0.12, 1_100]], 0.62, 0.14, 0.2);
  },
  henGone: ({ desk }) => {
    desk.throat([[0, 620], [0.2, 880]], 0, 0.24, 0.16);
    desk.tone([[0, 420], [0.16, 120]], 0.26, 0.18, 0.3);
  },
  /** The dog on the shelf of the back window. */
  toy: ({ desk }) => void desk.tone([[0, 1_150], [0.07, 2_100], [0.2, 900]], 0, 0.22, 0.22, 'triangle', { hold: 0.6 }),
  driver: ({ desk }) => speak(desk, 7, [1, 1.1, 0.95, 1.05], 0.1),
} satisfies Record<string, (stage: Stage) => void>;

export type BusSoundName = keyof typeof SOUNDS;
export const BUS_SOUNDS = Object.keys(SOUNDS) as BusSoundName[];

export function playOn(desk: Desk, horns: Horns, name: BusSoundName, { who = 0, streak = 1, kind = 'van' }: BusMoment = {}): void {
  SOUNDS[name]({ desk, horns, who, streak, kind });
}
