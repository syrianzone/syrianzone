import { playNotes, whenAwake, type Note } from './gameAudio';
import { FALL_S, type Material } from './soundBank';
import { pitch, soundWorld, worldNamed, type SoundWorld, type SoundWorldName } from './soundWorlds';

// What happens in a game, as it is heard: a few touches of its own materials,
// harder for a bigger moment, from where on the table it happens, and never
// quite the same twice.

/** What there is to know about a moment; a sound uses what it needs. */
export interface Moment {
  /** What it counts: steps walked, rows fallen, tricks taken. */
  value?: number;
  /** How hard: 0 for a card slid down, 1 for one slapped on the table. */
  force?: number;
  /** Where on the table, −1 left to 1 right. */
  pan?: number;
}

interface Scene extends Required<Moment> {
  name: SoundWorldName;
  world: SoundWorld;
}
type Draw = (scene: Scene) => Note[];

/** A hand never does the same thing twice: up to `by` more or less. */
const vary = (value: number, by: number): number => value * (1 + (Math.random() * 2 - 1) * by);
const hit = (material: Material, gain: number, at = 0, hz?: number, pan?: number): Note => ({ material, gain, at, hz, pan });
const times = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

/** Below this a small speaker has nothing left of a string. */
const LOWEST_HZ = 90;

/** Notes of the game's own scale on its own instrument, one after the other as a hand plays them: not all as hard, not on the clock, and the last one with its octave below. */
const phrase = ({ world }: Scene, degrees: readonly number[], step: number, gain: number, at = 0): Note[] => {
  const last = degrees.length - 1;
  const notes = degrees.map((degree, i) => {
    const hard = gain * world.leadLevel * (i % 2 && i < last ? 0.84 : 1);
    return hit(world.lead, vary(hard, 0.08), at + i * step + (i ? Math.random() * 0.007 : 0), pitch(world.maqam, world.root, degree), last ? 0.4 * (i / last) - 0.2 : 0);
  });
  const end = notes[last];
  return last && end.hz && end.hz / 2 > LOWEST_HZ ? [...notes, { ...end, hz: end.hz / 2, gain: end.gain * 0.5, pan: 0 }] : notes;
};

const touch = ({ world }: Scene, gain: number, at = 0, higher = 1): Note => hit(world.touch, gain * world.touchLevel, at, world.touchHz && world.touchHz * higher);

/** A chess piece set down, from a pawn (0) to the king (1). */
const placed = (force: number, at = 0): Note[] => [
  hit('chessman', 0.44 + 0.2 * force, at, vary(1_060 - 330 * force, 0.03)),
  hit('felt', 0.05, at + 0.012),
];

const shells = (count: number, gain: number, from: number, spread: number): Note[] =>
  times(count, (i) => hit('shell', vary(gain * (1 - i / (count * 1.5)), 0.25), from + spread * (i / count) ** 1.5, vary(2_350, 0.22), Math.random() * 0.8 - 0.4));

/** What falls with the pieces when a match is won, in each game's own stuff. */
const SHOWER: Record<SoundWorldName, () => Note[]> = {
  tarneeb: () => times(14, (i) => hit('flick', 0.07, 0.8 + i * 0.045, vary(4_600, 0.2), (i / 13) * 1.2 - 0.6)),
  trix: () => times(14, (i) => hit('flick', 0.07, 0.8 + i * 0.045, vary(4_600, 0.2), 0.6 - (i / 13) * 1.2)),
  barsis: () => shells(16, 0.12, 0.8, 0.8),
  ludo: () => times(12, (i) => hit('glass', 0.045, 0.8 + i * 0.06, vary(2_600, 0.3), Math.random() * 1.4 - 0.7)),
  arbaa: () => times(16, (i) => hit('sweet', 0.09, 0.8 + 0.8 * (i / 16) ** 0.8, vary(1_250, 0.25), Math.random() * 1.2 - 0.6)),
  solitare: () => times(14, (i) => hit('sweet', 0.12, 0.8 + 0.9 * (i / 14) ** 0.8, vary(520, 0.2), Math.random() * 1.4 - 0.7)),
  2048: () => times(9, (i) => hit('sweet', 0.16, 0.8 + 0.95 * (i / 9) ** 0.8, vary(430, 0.25), Math.random() * 1.2 - 0.6)),
  microbus: () => times(12, (i) => hit('jingle', 0.09, 0.8 + i * 0.05, vary(2_400, 0.2), Math.random() * 1.2 - 0.6)),
  kahraba: () => times(10, (i) => hit('glass', 0.05, 0.8 + i * 0.07, vary(1_900, 0.25), Math.random() * 1.2 - 0.6)),
  chess: () => [...placed(1, 0.86), ...placed(0.2, 1.05)],
  // Sugared almonds poured out.
  siniyeh: () => times(18, (i) => hit('sweet', 0.09, 0.8 + 0.9 * (i / 18) ** 0.8, vary(1_700, 0.25), Math.random() * 1.4 - 0.7)),
  // Three glasses, and the spoons in them.
  tawla: () => times(9, (i) => hit('teaGlass', 0.07 * 0.9 ** i, 0.8 + i * 0.09, vary(2_500 + (i % 3) * 320, 0.04), ((i % 3) - 1) * 0.5)),
};

