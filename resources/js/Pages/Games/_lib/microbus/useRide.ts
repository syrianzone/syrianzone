import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { prefersStill } from '../cardFlight';
import type { BusAudio } from './busAudio';
import { CITIES } from './cities';
import { everyFrame } from './frames';
import type { Kept } from './kept';
import { NOTES } from './money';
import { move, placeOf } from './moves';
import { Painter } from './painter';
import { waits } from './ride';
import { Scene, type Place, type Result, type View } from './scene';
import type { Box, CarPictures } from './street';
import { WRITINGS, type CarKind } from './writings';

interface RideOptions {
  stage: RefObject<HTMLDivElement | null>;
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: BusAudio;
  onEnd: (result: Result) => void;
}
interface RideTable {
  view: View;
  press: (place: Place) => void;
  /** Another number whenever the stage has another size. */
  measured: number;
}

/** A dialog is open over the game, or the album. */
const covered = (stage: HTMLElement): boolean => stage.closest('[aria-hidden="true"], [inert]') !== null;

/** The cars drawn on the page become pictures for the street. */
function carPictures(stage: HTMLElement): CarPictures {
  const cars = [...stage.querySelectorAll<HTMLElement>('[data-car]')].map((car): [CarKind, HTMLImageElement] => {
    const drawing = car.querySelector('svg')!.cloneNode(true) as SVGElement;
    drawing.setAttribute('width', '720');
    drawing.setAttribute('height', '540');
    const picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(drawing))}`;
    return [car.dataset.car as CarKind, picture];
  });
  return Object.fromEntries(cars);
}

/** The back window, and how far down the walls of the bus are seen: to the shelf, or to the floor when it stands beside. */
function outlook(stage: HTMLElement): { width: number; height: number; rear: Box } {
  const [whole, rear, lap] = [stage, placeOf(stage, 'window')!, stage.querySelector('.sz-bus__lap')!].map((part) => part.getBoundingClientRect());
  const beside = lap.height > whole.height * 0.8;
  return {
    width: whole.width,
    height: beside ? whole.height : lap.top - whole.top + 14,
    rear: { x: rear.left - whole.left, y: rear.top - whole.top, w: rear.width, h: rear.height },
  };
}

const HORN = (event: KeyboardEvent): boolean => event.code === 'KeyH' || (event.code === 'Space' && !(event.target as Element).closest('button, a, input'));

/** 1 to 6 for the notes, Escape or Backspace for the hand, H or space for the horn. */
function placeOfKey(event: KeyboardEvent): Place | null {
  const note = NOTES[Number(/^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1]) - 1];
  if (note) return `pile-${note}`;
  if (event.code === 'Escape' || event.code === 'Backspace') return 'palm';
  return HORN(event) ? 'horn' : null;
}

/** A ride on the page: its frames, its sounds and what moves. */
export function useRide({ stage, kept, keep, audio, onEnd }: RideOptions): RideTable {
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
    const { ride } = scene;
    const painter = new Painter(root.querySelector('canvas')!, carPictures(root));
    const seats = ride.seats.map((_, at) => placeOf(root, `seat-${at}`)!);
    const observer = new ResizeObserver(() => {
      const { width, height, rear } = outlook(root);
      painter.size(width, height, { rear });
      setMeasured((n) => n + 1);
    });
    observer.observe(root);
    const paint = (dt: number): void => {
      const still = prefersStill();
      const { passer, party, over } = ride;
      const share = passer && (still ? 0.5 : 1 - passer.left / passer.full);
      painter.draw({
        city: CITIES[ride.cities[ride.line % CITIES.length]],
        dt: still ? 0 : dt,
        speed: still ? 0 : scene.speed,
        party: party && !over,
        passer: passer && { writing: WRITINGS[passer.writing], share: share ?? 0 },
      });
    };
    const stop = everyFrame((dt) => {
      if (covered(root)) {
        audio.rest();
        return;
      }
      scene.tick(dt);
      show();
      ride.seats.forEach((seat, at) => waits(seat) && seats[at].style.setProperty('--left', String(seat.left / seat.full)));
      if (ride.hen) placeOf(root, 'hen')?.style.setProperty('--left', String(ride.hen.left / ride.hen.full));
      const party = ride.party && !ride.over;
      const step = audio.ride(scene.speed, party, ride.pace.speed);
      root.style.setProperty('--bob', party && step % 2 ? '-5px' : '0px');
      paint(dt);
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
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || covered(stage.current!)) return;
      const place = placeOfKey(event);
      if (!place) return;
      event.preventDefault();
      press(place);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [stage, press]);

  return { view, press, measured };
}
