import { prefersStill } from '../cardFlight';
import type { Note } from './money';
import type { Effect, Place } from './scene';

// What moves once and is gone. Everything that can be touched carries its `data-place`.

export const placeOf = (stage: HTMLElement, place: Place): HTMLElement | null => stage.querySelector<HTMLElement>(`[data-place="${place}"]`);

/** Its middle, from the corner of the stage. */
function middle(stage: HTMLElement, of: Element): { x: number; y: number } {
  const [box, from] = [of.getBoundingClientRect(), stage.getBoundingClientRect()];
  return { x: box.left - from.left + box.width / 2, y: box.top - from.top + box.height / 2 };
}

/** A copy of the note in the tray goes from one place to another. */
function fly(stage: HTMLElement, { note, from, to, wait }: Extract<Effect, { type: 'fly' }>): void {
  const [start, end, paper, air] = [placeOf(stage, from), placeOf(stage, to), placeOf(stage, `pile-${note}`)?.querySelector('svg'), stage.querySelector('.sz-bus__air')];
  if (!start || !end || !paper || !air) return;
  const [a, b] = [middle(stage, start), middle(stage, end)];
  const copy = paper.cloneNode(true) as SVGElement;
  air.append(copy);
  const at = (x: number, y: number, more: string): string => `translate(${x}px, ${y}px) translate(-50%, -50%) ${more}`;
  const flight = copy.animate(
    [
      { transform: at(a.x, a.y, 'rotate(-6deg)') },
      { transform: at((a.x + b.x) / 2, Math.min(a.y, b.y) - 26, 'rotate(8deg) scale(1.08)'), offset: 0.5 },
      { transform: at(b.x, b.y, 'scale(.7)'), opacity: 0.5 },
    ],
    { duration: 330, delay: wait * 1_000, easing: 'cubic-bezier(.3, .1, .3, 1)', fill: 'backwards' },
  );
  flight.onfinish = () => copy.remove();
}

/** The animal printed on a note jumps out of it. */
function hop(stage: HTMLElement, note: Note): void {
  const side = Math.random() < 0.5 ? -1 : 1;
  placeOf(stage, `pile-${note}`)?.querySelector('.sz-bus__hop')?.animate(
    [
      { transform: 'scale(.6)', opacity: 1 },
      { transform: `translate(${side * 14}px, -46px) rotate(${side * 14}deg) scale(1.25)`, offset: 0.45, easing: 'ease-in', opacity: 1 },
      { transform: `translate(${side * 26}px, 8px) rotate(${side * -8}deg) scale(.7)`, opacity: 0 },
    ],
    { duration: 560, easing: 'ease-out' },
  );
}

const HITS: Partial<Record<string, readonly [Keyframe[], number]>> = {
  horn: [[{}, { transform: 'scale(1.35) rotate(-14deg)', offset: 0.3 }, { transform: 'scale(1.1) rotate(9deg)', offset: 0.65 }, {}], 300],
  dog: [[{}, { transform: 'rotate(360deg) scale(1.2)' }], 500],
};
const PRESSED = [[{}, { transform: 'translateY(3px) scale(.96)', offset: 0.4 }, {}], 160] as const;

const JOLT: Keyframe[] = [
  {},
  { transform: 'translateY(-20px) rotate(-.8deg)', offset: 0.12 },
  { transform: 'translateY(12px) rotate(.7deg)', offset: 0.3 },
  { transform: 'translateY(-7px)', offset: 0.48 },
  { transform: 'translateY(4px)', offset: 0.68 },
  {},
];
const SHAKE: Keyframe[] = [0, -7, 7, -7, 7, 0].map((x) => ({ transform: `translateX(${x}px)` }));

/** One effect that is not a sound. Who asked for less motion only feels it. */
export function move(stage: HTMLElement, effect: Exclude<Effect, { type: 'sound' }>): void {
  if (effect.type === 'buzz') {
    navigator.vibrate?.(effect.pattern);
    return;
  }
  if (prefersStill()) return;
  const [cabin, lap] = ['.sz-bus__cabin', '.sz-bus__lap'].map((part) => stage.querySelector(part));
  if (effect.type === 'fly') fly(stage, effect);
  else if (effect.type === 'hop') hop(stage, effect.note);
  else if (effect.type === 'shake') cabin?.animate(SHAKE, 400);
  else if (effect.type === 'jolt') for (const part of [cabin, lap]) part?.animate(JOLT, 600);
  else {
    const [frames, long] = HITS[effect.place] ?? PRESSED;
    placeOf(stage, effect.place)?.querySelector('svg')?.animate([...frames], { duration: long, easing: 'ease-in-out' });
  }
}