const step: Draw = (scene) => {
  const { value, name, world } = scene;
  // On glass a walk is a tune: every square is the next note.
  if (name === 'ludo') return [hit('glass', 0.12, 0, pitch(world.maqam, world.root * 2, Math.min(value - 1, 13)))];
  return [hit('wood', 0.32, 0, vary(560 * 1.022 ** Math.min(value, 24), 0.02)), hit('cloth', 0.18)];
};

const capture: Draw = ({ name }) => {
  if (name === 'ludo') return [hit('dum', 0.4), ...times(8, (i) => hit('glass', 0.11 * 0.86 ** i, i * 0.032, vary(3_100 * 0.86 ** i, 0.08), Math.random() - 0.5))];
  return [hit('wood', 0.34, 0, 700), hit('tak', 0.24, 0.004), hit('dum', 0.42, 0.01), hit('wood', 0.2, 0.06, 470), hit('sweep', 0.09, 0.05)];
};

const home: Draw = (scene) => {
  // One more note for every piece that is already there.
  const run = [0, 2, 4, 7, 9].slice(0, Math.min(scene.value, 4) + 1);
  if (scene.name === 'ludo') return phrase(scene, run, 0.075, 0.11);
  return [hit('copper', 0.15), hit('wood', 0.16, 0, 560), ...phrase(scene, run, 0.09, 0.15, 0.05)];
};

/** How a board is laid out, in step with its opening on the screen. */
const OPENING: Record<SoundWorldName, Draw> = {
  // The hand being dealt is the opening of a card table.
  tarneeb: () => [],
  trix: () => [],
  barsis: () => [hit('unroll', 0.12, 0.1), hit('copper', 0.04), ...times(8, (i) => hit('wood', 0.09, 0.74 + i * 0.056, vary(600, 0.1), (i % 4) * 0.3 - 0.45))],
  ludo: (scene) => phrase(scene, [0, 2, 4, 7], 0.11, 0.08, 0.18).map((note, i) => ({ ...note, pan: [-0.5, 0.5, 0.5, -0.5][i] })),
  arbaa: () => [hit('tin', 0.07, 0.02, 560), hit('lid', 0.13, 0.62), hit('tin', 0.17, 0.66, 700), hit('tin', 0.05, 1.3, 980)],
  // Twenty-eight cards out of the stock, each as it lands (`sz-solo-deal`).
  solitare: () => times(7, (row) => times(7 - row, (i) => hit('flick', vary(0.13, 0.2), 0.16 + (row * 8 + i) * 0.021, vary(4_400, 0.08), (row + i - 3) / 5))).flat(),
  // The tray set down, and the first two bars poured into it.
  2048: () => [hit('board', 0.26, 0.05, 120), hit('wood', 0.12, 0.06, 300), hit('sweet', 0.2, 0.32, 470), hit('sweet', 0.2, 0.43, 400)],
  microbus: () => [hit('tin', 0.2, 0.05, 240), hit('dum', 0.3, 0.06)],
  // The breaker of the house, lifted.
  kahraba: () => [hit('tak', 0.3, 0.05, 420), hit('board', 0.3, 0.055, 150), hit('glass', 0.05, 0.2, 2_600)],
  chess: () => [hit('board', 0.2, 0, 130), hit('felt', 0.12, 0.05), ...times(8, (i) => hit('chessman', 0.08, 0.24 + i * 0.05, vary(1_000, 0.1), i % 2 ? 0.35 : -0.35))],
  // The shutter of the shop goes up, the cells of the tray fall into place, and three pieces are laid out.
  siniyeh: () => [
    ...times(12, (i) => hit('tin', vary(0.055, 0.3), 0.12 + i * 0.05, 280 + i * 30)),
    hit('board', 0.2, 0.74, 150),
    ...times(9, (i) => hit('sweet', 0.045, 0.66 + i * 0.045, 900 + i * 70, i / 9 - 0.45)),
    ...times(3, (i) => hit('flick', 0.09, 0.78 + i * 0.08, vary(3_200, 0.1), i * 0.4 - 0.4)),
    hit('glass', 0.05, 1.3, 2_350),
  ],
  // The box is opened on the table and the pieces are pushed out of it.
  tawla: () => [hit('board', 0.3, 0, 128), hit('copper', 0.05, 0.02, 900), hit('board', 0.24, 0.26, 160), ...times(12, (i) => hit('checker', vary(0.1, 0.3), 0.36 + i * 0.045, vary(760, 0.12), Math.random() - 0.5))],
};

