import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasSeenGuide, markGuideSeen, readLevel, slotAt, writeLevel } from './levels';

const store = (entries: Record<string, string> = {}): Record<string, string> => {
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => entries[key] ?? null, setItem: (key: string, value: string) => void (entries[key] = value) },
  });
  return entries;
};

afterEach(() => vi.unstubAllGlobals());

describe('the level of a game', () => {
  it('is the middle one until the reader has chosen, and then their own for each game', () => {
    store();
    expect(readLevel('ludo')).toBe('medium');
    writeLevel('ludo', 'hard');
    expect(readLevel('ludo')).toBe('hard');
    expect(readLevel('trix')).toBe('medium');
  });

  it('takes a value it does not know for no choice', () => {
    store({ 'sz-games-level-ludo': 'impossible' });
    expect(readLevel('ludo')).toBe('medium');
  });

  it('has a place of its own for each, the middle one the place it always had', () => {
    expect((['easy', 'medium', 'hard'] as const).map((level) => slotAt('2048', level))).toEqual(['2048-easy', '2048', '2048-hard']);
  });

  it('plays on where nothing can be kept', () => {
    vi.stubGlobal('window', {});
    expect(readLevel('ludo')).toBe('medium');
    expect(() => writeLevel('ludo', 'easy')).not.toThrow();
    expect(hasSeenGuide('ludo')).toBe(false);
    expect(() => markGuideSeen('ludo')).not.toThrow();
  });
});

it('shows the guide of each game once on a device', () => {
  store();
  expect(hasSeenGuide('ludo')).toBe(false);
  markGuideSeen('ludo');
  expect(hasSeenGuide('ludo')).toBe(true);
  expect(hasSeenGuide('barsis')).toBe(false);
});
