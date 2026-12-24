import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import file from '../../../../data/atlas-towns.json';
import { readTowns, TOWNS_PAGE, type TownsFile } from '@/Domain/atlas/towns';
import type { Glow } from './lightLayer';
import { NEWEST_RETURN } from './nightsReturned';
import { ReturnsDirector } from './returnsDirector';
import type { TownMap } from './townMap';

const towns = readTowns(file as TownsFile);

function direct(reducedMotion: boolean) {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reducedMotion }) });
  const seen: { step: number; playing: boolean }[] = [];
  const setGlows = vi.fn<(glows: Glow[]) => void>();
  const markBack = vi.fn<(month: number) => void>();
  const scene = { light: { show: vi.fn(), setGlows }, markBack } as unknown as TownMap;
  const director = new ReturnsDirector(scene, towns, (step, playing) => seen.push({ step, playing }));
  const shown = () => (setGlows.mock.lastCall?.[0] ?? []).filter((glow) => glow.shown === 1).length;
  const flaring = () => (setGlows.mock.lastCall?.[0] ?? []).filter((glow) => glow.flash > 0).length;
  return { director, seen, shown, flaring, marked: () => markBack.mock.calls.map(([month]) => month) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('requestAnimationFrame', (frame: (now: number) => void) => setTimeout(() => frame(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a month', () => {
  it('shows the lights that were back by then, all of them in the newest', () => {
    const { director, shown } = direct(false);
    director.goTo(0);
    expect(shown()).toBe(0);
    director.goTo(4);
    expect(shown()).toBe(towns.filter((town) => town.population > 0 && town.relit && town.relit.monthsAfter <= 4).length);
    director.goTo(NEWEST_RETURN);
    expect(shown()).toBe(TOWNS_PAGE.relit);
  });
});

it('colours the dots of the towns by the month that is shown', async () => {
  const { director, marked } = direct(false);
  director.goTo(4);
  expect(marked()).toEqual([4]);
  director.play(4);
  await vi.advanceTimersByTimeAsync(60_000);
  expect([...new Set(marked())]).toEqual([4, ...Array.from({ length: NEWEST_RETURN - 4 }, (_, i) => i + 5)]);
});

describe.each([['moving', false], ['with reduced motion', true]])('playing, %s', (_, still) => {
  it('goes through every month from the first and rests on the newest', async () => {
    const { director, seen, shown } = direct(still);
    director.goTo(NEWEST_RETURN);
    seen.length = 0;
    director.play(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen.map(({ step }) => step)).toEqual([...Array(NEWEST_RETURN + 1).keys(), NEWEST_RETURN]);
    expect(seen.slice(0, -1).every(({ playing }) => playing)).toBe(true);
    expect(seen.at(-1)).toEqual({ step: NEWEST_RETURN, playing: false });
    expect(shown()).toBe(TOWNS_PAGE.relit);
  });

  it('stays on the month it is paused on, and goes on from there', async () => {
    const { director, seen } = direct(still);
    director.play(0);
    while ((seen.at(-1)?.step ?? 0) < 6) await vi.advanceTimersByTimeAsync(50);
    director.stop();
    expect(seen.at(-1)).toEqual({ step: 6, playing: false });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(seen.at(-1)).toEqual({ step: 6, playing: false });
    director.play(6);
    expect(seen.at(-1)).toEqual({ step: 6, playing: true });
  });
});

it('keeps the lights of the month it starts from lit, and flares only the new ones', async () => {
  const { director, shown, flaring } = direct(false);
  const months = towns.flatMap((town) => (town.population > 0 && town.relit ? [town.relit.monthsAfter] : []));
  const from = 5;
  expect(months).toContain(from);
  director.goTo(from);
  const lit = shown();
  director.play(from);
  await vi.advanceTimersByTimeAsync(100);
  expect(shown()).toBe(lit);
  expect(flaring()).toBe(0);
  await vi.advanceTimersByTimeAsync(850);
  expect(flaring()).toBe(months.filter((month) => month === from + 1).length);
});

it('says nothing more once it is closed', async () => {
  const { director, seen } = direct(false);
  director.play(0);
  await vi.advanceTimersByTimeAsync(1500);
  director.close();
  const told = seen.length;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(seen).toHaveLength(told);
});
