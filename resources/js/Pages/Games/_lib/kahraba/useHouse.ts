import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { everyFrame } from '../microbus/frames';
import type { HouseAudio } from './houseAudio';
import type { Kept } from './kept';
import { move, placeOf } from './moves';
import { Scene, type Place, type Result, type View } from './scene';
import { THING_IDS } from './things';

interface HouseOptions {
  stage: RefObject<HTMLDivElement | null>;
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: HouseAudio;
  onEnd: (result: Result) => void;
}
interface HouseTable {
  view: View;
  press: (place: Place) => void;
  /** Another number whenever the stage has another size. */
  measured: number;
}

/** A dialog is open over the game. */
const covered = (stage: HTMLElement): boolean => stage.closest('[aria-hidden="true"], [inert]') !== null;

/** 1 to 9 for the things of the bar, B for the battery, C for the neighbour, and space for the breaker. */
function placeOfKey(event: KeyboardEvent, { house }: Scene): Place | null {
  const need = house.night.needs[Number(/^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1]) - 1];
  if (need) return need;
  if (event.code === 'KeyB') return 'battery';
  if (event.code === 'KeyC') return 'cable';
  return event.code === 'Space' && !(event.target as Element).closest('button, a, input') ? 'lever' : null;
}

/**
 * What changes on every frame goes straight to the page, on the part that shows it and only when it changed: on the
 * root, the browser would work out the style of the whole house again on every frame, and run out of memory.
 */
export function mark(root: HTMLElement, { house }: Scene): void {
  const set = (of: HTMLElement | null, name: string, value: number): void => {
    const now = value.toFixed(3);
    if (of && of.style.getPropertyValue(name) !== now) of.style.setProperty(name, now);
  };
  set(root.querySelector('.sz-kah__moon'), '--moon', house.moon);
  set(root.querySelector('.sz-kah__panel'), '--heat', house.heat);
  for (const id of THING_IDS) {
    const work = id === 'battery' ? house.charge : house.things[id].work;
    set(placeOf(root, id), '--work', work);
    set(root.querySelector(`[data-need="${id}"]`), '--work', work);
  }
  set(placeOf(root, 'lift'), '--left', house.stuck ? house.stuck.left / house.stuck.full : 1);
  set(placeOf(root, 'cable'), '--left', house.cable ? house.cable.left / house.cable.full : 1);
}

/** A game on the page: its frames, its sounds and what moves. */
export function useHouse({ stage, kept, keep, audio, onEnd }: HouseOptions): HouseTable {
  const [scene] = useState(() => new Scene({ kept, keep }));
  const [view, setView] = useState(() => scene.view());
  const [measured, setMeasured] = useState(0);
  const seen = useRef('');

  /** What just happened is heard and moves, and then the page shows it. */
  const show = useCallback((): void => {
    for (const effect of scene.take()) {
      if (effect.type === 'sound') audio.play(effect.name, effect.moment);
      else if (stage.current) move(stage.current, effect);
    }
    const next = scene.view();
    const words = JSON.stringify(next);
    if (words === seen.current) return;
    seen.current = words;
    setView(next);
  }, [stage, scene, audio]);

  const press = useCallback(
    (place: Place): void => {
      scene.press(place);
      show();
    },
    [scene, show],
  );

  useEffect(() => {
    const root = stage.current!;
    const observer = new ResizeObserver(() => setMeasured((n) => n + 1));
    observer.observe(root);
    const stop = everyFrame((dt) => {
      if (covered(root)) {
        audio.rest();
        return;
      }
      scene.tick(dt);
      show();
      mark(root, scene);
      if (scene.house.stage === 'night' || scene.house.stage === 'dawn') audio.night(scene.house);
      else audio.rest();
      if (scene.result) {
        stop();
        onEnd(scene.result);
      }
    });
    return () => {
      stop();
      observer.disconnect();
      audio.rest();
    };
  }, [stage, scene, show, audio, onEnd]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || covered(stage.current!) || scene.house.stage !== 'night') return;
      const place = placeOfKey(event, scene);
      if (!place) return;
      event.preventDefault();
      press(place);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [stage, scene, press]);

  return { view, press, measured };
}
