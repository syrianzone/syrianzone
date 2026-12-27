import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeSave } from '../scores';
import { NEW_HERE, readBest, readKept, recordHouse, writeKept, type Kept } from './kept';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('what the house remembers', () => {
  it('starts on the easy level, with everything still to learn', () => {
    expect(readKept()).toEqual(NEW_HERE);
    expect(NEW_HERE.level).toBe(0);
    expect(Object.values(NEW_HERE.learned).every((times) => times === 0)).toBe(true);
  });

  it('reads back what it wrote', () => {
    const kept: Kept = { level: 2, learned: { ...NEW_HERE.learned, plug: 3, iron: 1 }, dishes: ['homs', 'daraa'] };
    writeKept(kept);
    expect(readKept()).toEqual(kept);
  });

  it('takes what it does not know for new', () => {
    writeSave('kahraba', { level: 9, learned: { plug: 'x', lever: -4, iron: 2, other: 5 }, dishes: ['hama', 'hama', 'atlantis', 7] });
    expect(readKept()).toEqual({ level: 0, learned: { ...NEW_HERE.learned, iron: 2 }, dishes: ['hama'] });
    writeSave('kahraba', ['damaged']);
    expect(readKept()).toEqual(NEW_HERE);
  });

  it('has a record of its own for each level', () => {
    expect(recordHouse(1, 12)).toBe(true);
    expect(recordHouse(1, 12)).toBe(false);
    expect(recordHouse(0, 4)).toBe(true);
    expect(readBest()).toEqual([4, 12, 0]);
  });
});
