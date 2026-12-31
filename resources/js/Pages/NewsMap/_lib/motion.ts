/** One curve for the whole page. A change is true at once; only its arrival is soft, and not at all for a reader who asked for less movement. */
export const SOFT = 'cubic-bezier(.22,.8,.24,1)';

export const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shows an element arriving from another look to the one it has. */
export function arrive(element: Element, from: Keyframe, duration = 300, delay = 0) {
  if (isStill() || document.hidden) return;
  element.animate([from, {}], { duration, delay, easing: SOFT, fill: 'backwards' });
}
