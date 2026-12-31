import { describe, expect, it } from 'vitest';
import atlas from '../../../../../data/atlas-map.json';
import { PLACES, placeOf } from './dictionary';
import { CUSTOMERS } from './words';

const linesOf = (ids: readonly string[]): string => CUSTOMERS.filter(({ id }) => ids.includes(id)).flatMap(({ asks, thanks }) => [...asks, ...thanks]).join(' ');

describe('the dictionary', () => {
  it('explains only what somebody from there really says', () => {
    for (const { town, who, words } of PLACES) {
      const said = linesOf(who);
      for (const [word, meaning] of words) {
        expect(said, `${town}: ${word}`).toContain(word);
        expect(meaning).not.toBe('');
      }
    }
  });

  it('has a place for every customer, once', () => {
    expect(PLACES.flatMap(({ who }) => who).sort()).toEqual(CUSTOMERS.map(({ id }) => id).sort());
    expect(placeOf('hasakah')?.town).toBe('الحسكة');
  });

  it('has every governorate, with five words or more', () => {
    const lands = PLACES.flatMap(({ land }) => land ?? []);
    expect(lands.sort()).toEqual(atlas.governorates.map(({ id }) => id).sort());
    for (const { town, words } of PLACES) expect(words.length, town).toBeGreaterThanOrEqual(5);
  });
});
