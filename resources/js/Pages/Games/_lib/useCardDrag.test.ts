import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { swallowNextClick } from './useCardDrag';

describe('the click after a drag', () => {
  let page: EventTarget;
  let clicks: number;
  const click = () => page.dispatchEvent(new Event('click', { cancelable: true }));
  const heard = (event: Event) => {
    if (!event.defaultPrevented) clicks += 1;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    page = Object.assign(new EventTarget(), { setTimeout: globalThis.setTimeout });
    vi.stubGlobal('window', page);
    clicks = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is swallowed, and only that one', () => {
    swallowNextClick();
    page.addEventListener('click', heard);
    click();
    expect(clicks).toBe(0);
    click();
    expect(clicks).toBe(1);
  });

  // A card that moved is a new element, so its release makes no click at all.
  it('does not cost the next press its click when it never came', () => {
    swallowNextClick();
    page.addEventListener('click', heard);
    page.dispatchEvent(new Event('pointerdown'));
    click();
    expect(clicks).toBe(1);
  });
});
