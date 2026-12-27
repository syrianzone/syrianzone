import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readHubFacts } from './hubFacts';
import { recordMatch, recordResult, writeSave } from './scores';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('readHubFacts', () => {
  it('says nothing about a game nobody has played here', () => {
    expect(readHubFacts()).toEqual({});
  });

  it('tells the wins, the best score and the best time', () => {
    recordMatch('chess', 'win');
    recordMatch('chess', 'win');
    recordMatch('ludo', 'loss');
    recordResult('2048', 14_008, 'higher');
    recordResult('solitare', 191, 'lower');
    expect(readHubFacts()).toEqual({
      chess: { kind: 'wins', name: 'مرات الفوز: ', value: '2' },
      2048: { kind: 'best', name: 'أعلى نقاط: ', value: '14008' },
      solitare: { kind: 'time', name: 'أفضل وقت: ', value: '3:11' },
    });
  });

  it('tells the most passengers of the three levels of the bus', () => {
    recordResult('microbus-0', 9, 'higher');
    recordResult('microbus-2', 21, 'higher');
    expect(readHubFacts()).toEqual({ microbus: { kind: 'best', name: 'أكتر ركّاب: ', value: '21' } });
  });

  it('tells the most things done in the three levels of the house', () => {
    recordResult('kahraba-1', 31, 'higher');
    recordResult('kahraba-2', 12, 'higher');
    expect(readHubFacts()).toEqual({ kahraba: { kind: 'best', name: 'أكتر شغلات: ', value: '31' } });
  });

  it('puts a game that waits to go on before its best', () => {
    recordResult('2048', 14_008, 'higher');
    writeSave('2048', { v: 1, tiles: [[2, 0, 0]], score: 4, keepPlaying: false });
    writeSave('solitare', { number: 3, day: null, steps: ['draw'], seconds: 4 });
    recordMatch('tawla', 'win');
    writeSave('tawla', { kind: 'franjieh', waiting: { score: [1, 0] } });
    expect(readHubFacts()).toMatchObject({ 2048: { kind: 'going' }, solitare: { kind: 'going' }, tawla: { kind: 'going' } });
  });

  it('does not call a game going when nothing was done in it', () => {
    writeSave('2048', { v: 1, tiles: [[2, 0, 0]], score: 0, keepPlaying: false });
    writeSave('solitare', { number: 3, day: null, steps: [], seconds: 0 });
    writeSave('tawla', { kind: 'franjieh', waiting: null });
    expect(readHubFacts()).toEqual({});
  });
});