/** Two dice knocking inside a closed hand. */
const rattle: Draw = () => times(4, (i) => hit('bone', vary(0.13, 0.4), i * 0.034 + Math.random() * 0.014, vary(2_300, 0.16), Math.random() * 0.3 - 0.15));

/** Two dice over an inlaid board: they fall, bounce lower each time, and the wood under them answers. */
const bones: Draw = ({ pan }) =>
  [0, 1].flatMap((die) =>
    [0.1, 0.24, 0.35, 0.44, 0.51, 0.57, 0.61].flatMap((at, i) => {
      const when = at + die * 0.05 + Math.random() * 0.02;
      const less = 0.74 ** i;
      return [hit('bone', vary(0.34 * less, 0.2), when, vary(1_900 - die * 260, 0.09), (die - 0.5) * 0.4 + pan * 0.3), hit('board', 0.2 * less, when + 0.002, vary(245, 0.08))];
    }),
  );

/** A checker slammed onto its point, as it is done where people watch: the snap, the wood of the box, the table. */
const checker = (force: number, at = 0): Note[] => [
  hit('checker', 0.42 + 0.22 * force, at, vary(820 - 110 * force, 0.04)),
  hit('board', 0.3 + 0.3 * force, at + 0.002, vary(182, 0.05)),
  hit('tak', 0.08 + 0.12 * force, at, vary(520, 0.06)),
];

