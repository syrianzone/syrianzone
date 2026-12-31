import { afterEach, describe, expect, it, vi } from 'vitest';
import { readTrixWay, writeTrixWay } from './trixWay';

afterEach(() => vi.unstubAllGlobals());

const stubStore = (entries: [string, string][] = []): void => {
  const store = new Map(entries);
  vi.stubGlobal('window', { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } });
};

describe('trix way', () => {
  it('is five contracts with a partner until it is chosen, and remembers both', () => {
    stubStore();
    expect(readTrixWay()).toEqual({ teams: true, complex: false });
    writeTrixWay({ teams: false, complex: true });
    expect(readTrixWay()).toEqual({ teams: false, complex: true });
  });

  it('keeps what a reader chose before there was a complex', () => {
    stubStore([['sz-games-trix-way', 'alone']]);
    expect(readTrixWay()).toEqual({ teams: false, complex: false });
  });

  it('plays on where nothing can be stored', () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('blocked');
      },
    });
    expect(() => writeTrixWay({ teams: true, complex: true })).not.toThrow();
    expect(readTrixWay()).toEqual({ teams: true, complex: false });
  });
});
