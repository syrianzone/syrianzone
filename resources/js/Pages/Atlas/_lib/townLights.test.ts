import { readFileSync } from 'node:fs';
import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import file from '../../../../data/atlas-towns.json';
import { lightLine, readTowns, TOWNS_PAGE } from '@/Domain/atlas/towns';
import { TOWN_NIGHTS, townYears } from './townLights';

const years = unzlibSync(readFileSync(`public${TOWNS_PAGE.lights.asset}`));
const towns = readTowns(file);
const town = (code: string) => towns.find((entry) => entry.code === code)!;

describe('a town’s light, one October a year', () => {
  it('tells Maarrat al-Numan’s story: lit, dark for years, lit again', () => {
    const light = townYears(town('C3985'), years).map(Number);
    expect(light).toHaveLength(TOWN_NIGHTS.length);
    expect(light[0]).toBeGreaterThan(3);
    expect(Math.max(...light.slice(1, 13))).toBeLessThan(0.5);
    expect(light[14]).toBeGreaterThan(light[13]);
    expect(light[13]).toBeGreaterThan(1);
  });

  it('reads the cell beside a town on the border or the coast, so that Kobani and Jableh have their light', () => {
    for (const code of ['C1946', 'C3585']) expect(townYears(town(code), years).every((value) => value !== null), code).toBe(true);
  });

  it('has a line for almost every town', () => {
    const unread = towns.filter((entry) => {
      const light = townYears(entry, years);
      return !lightLine(entry, light[0], light[light.length - 1]);
    });
    expect(unread.map(({ name }) => name)).toEqual([]);
  });
});