const SOUNDS = {
  /** A button. */
  tap: (scene) => [touch(scene, 0.17)],
  /** The rules opened like a book. */
  page: () => [hit('page', 0.15)],
  open: (scene) => OPENING[scene.name](scene),

  /** A card put down: it leaves the hand, its edge snaps, and it meets the cloth. One that cuts, or ends the hand, is slapped on the table. */
  card: ({ force }) => [
    hit('flick', 0.2 + 0.1 * force, 0, vary(4_600, 0.12)),
    hit('snap', 0.24 + 0.2 * force, 0.07, vary(1_180, 0.1)),
    hit('cloth', 0.34 + 0.28 * force, 0.075, vary(128, 0.08)),
    ...(force > 0.6 ? [hit('board', 0.36 * force, 0.077, vary(172, 0.05)), hit('tak', 0.16 * force, 0.075, 320), hit('dum', 0.13 * force, 0.078, 80)] : []),
  ],
  /** A hand dealt: thirteen cards across the table, then squared up. */
  deal: () => [
    ...times(13, (i) => [hit('flick', vary(0.14, 0.15), i * 0.042, vary(4_300 + i * 60, 0.06), i / 12 - 0.5), hit('snap', vary(0.05, 0.3), i * 0.042 + 0.012, vary(1_300, 0.1), i / 12 - 0.5)]).flat(),
    ...[0.62, 0.72].flatMap((at) => [hit('cloth', 0.16, at), hit('snap', 0.07, at, vary(860, 0.05)), hit('board', 0.08, at)]),
  ],
  /** A finished trick gathered up. `value` is how many the reader's side has when it is theirs: each one a note higher. */
  sweep: (scene) => [hit('sweep', 0.19), ...times(3, (i) => hit('flick', 0.07, 0.06 + i * 0.05, vary(3_600, 0.1), 0.3 - i * 0.3)), hit('cloth', 0.16, 0.24), ...(scene.value > 0 ? phrase(scene, [Math.min(scene.value - 1, 14)], 0, 0.15, 0.14) : [])],
  /** A bid is knocked on the table, higher for a higher one; a bold one twice, with the drum. */
  bid: ({ value, force }) => [
    hit('board', 0.5, 0, vary(196 * 1.035 ** value, 0.02)),
    hit('wood', 0.1, 0.001, vary(330 * 1.035 ** value, 0.03)),
    ...(force > 0.6 ? [hit('board', 0.4, 0.11, 230 * 1.035 ** value), hit('dum', 0.4, 0.11)] : []),
  ],
  /** A pass is a flat hand on the cloth. */
  pass: () => [hit('cloth', 0.38, 0, vary(118, 0.05)), hit('board', 0.2, 0, 150)],
  /** The trump or the contract is named. */
  named: (scene) => [hit('dum', 0.36), hit('tak', 0.13, 0.2), hit('jingle', 0.03, 0.2), ...phrase(scene, [0, 2, 4], 0.1, 0.17)],

  /** تركس: the crown comes down on whoever has the kingdom now. */
  crowned: (scene) => [hit('dum', 0.3), hit('tak', 0.12, 0.17), hit('dum', 0.34, 0.34), hit('jingle', 0.05, 0.34), ...phrase(scene, [0, 2, 4, 7], 0.1, 0.12, 0.6)],

  /** تركس: the coin pressed onto a card. */
  seal: () => [hit('copper', 0.17), hit('tak', 0.16, 0.004), hit('cloth', 0.24, 0.01)],
  /** تركس: the doubled cards, `value` of them, turn over one after the other (`sz-dbl-turn`), and the drum doubles its beat. */
  doubled: (scene) => {
    const last = (Math.max(scene.value, 1) - 1) * 0.09;
    return [
      ...times(Math.max(scene.value, 1), (i) => hit('flick', 0.24, 0.1 + i * 0.09, vary(4_400, 0.08))),
      ...[0.24, 0.48].map((at) => hit('dum', 0.38, last + at)),
      ...[0.36, 0.6].map((at) => hit('tak', 0.16, last + at)),
      hit('copper', 0.12, last + 0.24),
      ...phrase(scene, [0, 4, 7], 0.12, 0.11, last + 0.24),
    ];
  },

  /** Online: the turn has come. */
  turn: (scene) => phrase(scene, [4, 7], 0.12, 0.13),
  /** Online: the last seconds, `value` left, each a little higher. */
  tick: (scene) => [touch(scene, 0.34 + 0.05 * (5 - scene.value), 0, 1.06 ** (5 - scene.value)), hit('board', 0.3, 0, 240)],
  /** Online: somebody sat down. */
  joined: (scene) => [hit('dum', 0.26), ...phrase(scene, [0, 2, 4], 0.09, 0.14)],
  /** Online: a word from across the table. */
  message: () => [hit('teaGlass', 0.05, 0, 1_900), hit('teaGlass', 0.05, 0.09, 2_400)],

  /** Six cowries shaken, thrown on the cloth and settling; a throw that enters a piece is sung. */
  shells: (scene) => [
    ...shells(5, 0.08, 0, 0.16),
    hit('cloth', 0.24, 0.19),
    ...shells(15, 0.22, 0.19, 0.5),
    ...(scene.force > 0.6 ? phrase(scene, [0, 2, 4], 0.09, 0.14, 0.82) : []),
  ],
  /** A die tumbling over glass; a six rings. */
  dice: (scene) => [
    ...[0, 0.1, 0.19, 0.27, 0.34, 0.4, 0.45].flatMap((at, i) => [
      hit('wood', 0.19 - i * 0.019, at, vary(980 + (i % 2) * 190, 0.05), 0.3 - i * 0.05),
      hit('glass', 0.05, at, vary(1_180, 0.06)),
    ]),
    ...(scene.value === 6 ? phrase(scene, [4, 7], 0.09, 0.12, 0.6) : []),
  ],
  /** A piece moves one square; `value` counts the squares. */
  step,
  capture,
  /** A piece is home; `value` is how many are. */
  home,

  /** A sweet falls `value` rows past the front of the tin, onto the tin itself or onto the ones below. */
  drop: ({ value }) => {
    const rows = Math.max(value, 1);
    const land = 0.09 + rows * 0.035;
    return [
      // It ends where the sweet lands; a short way is gone faster.
      hit('fall', 0.07, Math.max(0, land - FALL_S), 2_600 * Math.max(1, FALL_S / land)),
      ...times(rows - 1, (i) => hit('tin', 0.022, 0.12 + i * 0.035, 1_900)),
      ...(rows >= 6 ? [hit('tin', 0.2, land, vary(740, 0.02)), hit('sweet', 0.22, land)] : [hit('sweet', 0.36, land, vary(1_100 * 1.05 ** (5 - rows), 0.03)), hit('tin', 0.04, land, 620)]),
      hit('sweet', 0.11, land + 0.085, 1_320),
    ];
  },
  /** Four in a row light up one after the other (`sz-tin-won`). */
  line: (scene) => phrase(scene, [0, 2, 4, 7], 0.13, 0.2, 0.36),
  /** The bottom of the tin opens. */
  empty: () => [hit('tin', 0.14, 0, 520), ...times(14, (i) => hit('sweet', vary(0.16, 0.4), 0.05 + 0.5 * (i / 14) ** 0.8, vary(1_180, 0.2), Math.random() - 0.5))],

  /** Chess: a piece set down, heavier for a bigger one. */
  move: ({ force }) => placed(force),
  /** Chess: one piece knocks another off its square. */
  take: ({ force }) => [hit('chessman', 0.24, 0, vary(1_320, 0.04)), ...placed(Math.max(force, 0.35), 0.075)],
  castle: () => [...placed(1), hit('felt', 0.1, 0.07), ...placed(0.6, 0.17)],
  /** Chess: the half step above the first note, and back. */
  check: (scene) => [...placed(scene.force), ...phrase(scene, [8, 7], 0.12, 0.17, 0.07)],
  promotion: (scene) => [...placed(0.8), ...phrase(scene, [0, 2, 4, 7], 0.08, 0.16, 0.07)],
  undo: (scene) => [hit('felt', 0.18), ...phrase(scene, [2, 0], 0.09, 0.1, 0.04)],

  /** A card goes home and an orange grows, `value` from the ace up: every one the next note, and a full tree rings. */
  fruit: (scene) => [
    hit('flick', 0.13, 0, vary(4_200, 0.1)),
    hit('sweet', 0.12, 0.05, vary(520, 0.06)),
    ...phrase(scene, scene.value >= 13 ? [7, 9, 11, 14] : [Math.max(scene.value - 1, 0)], 0.08, 0.14, 0.05),
  ],

  /** Bars slide in their tray, and come to rest against its edge. */
  slide: () => [hit('felt', 0.18), hit('sweet', 0.09, 0.1, vary(330, 0.08))],
  /** Two bars are pressed into one, as the slide lands: `value` climbs the scale with the number, and more than one pair (`force`) sounds two notes. */
  merge: (scene) => [
    hit('felt', 0.12),
    hit('sweet', 0.24, 0.1, vary(520 * 0.95 ** scene.value, 0.04), scene.pan),
    ...phrase(scene, scene.force ? [scene.value, scene.value + 2] : [scene.value], 0.055, 0.16, 0.1),
  ],
  /** The highest bar so far gets the seal of the soap maker: a blow of the mallet, and the scale from its note up. */
  stamp: (scene) => [
    hit('felt', 0.12),
    hit('dum', 0.44, 0.1),
    hit('copper', 0.13, 0.1),
    hit('wood', 0.26, 0.105, 380),
    ...phrase(scene, [0, 2, 4, 7].map((up) => scene.value + up - 4), 0.075, 0.15, 0.16),
  ],

  /** «صينية الحلو»: a piece taken off the shelf. */
  lift: () => [hit('flick', 0.1, 0, vary(3_200, 0.1)), hit('sweet', 0.08, 0.01, vary(980, 0.08))],
  /** A piece set down on the tray, `value` cells of it: a larger one is deeper. */
  lay: ({ value }) => [
    hit('sweet', 0.3, 0, vary(1_050 * 0.93 ** value, 0.04)),
    hit('tin', 0.05 + 0.008 * value, 0.004, vary(420 - 14 * value, 0.05)),
    hit('board', 0.1 + 0.02 * value, 0.006, vary(220 - 8 * value, 0.05)),
  ],
  /** The knife goes along a full line, and the scale goes up with the combo. */
  cut: (scene) => [
    hit('sweep', 0.13, 0.05),
    ...times(8, (i) => hit('sweet', 0.09, 0.08 + i * 0.032, vary(900 * 1.05 ** i, 0.03), (i - 3.5) / 9)),
    hit('copper', 0.08, 0.34, 1_300),
    ...phrase(scene, [0, 2, 4, ...(scene.force > 0 ? [7] : [])].map((up) => Math.min(scene.value - 1, 8) + up), 0.07, 0.17, 0.12),
  ],
  /** A customer has their box: the ribbon, the till, and the coins. */
  sold: ({ value }) => [
    hit('flick', 0.16, 0.42, 2_600),
    hit('copper', 0.14, 0.5, 1_560),
    ...times(3 + value * 2, (i) => hit('jingle', vary(0.07, 0.3), 0.54 + i * 0.06, vary(4_800, 0.1), 0.3 - i * 0.08)),
  ],
  /** The little bell over the door of the shop. */
  door: () => [hit('glass', 0.07, 0, 2_350), hit('glass', 0.05, 0.11, 2_940), hit('glass', 0.03, 0.2, 2_350)],

  /** «طاولة»: the dice in a hand, and thrown. */
  rattle,
  bones,
  checker: ({ force }) => checker(force),
  /** A checker comes down on another and holds it: two pieces, then the bolt of a gate. */
  latch: () => [...checker(1), hit('checker', 0.3, 0.035, 640), hit('copper', 0.09, 0.15, 410), hit('tin', 0.2, 0.15, 520), hit('board', 0.34, 0.24, 120), hit('tin', 0.13, 0.25, 830)],
  /** A checker is knocked off its point and flies to the bar. */
  knock: () => [...checker(1), hit('checker', 0.36, 0.012, 1_020), hit('flick', 0.16, 0.06, 1_900), ...times(3, (i) => hit('checker', 0.17 * 0.6 ** i, 0.34 + i * 0.07, vary(900, 0.06)))],
  /** A checker laid on the others in the drawer: `value` of them are there, each a little higher. */
  off: (scene) => [hit('checker', 0.36, 0, 700 * 1.022 ** scene.value), hit('checker', 0.16, 0.05, 900), hit('board', 0.18, 0.004, 210), ...phrase(scene, [Math.min(scene.value - 1, 14)], 0, 0.09, 0.03)],

  /** A win: the drum, and a run up the game's scale to its first note. */
  win: (scene) => [
    ...[0, 0.46].map((at) => hit('dum', 0.5, at)),
    ...[0.115, 0.345, 0.69].map((at) => hit('tak', 0.2, at)),
    ...times(7, (i) => hit('jingle', vary(i % 2 ? 0.055 : 0.035, 0.2), i * 0.115, vary(5_300, 0.04), i % 2 ? 0.35 : -0.35)),
    ...phrase(scene, [0, 2, 4, 5, 6, 7], 0.115, 0.2),
    ...phrase(scene, [4, 7, 9], 0.02, 0.13, 0.7),
    ...SHOWER[scene.name](),
  ],
  /** The third win in a row and every one after it: the tune goes on, an octave up. */
  streak: (scene) => [...phrase(scene, [7, 9, 11, 14], 0.115, 0.13, 0.95), hit('dum', 0.4, 0.95), ...[1.18, 1.295].flatMap((at) => [hit('tak', 0.2, at), hit('jingle', 0.06, at)])],
  /** A loss, in «صبا»: the scale of a sad song. */
  loss: ({ world }) => [
    ...[4, 3, 2, 1, 0].map((degree, i) => hit(world.lead, (0.15 - i * 0.01) * world.leadLevel, i * 0.19, pitch('saba', world.root, degree))),
    hit('dum', 0.24, 0.76),
  ],
  draw: (scene) => phrase(scene, [4, 2, 4], 0.16, 0.13),
  /** A new place in the gathering: two glasses touch and the tea is poured, as the row shows it. */
  tea: () => [hit('teaGlass', 0.1, 0.92), hit('teaGlass', 0.07, 0.99, 2_840), hit('felt', 0.12, 1.3, 460), hit('felt', 0.13, 1.5, 560), hit('felt', 0.12, 1.7, 680)],
} satisfies Record<string, Draw>;

