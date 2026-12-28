import { afterEach, describe, expect, it, vi } from 'vitest';
import { readTarneebWay, writeTarneebWay } from './tarneebWay';

afterEach(() => vi.unstubAllGlobals());

describe('tarneeb way', () => {
  it('is Syrian 41 until the other one is chosen, and remembers it', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } });
    expect(readTarneebWay()).toBe('41');
    writeTarneebWay('auction');
    expect(readTarneebWay()).toBe('auction');
  });

  it('falls back to 41 where nothing can be stored', () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('blocked');
      },
    });
    expect(() => writeTarneebWay('auction')).not.toThrow();
    expect(readTarneebWay()).toBe('41');
  });
});
