import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import file from '../../../../data/atlas-towns.json';
import { readTowns, TOWNS_PAGE, type TownsFile } from '@/Domain/atlas/towns';
import { restingStatus, TownDirector, type MapStatus } from './townDirector';
import type { TownMap } from './townMap';

const towns = readTowns(file as TownsFile);

function direct(reducedMotion: boolean) {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reducedMotion }) });
  const seen: MapStatus[] = [];
  const show = vi.fn();
  const scene = { map: { stop: vi.fn() }, light: { show, setGlows: vi.fn() }, home: vi.fn(), flyTo: vi.fn() };
  return { director: new TownDirector(scene as unknown as TownMap, towns, (status) => seen.push(status)), seen, show };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (frame: (now: number) => void) => setTimeout(() => frame(performance.now()), 16));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a map that is drawn again', () => {
  it('says which night it shows, whatever the one before it had left on the page', () => {
    expect(direct(false).seen).toEqual([restingStatus()]);
  });
});

describe('a chosen town', () => {
  it('is shown as it is today, and its years wait to be asked for', async () => {
    const { director, seen, show } = direct(false);
    void director.goTo(0);
    await vi.advanceTimersByTimeAsync(1000);
    const landed = director.visit(towns[0]);
    await vi.advanceTimersByTimeAsync(20000);
    expect(await landed).toBe(true);
    expect(seen.at(-1)).toMatchObject({ playing: false, step: TOWNS_PAGE.lights.nights.length - 1 });
    expect(show.mock.lastCall?.[0]).toEqual({ night: TOWNS_PAGE.lights.nights.length - 1, film: null });
  });

  it('is not landed on when another is chosen on the way', async () => {
    const { director } = direct(false);
    const first = director.visit(towns[0]);
    await vi.advanceTimersByTimeAsync(500);
    const second = director.visit(towns[1]);
    await vi.advanceTimersByTimeAsync(20000);
    expect([await first, await second]).toEqual([false, true]);
  });
});

describe('the film', () => {
  it('stays on every night with reduced motion, instead of jumping to the end', async () => {
    const { director, seen } = direct(true);
    void director.play();
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen.at(-1)).toMatchObject({ playing: true, step: 1 });
    await vi.advanceTimersByTimeAsync(700);
    expect(seen.at(-1)).toMatchObject({ playing: true, step: 2 });
    await vi.advanceTimersByTimeAsync(20000);
    expect(seen.at(-1)).toMatchObject({ playing: false, step: TOWNS_PAGE.lights.nights.length - 1, relit: TOWNS_PAGE.relit });
  });

  it('keeps the lights that are back when it is paused among the returns', async () => {
    const { director, seen, show } = direct(false);
    void director.play();
    while (!show.mock.lastCall?.[0].film || show.mock.lastCall[0].film.progress < 0.5) await vi.advanceTimersByTimeAsync(100);
    const before = seen.at(-1) as MapStatus;
    director.stop();
    expect(before.relit).toBeGreaterThan(50);
    expect(seen.at(-1)?.playing).toBe(false);
    expect(seen.at(-1)?.relit).toBeGreaterThan(0);
    const { night, film } = show.mock.lastCall?.[0] ?? {};
    expect(film).toBeNull();
    expect(TOWNS_PAGE.lights.nights[Math.floor(night)].ym >= '2024-10').toBe(true);
    expect(night % 1).toBeGreaterThan(0);
  });

  it('stops when the map is closed', async () => {
    const { director, seen } = direct(false);
    void director.play();
    await vi.advanceTimersByTimeAsync(1500);
    director.stop();
    const told = seen.length;
    await vi.advanceTimersByTimeAsync(20000);
    expect(seen).toHaveLength(told);
  });
});
