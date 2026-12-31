import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadTowns, type Town } from '@/Domain/atlas/towns';
import { NEWEST_RETURN, relitTowns, returnedStep, returnedUrl } from './nightsReturned';
import { ReturnsDirector } from './returnsDirector';
import type { TownMap } from './townMap';
import { openTownMap } from './townScene';

/** The address is written once the month rests, not at every step of a drag. */
const SETTLE = 160;

/**
 * What «أضواء عادت» loads and plays. The towns do not wait for the map, so the
 * figures and the lists work without it. The governorate belongs to the page;
 * the month is `?month=` in the address.
 */
export function useReturnedLights(gov: string | undefined) {
  const containerRef = useRef<HTMLDivElement>(null);
  const director = useRef<ReturnsDirector | null>(null);
  const [towns, setTowns] = useState<Town[] | null>(null);
  const [scene, setScene] = useState<TownMap | null>(null);
  const [failed, setFailed] = useState<'towns' | 'map' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [{ step, playing }, setMoment] = useState(() => ({ step: returnedStep(new URLSearchParams(window.location.search)), playing: false }));
  const shown = useRef(step);
  const rebuild = useCallback(() => setAttempt((n) => n + 1), []);
  const reach = useCallback((next: number, moving: boolean) => {
    shown.current = next;
    setMoment({ step: next, playing: moving });
  }, []);

  useEffect(() => {
    let live = true;
    setFailed(null);
    loadTowns().then((list) => live && setTowns(list), () => live && setFailed('towns'));
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!towns || !containerRef.current) return;
    let live = true;
    let made: TownMap | null = null;
    openTownMap(containerRef.current, towns, { live: () => live, onLost: rebuild }).then((opened) => {
      if (!opened) return;
      if (!live) return opened.map.remove();
      made = opened;
      director.current = new ReturnsDirector(made, towns, reach);
      director.current.goTo(shown.current);
      setScene(made);
    }).catch((error: unknown) => {
      console.error('[atlas-nights] The map of the returned lights could not be drawn.', error);
      if (live) setFailed('map');
    });
    return () => {
      live = false;
      director.current?.close();
      director.current = null;
      made?.map.remove();
      setScene(null);
      reach(shown.current, false);
    };
  }, [towns, attempt, rebuild, reach]);

  // The governorate leads and the map follows; one that comes with the address is there from the start.
  const framed = useRef<TownMap | null>(null);
  useEffect(() => {
    if (!scene) return;
    const arriving = framed.current !== scene;
    framed.current = scene;
    if (gov) scene.frame(gov, !arriving);
    else if (!arriving) scene.home(true);
  }, [scene, gov]);

  const relit = useMemo(() => relitTowns(towns ?? []), [towns]);

  useEffect(() => {
    if (playing) return;
    const timer = setTimeout(() => window.history.replaceState(window.history.state, '', returnedUrl(window.location.href, { gov, step })), SETTLE);
    return () => clearTimeout(timer);
  }, [gov, step, playing]);

  return {
    containerRef, scene, relit, step, playing, failed,
    loading: towns === null && !failed,
    retry: rebuild,
    play: () => director.current?.play(step === NEWEST_RETURN ? 0 : step),
    pause: () => director.current?.stop(),
    // Without a map a month is chosen for the figures alone.
    goTo: (next: number) => (director.current ? director.current.goTo(next) : reach(next, false)),
  };
}
