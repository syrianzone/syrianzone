import { describe, expect, it } from 'vitest';
import type { Note } from './gameAudio';
import { GAME_SOUNDS, bidMoment, dropMoment, mumble, notesOf, playSound, playWords } from './gameSounds';
import { RATE } from './samples';
import { takeOf } from './soundBank';
import { MAQAMAT, SOUND_WORLDS, pitch, soundWorld, worldNamed, type Maqam } from './soundWorlds';

/** The notes added together as they leave the speakers, without the room. */
function heard(notes: readonly Note[]): Float32Array {
  const parts = notes.map((note) => {
    const { rate, record } = takeOf(note.material, note.hz, note.kind);
    const [left, right] = record();
    return { note, rate, samples: left.map((x, i) => (x + right[i]) / 2) };
  });
  const length = Math.max(...parts.map(({ note, rate, samples }) => Math.ceil(note.at * RATE + samples.length / rate)));
  const out = new Float32Array(length);
  for (const { note, rate, samples } of parts) {
    const start = Math.round(note.at * RATE);
    for (let i = 0; i < samples.length / rate; i++) out[start + i] += (samples[Math.floor(i * rate)] ?? 0) * note.gain;
  }
  return out;
}
const peak = (samples: Float32Array): number => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);

describe('the scales', () => {
  it('are seven notes going up inside an octave', () => {
    for (const scale of Object.values(MAQAMAT)) {
      expect(scale).toHaveLength(7);
      expect(scale.toSorted((a, b) => a - b)).toEqual([...scale]);
      expect(scale[0]).toBe(0);
      expect(scale[6]).toBeLessThan(1_200);
    }
  });

  it('go on into the next octave, and below the first note', () => {
    const cents = (maqam: Maqam, degree: number): number => Math.round(1_200 * Math.log2(pitch(maqam, 200, degree) / 200));
    expect([0, 2, 6, 7, 9].map((degree) => cents('rast', degree))).toEqual([0, 350, 1_050, 1_200, 1_550]);
    expect(cents('hijaz', -1)).toBe(-200);
  });
});

describe('the sounds of a game', () => {
  it.each(SOUND_WORLDS)('are loud enough to hear and never so loud they crackle in %s', (world) => {
    for (const sound of GAME_SOUNDS) {
      const notes = notesOf(world, sound, { value: 4, force: 1, pan: 0.4 });
      // The deal is the opening of a card table.
      if (sound === 'open' && (world === 'tarneeb' || world === 'trix')) {
        expect(notes).toEqual([]);
        continue;
      }
      const loudest = peak(heard(notes));
      expect(loudest, `${world} ${sound}`).toBeGreaterThan(0.04);
      expect(loudest, `${world} ${sound}`).toBeLessThan(0.95);
    }
  });

  it('stay on the table: no note past the speakers', () => {
    for (const { pan = 0 } of notesOf('barsis', 'shells', { force: 1, pan: 0.9 })) expect(Math.abs(pan)).toBeLessThanOrEqual(1);
  });

  it('are the games’ own: no two win alike', () => {
    const wins = SOUND_WORLDS.map((world) => notesOf(world, 'win').map(({ material, hz }) => `${material} ${Math.round(hz ?? 0)}`).join());
    expect(new Set(wins).size).toBe(SOUND_WORLDS.length);
  });

  it('answer to the moment', () => {
    const loud = (notes: Note[]): number => peak(heard(notes));
    expect(loud(notesOf('tarneeb', 'card', { force: 1 }))).toBeGreaterThan(loud(notesOf('tarneeb', 'card', { force: 0.1 })) * 1.3);
    const first = ({ value }: { value: number }): number => notesOf('tarneeb', 'sweep', { value }).find(({ material }) => material === 'oud')?.hz ?? 0;
    expect(first({ value: 0 })).toBe(0);
    expect([1, 2, 3, 4].map((value) => first({ value }))).toEqual([0, 1, 2, 3].map((degree) => pitch('rast', soundWorld('tarneeb').root, degree)));
    expect(notesOf('ludo', 'dice', { value: 6 }).length).toBeGreaterThan(notesOf('ludo', 'dice', { value: 5 }).length);
    expect(notesOf('barsis', 'home', { value: 4 }).length).toBeGreaterThan(notesOf('barsis', 'home', { value: 1 }).length);
  });

  it('land with the sweet: later for a longer fall, and on the tin itself at the bottom', () => {
    const landing = (rows: number): number => Math.min(...notesOf('arbaa', 'drop', dropMoment(rows - 1, 3)).filter(({ material }) => material === 'sweet').map(({ at }) => at));
    expect(landing(1)).toBeCloseTo(0.125);
    expect(landing(6)).toBeCloseTo(0.3);
    const loudTin = (rows: number): boolean => notesOf('arbaa', 'drop', { value: rows }).some(({ material, gain }) => material === 'tin' && gain > 0.1);
    expect([1, 5, 6].map(loudTin)).toEqual([false, false, true]);
  });

  it('come from the seat that bids, the reader being at the bottom', () => {
    expect(bidMoment({ seat: 1, value: 11 }, 10)).toEqual({ value: 11, force: 1, pan: 0.5 });
    expect(bidMoment({ seat: 1, pass: true }, 10, 2)).toEqual({ value: 0, force: 0, pan: -0.5 });
    expect(bidMoment(undefined, 10)).toBeUndefined();
  });

  it('can be asked for before audio is available', () => {
    for (const sound of GAME_SOUNDS) expect(() => playSound(sound, { value: 3 })).not.toThrow();
    expect(() => playWords(2, 'يتصلون بكم من المكتب غداً.', 2)).not.toThrow();
  });

  it('fall back to the card table for a game without its own', () => {
    expect(worldNamed('solitaire')).toBe('tarneeb');
    expect(worldNamed('ludo')).toBe('ludo');
  });
});

describe('a mumble', () => {
  it('is as long as the line, within a breath', () => {
    expect(mumble(1, 'حصل…')).toHaveLength(2);
    expect(mumble(1, 'يتصلون بكم من المكتب غداً.')).toHaveLength(7);
  });

  it('rises for a question and falls for anything else', () => {
    const lean = (text: string): number => {
      const notes = mumble(3, text);
      return (notes.at(-1)?.hz ?? 0) - (notes[0].hz ?? 0);
    };
    expect(lean('فيها راتب ولا ببلاش؟')).toBeGreaterThan(0);
    expect(lean('كل حركاتنا مدروسة.')).toBeLessThan(0);
  });

  it('tells the four apart', () => {
    expect(new Set([0, 1, 2, 3].map((portrait) => mumble(portrait, 'يلا')[0].hz)).size).toBe(4);
  });
});
