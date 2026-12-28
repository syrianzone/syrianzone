import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeSave } from '../scores';
import { NEW_HERE, readBest, readKept, recordRide, writeKept } from './kept';
import { WRITINGS } from './writings';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('what the bus remembers', () => {
  it('starts in Damascus, on the easy level, with an empty album', () => {
    expect(readKept()).toEqual(NEW_HERE);
    expect(NEW_HERE).toMatchObject({ city: 'damascus', level: 0, writings: [] });
  });

  it('reads back what it wrote', () => {
    const kept = { ...NEW_HERE, city: 'homs' as const, level: 2, writings: [WRITINGS[3].name, WRITINGS[9].name] };
    writeKept(kept);
    expect(readKept()).toEqual(kept);
  });

  it('takes what it does not know for new', () => {
    writeSave('microbus', { city: 'atlantis', level: 9, writings: [WRITINGS[0].name, 'لا أحد', 7], learned: { paid: 'x', call: -4, horn: 2 } });
    expect(readKept()).toEqual({ ...NEW_HERE, writings: [WRITINGS[0].name], learned: { ...NEW_HERE.learned, horn: 2 } });
    writeSave('microbus', ['damaged']);
    expect(readKept()).toEqual(NEW_HERE);
  });

  it('has a record of its own for each level', () => {
    expect(recordRide(1, 12)).toBe(true);
    expect(recordRide(1, 12)).toBe(false);
    expect(recordRide(0, 4)).toBe(true);
    expect(readBest()).toEqual([4, 12, 0]);
  });
});