export type GameSound = keyof typeof SOUNDS;
export const GAME_SOUNDS = Object.keys(SOUNDS) as GameSound[];

/** The notes of a sound in a game's world; nothing is played. */
export function notesOf(name: SoundWorldName, sound: GameSound, { value = 0, force = 0, pan = 0 }: Moment = {}): Note[] {
  const draw: Draw = SOUNDS[sound];
  const notes = draw({ name, world: soundWorld(name), value, force, pan });
  return pan ? notes.map((note) => ({ ...note, pan: Math.max(-1, Math.min(1, (note.pan ?? 0) + pan)) })) : notes;
}

/** Everyone has their own throat, by portrait: مكدوس the deepest of the players, نور the lightest; then the two old men of «طاولة». */
const VOICES = [125, 158, 112, 176, 98, 138];
const SYLLABLE_S = 0.078;

/** Somebody at the table talks: a mumble as long as the line, which rises for a question and starts high for a shout. */
export function mumble(seat: number, text: string, pan = 0): Note[] {
  const count = Math.max(2, Math.min(7, Math.round(text.length / 4)));
  const asks = text.endsWith('؟');
  const shouts = text.endsWith('!');
  const own = VOICES[seat % VOICES.length];
  return times(count, (i) => {
    const share = i / (count - 1);
    const lean = asks ? 0.94 + 0.3 * share ** 3 : (shouts ? 1.22 : 1.06) - 0.2 * share;
    const letter = text.codePointAt(Math.floor(share * (text.length - 1))) ?? 0;
    return { material: 'voice', gain: (shouts ? 0.085 : 0.065) * (1 - 0.3 * share), at: i * SYLLABLE_S, hz: own * lean, kind: letter % 4, pan };
  });
}

