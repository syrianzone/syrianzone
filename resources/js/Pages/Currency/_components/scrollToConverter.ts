/**
 * Brings the converter into view after a table row fills it in, so the new
 * result is seen and not just announced. It is centred because on a small phone
 * the result, low in the card, would stay under the screen. Focus stays on the
 * button: moving it to the field would open the keyboard on phones.
 */
export function scrollToConverter(element: Element | null): void {
    if (!element) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
}
