import { describe, expect, it } from 'vitest';
import { RATE, plucked, rushed, struck, type Ears, type Rushed, type Struck } from './samples';

const peakOf = (samples: Float32Array): number => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
const loudest = (ears: Ears): number => Math.max(...ears.map(peakOf));
const powerOf = (samples: Float32Array): number => samples.reduce((sum, x) => sum + x * x, 0);

/** The pitch a recording repeats at, looked for around the one it should have. */
function pitchOf(samples: Float32Array, near: number): number {
  const from = Math.round(RATE * 0.12);
  const likeness = (lag: number): number => {
    let sum = 0;
    for (let i = from; i < from + 8_000; i++) sum += samples[i] * samples[i + lag];
    return sum;
  };
  const middle = Math.round(RATE / near);
  const lags = Array.from({ length: 21 }, (_, i) => middle - 10 + i);
  const best = lags.reduce((a, b) => (likeness(b) > likeness(a) ? b : a));
  // The top of the curve through the best lag and its neighbours.
  const [before, at, after] = [best - 1, best, best + 1].map(likeness);
  return RATE / (best + (before - after) / (2 * (before - 2 * at + after)));
}

describe('recordings', () => {
  const block: Struck = { hz: 600, modes: [[1, 1, 0.08], [2.57, 0.5, 0.04]], contact: { hz: 3_000, seconds: 0.006, level: 0.5 } };
  const card: Rushed = { from: 4_600, to: 1_900, q: 0.6, seconds: 0.055, rise: 0.14, grit: 0.5 };
  const wood = struck(block);
  const paper = rushed(card);
  const string = plucked(196, 1.5);

  it('fill their range, end in silence and hold no broken number', () => {
    for (const ears of [wood, paper, string]) {
      expect(loudest(ears)).toBeCloseTo(1);
      for (const samples of ears) {
        expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.001);
        expect(samples.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('are heard by two ears: not the same in both, and neither of them left out', () => {
    for (const [left, right] of [wood, paper, string]) {
      const apart = powerOf(left.map((x, i) => x - right[i])) / (powerOf(left) + powerOf(right));
      expect(apart).toBeGreaterThan(0.01);
      expect(Math.abs(10 * Math.log10(powerOf(left) / powerOf(right)))).toBeLessThan(3);
    }
  });

  it('are another hit and another slide for every take, in the same place', () => {
    for (const [first, second] of [[wood, struck(block, 1)], [paper, rushed(card, 1)]]) {
      expect(second[0]).not.toEqual(first[0]);
      expect(second[0]).toHaveLength(first[0].length);
    }
  });

  it('are the same on every visit', () => {
    expect(plucked(196, 1.5)).toEqual(string);
  });

  it('die away: a string is quieter after half a second, a knock is over', () => {
    expect(peakOf(string[0].slice(RATE / 2, RATE))).toBeLessThan(0.4);
    expect(wood[0].length).toBeLessThan(RATE / 10);
  });

  it('keep a string in tune, a few cents at most', () => {
    for (const hz of [147, 196, 311, 440]) {
      for (const ear of plucked(hz, 1.5)) expect(Math.abs(1_200 * Math.log2(pitchOf(ear, hz) / hz)), `${hz} Hz`).toBeLessThan(6);
    }
  });
});