/** What is also felt in the hand, on a phone that can: milliseconds on, off, on. Only what concerns whoever holds it. */
const TOUCH: Partial<Record<GameSound, number[]>> = {
  turn: [14],
  tick: [16],
  capture: [28],
  home: [12, 50, 12],
  rattle: [8],
  latch: [30, 40, 20],
  cut: [16],
  sold: [12, 40, 12],
  knock: [30],
  win: [18, 60, 18, 60, 45],
};

/** Two parts of a page may ask for the same sound for the same event. */
const REPEAT_S = 0.03;
/** How long a sound stays in the ear: heard again before that, it comes back softer. */
const TIRED_S = 0.6;
const heard = new Map<string, { at: number; often: number }>();

let place: SoundWorldName = 'tarneeb';

/** From here on sounds are those of this game. */
export function enterSoundWorld(slug: string): void {
  place = worldNamed(slug);
}

function play(key: string, notes: () => Note[], felt?: number[]): void {
  whenAwake((audio) => {
    const now = audio.currentTime;
    const before = heard.get(key);
    if (before && now - before.at < REPEAT_S) return;
    const often = 1 + (before ? before.often * Math.exp((before.at - now) / TIRED_S) : 0);
    heard.set(key, { at: now, often });
    playNotes(audio, notes(), soundWorld(place).room, now, 1 / (1 + 0.14 * (often - 1)));
    if (felt && 'vibrate' in navigator) navigator.vibrate(felt);
  });
}

