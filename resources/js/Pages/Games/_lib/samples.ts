// Sounds worked out as numbers, one short recording each, for two ears. There are no
// files to download and nothing here touches an audio context, so a test can measure them.

export const RATE = 44_100;

/** One recording: what the left ear hears and what the right one does. */
export type Ears = readonly [left: Float32Array<ArrayBuffer>, right: Float32Array<ArrayBuffer>];

/** How many times quieter a mode is once it has rung for its time: 60 dB. */
const FADE = Math.log(1000);
/** Above this most speakers have nothing left to give. */
const TOP_HZ = 15_000;

/** Noise that comes out the same every time, and another for every seed. */
function noiseFrom(seed: number): () => number {
  let state = Math.imul(seed + 1, 2_654_435_761) >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

const silence = (length: number): Ears => [new Float32Array(length), new Float32Array(length)];

/** Pour one recording into another, from a moment on. */
function pour(into: Ears, from: Ears, level: number, at = 0): void {
  from.forEach((samples, ear) => {
    const out = into[ear];
    const end = Math.min(samples.length, out.length - at);
    for (let i = 0; i < end; i++) out[at + i] += samples[i] * level;
  });
}

function peakOf(ears: Ears): number {
  let most = 0;
  for (const samples of ears) for (let i = 0; i < samples.length; i++) most = Math.max(most, Math.abs(samples[i]));
  return most || 1;
}

/** As loud as a sample can be, and silent at its very end. */
function finished(ears: Ears): Ears {
  const peak = peakOf(ears);
  const shaped = (samples: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
    const tail = Math.min(samples.length, 220);
    const out = new Float32Array(samples.length);
    for (let i = 0; i < out.length; i++) out[i] = (samples[i] / peak) * Math.min(1, (out.length - 1 - i) / tail);
    return out;
  };
  return [shaped(ears[0]), shaped(ears[1])];
}

/** One pass of a state-variable filter: only a band around a pitch that may move. */
function band(source: Float32Array, hz: (share: number) => number, q: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(source.length);
  let [a, b, g] = [0, 0, 0];
  for (let i = 0; i < source.length; i++) {
    if (i % 32 === 0) g = Math.tan((Math.PI * Math.min(hz(i / source.length), TOP_HZ)) / RATE);
    const high = (source[i] - (1 / q + g) * a - b) / (1 + g / q + g * g);
    const middle = g * high + a;
    const low = g * middle + b;
    a = g * high + middle;
    b = g * middle + low;
    out[i] = middle;
  }
  return out;
}

/** How a thing rings: its pitch as a multiple of the lowest one, how loud, and for how many seconds. */
export type Mode = readonly [ratio: number, level: number, seconds: number];

export interface Struck {
  hz: number;
  modes: readonly Mode[];
  /** The touch itself, before anything rings: a burst of noise around a pitch. */
  contact: { hz: number; seconds: number; level: number };
  /** A skin is tighter just after it is hit: how much higher it starts. */
  bend?: number;
}

/** Nothing solid rings at one pitch: every mode is two, this far apart, that beat against each other. */
const APART = 0.0016;
/** How differently two hits of the same thing ring: in pitch, and in how loud each mode is. */
const UNLIKE = { hz: 0.012, level: 0.3 };
const ALIKE = { hz: 0, level: 0 };

interface Ringing {
  hz: number;
  modes: readonly Mode[];
  bend?: number;
  /** Zero for a body that only answers something that beats already. */
  apart?: number;
  unlike?: typeof UNLIKE;
  next?: () => number;
}

/** A body set ringing by whatever hits it, each of its modes a little nearer to one ear. */
function ring(blow: Float32Array, length: number, { hz, modes, bend = 0, apart = APART, unlike = ALIKE, next = noiseFrom(1) }: Ringing): Ears {
  const out = silence(length);
  const [one, other] = out;
  modes.forEach(([ratio, level, seconds], order) => {
    const own = hz * ratio * (1 + unlike.hz * next());
    const loud = level * (1 + unlike.level * next());
    // The lowest pitches have no side; above the first, the modes stand left and right of the middle in turn.
    const lean = own < 180 ? 0.06 : 0.35;
    const stand = own < 180 || !order ? 0 : (order % 2 ? 1 : -1) * 0.3;
    const fade = Math.exp(-FADE / (seconds * RATE));
    const end = Math.min(length, Math.ceil(blow.length + seconds * RATE));
    for (const side of apart ? [-1, 1] : [0]) {
      const pitch = own * (1 + side * apart);
      if (pitch > TOP_HZ) continue;
      const turn = (2 * Math.PI * pitch) / RATE;
      const gain = loud * Math.sin(turn) * 0.5;
      const [left, right] = [1 - side * lean - stand, 1 + side * lean + stand];
      let along = 2 * fade * Math.cos(turn);
      let [a, b] = [0, 0];
      for (let i = 0; i < end; i++) {
        if (bend && i % 16 === 0) along = 2 * fade * Math.cos(turn * (1 + bend * Math.exp((-45 * i) / RATE)));
        const y = along * a - fade * fade * b + (i < blow.length ? blow[i] * gain : 0);
        b = a;
        a = y;
        one[i] += y * left;
        other[i] += y * right;
      }
    }
  });
  return out;
}

/** A thing that is hit: wood, glass, tin, shell, a card, or the skin of a drum. The first `take` is exactly in tune, and every other is another hit of the same thing. */
export function struck({ hz, modes, contact, bend }: Struck, take = 0): Ears {
  const next = noiseFrom(Math.round(hz) * 7 + take);
  const touch = Math.ceil(RATE * contact.seconds);
  const burst = (): Float32Array => Float32Array.from({ length: touch }, (_, i) => next() * Math.exp((-FADE * i) / touch));
  const rough = burst();
  // One knock, and the scrape of two surfaces meeting, which the body colours too.
  const blow = rough.map((x, i) => (i === 0 ? 1 : 0) + x * contact.level * 0.12);
  const length = Math.ceil(RATE * (contact.seconds + Math.max(...modes.map(([, , seconds]) => seconds))));
  const out = ring(blow, length, { hz, modes, bend, next, unlike: take ? UNLIKE : ALIKE });
  const [middle, sides] = [rough, burst()].map((noise) => band(noise, () => contact.hz, 0.8));
  pour(out, [middle, middle], contact.level * 1.3);
  pour(out, [sides, sides.map((x) => -x)], contact.level * 0.6);
  return finished(out);
}

export interface Rushed {
  from: number;
  to: number;
  /** How narrow the band is: 0.5 is air, 3 is a slide with a pitch. */
  q: number;
  seconds: number;
  /** When it is loudest, as a share of its length. */
  rise: number;
  /** Small catches on the way: paper on paper, a lid along its rim. */
  grit?: number;
}

/** How many fibres catch in a second. */
const CATCHES = 3_600;

/** Air, paper or cloth: something that slides and is not hit. */
export function rushed({ from, to, q, seconds, rise, grit = 0 }: Rushed, take = 0): Ears {
  const length = Math.ceil(RATE * seconds);
  const next = noiseFrom(length + take * 977);
  const air = (): Float32Array => Float32Array.from({ length }, () => next() * (1 - 0.8 * grit) + (Math.abs(next()) < CATCHES / RATE ? next() ** 3 * 5 * grit : 0));
  const middle = air();
  const ear = (): Float32Array<ArrayBuffer> => {
    const own = air();
    const source = middle.map((x, i) => 0.8 * x + 0.6 * own[i]);
    const body = band(source, (share) => from * (to / from) ** share, q);
    // What is heard close by: the same slide, thinner and higher.
    const breath = band(source, (share) => 2.4 * from * (to / from) ** share, 0.7);
    return body.map((x, i) => {
      const share = i / length;
      return (x + 0.22 * breath[i]) * (share < rise ? (share / rise) ** 1.5 : ((1 - share) / (1 - rise)) ** 2);
    });
  };
  return finished([ear(), ear()]);
}

/** An oud's bowl: what it adds to the strings, and what is heard of it when it is knocked. */
const BOWL: readonly Mode[] = [
  [104, 0.9, 0.14],
  [198, 1, 0.11],
  [287, 0.7, 0.08],
  [412, 0.6, 0.07],
  [640, 0.42, 0.05],
  [930, 0.3, 0.04],
  [1_480, 0.2, 0.03],
  [2_350, 0.12, 0.02],
];

/** How much of a string's edge is lost each time round. */
const DULL = 0.3;

/** One string, from the quill to silence. */
function string(hz: number, seconds: number, length: number, seed: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(length);
  const period = RATE / hz - DULL;
  const size = Math.floor(period);
  const between = period - size;
  // It starts in the shape of the quill: noise, softened, and without the pitches that have a rest where it is plucked.
  const next = noiseFrom(seed);
  const line = new Float32Array(size + 1);
  let soft = 0;
  for (let i = 0; i <= size; i++) line[i] = soft += 0.62 * (next() - soft);
  const quill = Math.max(1, Math.round(size * 0.17));
  const shape = line.map((x, i) => x - line[(i + quill) % (size + 1)]);
  const keep = Math.exp(-FADE / (hz * seconds));
  let [at, last] = [0, 0];
  for (let i = 0; i < length; i++) {
    const following = at === size ? 0 : at + 1;
    const after = shape[following];
    const x = after + between * (shape[at] - after);
    const y = keep * ((1 - DULL) * x + DULL * last);
    last = x;
    shape[at] = y;
    at = following;
    out[i] = y;
  }
  return out;
}

/** A pair of strings tuned almost alike and plucked together, as on an oud: the quill meets one just before the other. */
export function plucked(hz: number, seconds: number): Ears {
  const length = Math.ceil(RATE * seconds);
  const first = string(hz * 2 ** (-2.5 / 1_200), seconds, length, Math.round(hz));
  const second = string(hz * 2 ** (2.5 / 1_200), seconds, length, Math.round(hz) + 1);
  const late = Math.round(0.006 * RATE);
  const strings = silence(length);
  const [one, other] = strings;
  for (let i = 0; i < length; i++) {
    const a = first[i];
    const b = i < late ? 0 : 0.8 * second[i - late];
    one[i] = a + 0.55 * b;
    other[i] = 0.55 * a + b;
  }
  const out = finished(strings);
  // The bowl rings with the strings: without it they are wire.
  const both = new Float32Array(length);
  for (let i = 0; i < length; i++) both[i] = out[0][i] + out[1][i];
  pour(out, finished(ring(both, length, { hz: 1, modes: BOWL, apart: 0 })), 0.42);
  pour(out, struck({ hz: 1, modes: BOWL, contact: { hz: 2_600, seconds: 0.007, level: 0.7 } }), 0.26);
  return finished(out);
}

/** The mouth: where the two loudest bands of a vowel are. */
export type Vowel = readonly [first: number, second: number];

/** One syllable of somebody mumbling; no words, only who it is. */
export function murmured(hz: number, [first, second]: Vowel, seconds: number): Ears {
  const length = Math.ceil(RATE * seconds);
  // The throat opens slowly and shuts fast.
  const throat = Float32Array.from({ length }, (_, i) => {
    const phase = ((i + 1) * (hz / RATE)) % 1;
    return (phase < 0.6 ? Math.sin((Math.PI * phase) / 0.6) ** 2 : 0) - 0.3;
  });
  const out = new Float32Array(length);
  for (const [formant, level, q] of [
    [first, 1, 7],
    [second, 0.5, 9],
    [2_700, 0.16, 8],
  ]) {
    band(throat, () => formant, q).forEach((x, i) => {
      out[i] += x * level;
    });
  }
  const said = out.map((x, i) => x * Math.sin((Math.PI * i) / length) ** 0.7);
  return finished([said, said]);
}
