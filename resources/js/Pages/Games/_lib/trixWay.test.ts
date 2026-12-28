import { afterEach, describe, expect, it, vi } from 'vitest';
import { readTrixTeams, writeTrixTeams } from './trixWay';

afterEach(() => vi.unstubAllGlobals());

describe('trix way', () => {
  it('is unknown until it is chosen, and remembers it', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } });
    expect(readTrixTeams()).toBeNull();
    writeTrixTeams(true);
    expect(readTrixTeams()).toBe(true);
    writeTrixTeams(false);
    expect(readTrixTeams()).toBe(false);
  });

  it('asks again where nothing can be stored', () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('blocked');
      },
    });
    expect(() => writeTrixTeams(true)).not.toThrow();
    expect(readTrixTeams()).toBeNull();
  });
});