/** Play a sound now, or as soon as the phone is awake; silent while muted. */
export function playSound(sound: GameSound, moment?: Moment): void {
  play(sound, () => notesOf(place, sound, moment), TOUCH[sound]);
}

/** Where a seat is heard from, the reader's being the first: at the bottom, then to the right and around. */
const SEAT_PAN = [0, 0.5, 0, -0.5];

/** Let whoever has this portrait be heard saying a line, from their seat at the table. */
export const playWords = (portrait: number, text: string, seat: number): void => play('words', () => mumble(portrait, text, SEAT_PAN[seat]));

/** The same for whoever has no seat, from anywhere between left and right. */
export const mumbled = (voice: number, text: string, pan: number): void => void play('words', () => mumble(voice, text, pan));

/** What a bid sounds like: from `bold` up it is knocked twice. */
export function bidMoment(said: { seat: number; value: number } | { seat: number; pass: true } | undefined, bold: number, me = 0): Moment | undefined {
  if (!said) return undefined;
  const value = 'value' in said ? said.value : 0;
  return { value, force: value >= bold ? 1 : 0, pan: SEAT_PAN[(said.seat - me + 4) % 4] };
}

/** A sweet dropped into a column, counted from the right, down to a row, counted from the top. */
export const dropMoment = (row: number, column: number): Moment => ({ value: row + 1, pan: (3 - column) / 6 });
