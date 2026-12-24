import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadTowns, type Town } from '@/Domain/atlas/towns';
import { restingStatus, TownDirector } from './townDirector';
import { FINE, loadNight, loadYears, planeBrightness, TOWN_NIGHTS, townYears, WIDE, yearBrightness, type Years } from './townLights';
import type { TownMap } from './townMap';

const NEWEST = TOWN_NIGHTS.length - 1;

/** Puts a night's sharp reading in place of the wide one. Without it the map is only softer. */
async function sharpen(scene: TownMap, index: number, alive: () => boolean) {
  try {
    const plane = await loadNight(TOWN_NIGHTS[index]);
    if (alive()) scene.light.setNight(index, planeBrightness(plane), FINE);
  } catch (error) {
    console.error('[my-town] A sharp night could not be loaded.', error);
  }
}

/**
 * Everything `/atlas/my-town` loads and plays. The towns and their yearly
 * light do not wait for the map, so the search, the figures and the picture
 * work without it; the open town is `?t=` in the address.
 */
export function useTownMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const director = useRef<TownDirector | null>(null);
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [town, setTown] = useState<Town | null>(null);
  const [scene, setScene] = useState<TownMap | null>(null);
  const [years, setYears] = useState<Years | null>(null);
  const [failed, setFailed] = useState<'towns' | 'map' | null>(null);
  const [status, setStatus] = useState(restingStatus);
  const [attempt, setAttempt] = useState(0);
  /** Whether the page asks to play the open town's years. */
  const [asking, setAsking] = useState(false);
  const declined = useRef(false);
  /** The town the map shows. */
  const followed = useRef<Town | null>(null);

  const rebuild = useCallback(() => {
    followed.current = null;
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let live = true;
    setFailed(null);
    loadTowns().then((list) => {
      if (!live) return;
      setTowns(list);
      const code = new URLSearchParams(window.location.search).get('t');
      setTown((open) => open ?? list.find((entry) => entry.code === code) ?? null);
    }).catch(() => live && setFailed('towns'));
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!towns || !containerRef.current) return;
    const container = containerRef.current;
    let live = true;
    let made: TownMap | null = null;
    void (async () => {
      try {
        // Asked for early, so that it is usually here before the map is.
        loadNight(TOWN_NIGHTS[NEWEST]).catch(() => undefined);
        const nights = loadYears().then((wide) => {
          if (live) setYears(wide);
          return wide;
        });
        const [{ createTownMap }, wide] = await Promise.all([import('./townMap'), nights]);
        if (!live) return;
        made = await createTownMap(container, towns);
        if (!live) return made.map.remove();
        // A phone may drop the graphics of a page in the background; MapLibre brings back its own layers, not the light.
        made.map.once('webglcontextrestored', rebuild);
        for (const i of TOWN_NIGHTS.keys()) made.light.setNight(i, yearBrightness(wide, i), WIDE);
        void sharpen(made, NEWEST, () => live);
        director.current = new TownDirector(made, towns, setStatus);
        setScene(made);
      } catch (error) {
        console.error('[my-town] The map could not be drawn.', error);
        if (live) setFailed('map');
      }
    })();
    return () => {
      live = false;
      director.current?.stop();
      director.current = null;
      made?.map.remove();
      setScene(null);
    };
  }, [towns, attempt, rebuild]);

  // The first night is large: it is fetched once somebody goes back to it.
  const wantsOldest = status.playing || status.step === 0;
  const sharpened = useRef<TownMap | null>(null);
  useEffect(() => {
    if (!scene) sharpened.current = null;
    if (!scene || !wantsOldest || sharpened.current === scene) return;
    sharpened.current = scene;
    void sharpen(scene, 0, () => sharpened.current === scene);
  }, [scene, wantsOldest]);

  // The open town leads and the map follows, once it has the nights to show.
  useEffect(() => {
    if (!scene || followed.current === town) return;
    followed.current = town;
    setAsking(false);
    if (town) void director.current?.visit(town).then((landed) => landed && setAsking(!declined.current));
    else director.current?.showCountry();
  }, [town, scene]);

  const open = useCallback((next: Town | null) => {
    setTown(next);
    writeTown(next?.code ?? null);
  }, []);
  const light = useMemo(() => (town && years ? townYears(town, years) : null), [town, years]);

  /** Whoever plays or moves through the years has answered. */
  const answered = (act: () => void) => {
    setAsking(false);
    act();
  };

  return {
    containerRef, towns, town, light, scene, status, failed, asking, open,
    ready: scene !== null,
    retry: rebuild,
    home: () => (town ? open(null) : director.current?.showCountry()),
    play: () => answered(() => void director.current?.play()),
    decline: () => answered(() => {
      declined.current = true;
    }),
    pause: () => director.current?.stop(),
    goTo: (step: number) => answered(() => void director.current?.goTo(step)),
  };
}

function writeTown(code: string | null) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('t', code);
  else url.searchParams.delete('t');
  window.history.replaceState(window.history.state, '', url);
}
