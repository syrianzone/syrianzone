import { describe, expect, it } from 'vitest';
import { DONE_TALK, PEOPLE, TALK, type Line } from './talk';
import { NEIGHBOURS } from './neighbours';
import { THING_IDS } from './things';

const occasions = Object.entries({ ...TALK, ...DONE_TALK }) as [string, readonly Line[]][];
const lines = occasions.flatMap(([, all]) => all);

describe('what the family says', () => {
  it('has words for every thing that is done', () => {
    expect(Object.keys(DONE_TALK).sort()).toEqual([...THING_IDS].sort());
  });

  it('has more than one thing to say each time', () => {
    for (const [occasion, all] of occasions) expect(all.length, occasion).toBeGreaterThanOrEqual(3);
  });

  it('gives everybody a voice', () => {
    expect(new Set(lines.map(([who]) => who))).toEqual(new Set(PEOPLE));
  });

  it('never has the same words twice on one occasion', () => {
    for (const [occasion, all] of occasions) expect(new Set(all.map(([, text]) => text)).size, occasion).toBe(all.length);
  });

  it('fits in a bubble', () => {
    for (const [, text] of lines) expect(text.length, text).toBeLessThanOrEqual(30);
  });
});

describe('what the neighbours say', () => {
  const words = NEIGHBOURS.map(({ came, went, dark, knock, cable, offended, leaves, gift }) => [came, went, dark, ...knock, ...cable, ...offended, ...leaves, ...gift]);

  it('is their own: no two of them say the same', () => {
    expect(new Set(words.flat()).size).toBe(words.flat().length);
  });

  it('fits in a bubble', () => {
    for (const text of words.flat()) expect(text.length, text).toBeLessThanOrEqual(30);
  });

  it('is more than one thing at the door', () => {
    for (const { city, knock, cable, offended, leaves, gift } of NEIGHBOURS) for (const all of [knock, cable, offended, leaves, gift]) expect(all.length, city).toBeGreaterThanOrEqual(2);
  });
});
