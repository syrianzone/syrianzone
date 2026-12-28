import { describe, expect, it } from 'vitest';
import { REST_MS, type Heard } from '../voices';
import { lineFor, linesFor, type Words } from './talk';

const RIVALS = [1, 2, 3];
const words: Words[] = [
  ...(['hello', 'greatThrow', 'poorThrow', 'holds', 'hits', 'held', 'hit', 'freed', 'stuck', 'readerStuck', 'leaving', 'ahead', 'behind', 'waiting', 'takenBack', 'wonGame', 'wonTwo', 'lostGame', 'lostTwo', 'wonMatch', 'lostMatch'] as const).map((moment) => ({ who: 'rival', moment }) as const),
  ...([0, 1] as const).flatMap((who) =>
    (['advice', 'agree', 'praise', 'scold', 'heeded', 'slighted', 'gossip', 'greatThrow', 'poorThrow', 'readerCaught', 'rivalCaught', 'mother', 'revealed', 'exposed'] as const).map((moment) => ({ who, moment }) as const),
  ),
];
const all = words.flatMap((one) => linesFor(one, 1).anyone);

describe('what is said at the café', () => {
  it('has more than a hundred and fifty lines, and none twice', () => {
    expect(all.length).toBeGreaterThan(150);
    expect(new Set(all).size).toBe(all.length);
  });

  it('fits over a face on a small phone', () => {
    for (const line of all) expect(line.length, line).toBeLessThanOrEqual(46);
  });

  it('never tells the reader what they are: no verb for one man or one woman', () => {
    for (const line of all) expect(line).not.toMatch(/(^|\s)(اسمع|العب|ارمي|حط|خليك|روح|تعال|لا تخاف)(\s|!|،|$)/);
  });

  it('gives each of the three their own words too', () => {
    const hits = RIVALS.map((rival) => linesFor({ who: 'rival', moment: 'hits' }, rival).own);
    expect(new Set(hits.map(String)).size).toBe(3);
  });

  it('says everything before anything comes back, and then only after a rest', () => {
    const one: Words = { who: 0, moment: 'gossip' };
    const { length } = linesFor(one, 1).anyone;
    let heard: Heard = {};
    const said: string[] = [];
    for (let i = 0; i < length; i += 1) {
      const line = lineFor(one, 1, heard, i)!;
      said.push(line);
      heard = { ...heard, [line]: i };
    }
    expect(new Set(said).size).toBe(length);
    expect(lineFor(one, 1, heard, 1_000)).toBeNull();
    expect(lineFor(one, 1, heard, REST_MS + 10)).toBe(said[0]);
  });
});
