import { prefersStill } from '../cardFlight';
import type { Effect, Place } from './scene';

// What moves once and is gone. Everything that can be touched carries its `data-place`, and every part of the bar its
// `data-need`.

export const placeOf = (stage: HTMLElement, place: Place): HTMLElement | null => stage.querySelector<HTMLElement>(`[data-place="${place}"]`);

/** Its middle, from the corner of the stage. */
function middle(stage: HTMLElement, of: Element): { x: number; y: number } {
  const [box, from] = [of.getBoundingClientRect(), stage.getBoundingClientRect()];
  return { x: box.left - from.left + box.width / 2, y: box.top - from.top + box.height / 2 };
}

const PRESSED: Keyframe[] = [{}, { transform: 'translateY(3px) scale(.95)', offset: 0.35 }, { transform: 'translateY(-2px) scale(1.03)', offset: 0.7 }, {}];
const PULLED: Keyframe[] = [{}, { transform: 'translateY(-7px)', offset: 0.35 }, { transform: 'translateY(-4px)' }];
const SHAKE: Keyframe[] = [0, -6, 6, -5, 5, -2, 0].map((x) => ({ transform: `translateX(${x}px)` }));

/** A spark goes from what is done to its place in the bar. */
function spark(stage: HTMLElement, from: Extract<Effect, { type: 'spark' }>['from']): void {
  const [start, end, air] = [placeOf(stage, from), stage.querySelector(`[data-need="${from}"]`), stage.querySelector('.sz-kah__air')];
  if (!start || !end || !air) return;
  const [a, b] = [middle(stage, start), middle(stage, end)];
  const light = document.createElement('i');
  air.append(light);
  const at = (x: number, y: number, scale: number): string => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
  const flight = light.animate(
    [{ transform: at(a.x, a.y, 0.4) }, { transform: at(a.x + (b.x - a.x) * 0.3, a.y - 30, 1.5), offset: 0.35 }, { transform: at(b.x, b.y, 0.9) }],
    { duration: 620, easing: 'cubic-bezier(.4, 0, .3, 1)' },
  );
  flight.onfinish = () => {
    light.remove();
    end.animate([{}, { transform: 'scale(1.22)', offset: 0.4 }, {}], { duration: 320, easing: 'ease-out' });
  };
}

/** One effect that is not a sound. Who asked for less motion only feels it. */
export function move(stage: HTMLElement, effect: Exclude<Effect, { type: 'sound' }>): void {
  if (effect.type === 'buzz') {
    navigator.vibrate?.(effect.pattern);
    return;
  }
  if (prefersStill()) return;
  if (effect.type === 'spark') spark(stage, effect.from);
  else if (effect.type === 'shake') stage.querySelector('.sz-kah__house')?.animate(SHAKE, 420);
  else placeOf(stage, effect.place)?.querySelector('.sz-kah__art')?.animate(effect.place === 'lift' ? PULLED : PRESSED, { duration: 200, easing: 'ease-in-out' });
}
