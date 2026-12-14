import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOARDS, DEFAULT_APPEARANCE, PIECES, readAppearance, saveAppearance } from './chessAppearance';

afterEach(() => vi.unstubAllGlobals());

describe('chess appearance', () => {
  it('round-trips every board and piece combination independently', () => {
    const values = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => values.get(key),
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    expect(readAppearance()).toEqual({ board: 'green', pieces: 'modern' });
    for (const [board] of BOARDS) {
      for (const [pieces] of PIECES) {
        saveAppearance({ board, pieces });
        expect(readAppearance()).toEqual({ board, pieces });
      }
    }
  });

  it('ignores malformed data and keeps the valid part of a stale preference', () => {
    const getItem = vi.fn().mockReturnValueOnce('{').mockReturnValueOnce('{"board":"blue","pieces":"removed"}');
    vi.stubGlobal('window', { localStorage: { getItem } });
    expect(readAppearance()).toEqual(DEFAULT_APPEARANCE);
    expect(readAppearance()).toEqual({ board: 'blue', pieces: 'modern' });
  });

  it('can play with browser storage blocked', () => {
    vi.stubGlobal('window', { get localStorage() { throw new Error('blocked'); } });
    expect(readAppearance()).toEqual(DEFAULT_APPEARANCE);
    expect(() => saveAppearance({ board: 'ice', pieces: 'wood' })).not.toThrow();
  });
});
