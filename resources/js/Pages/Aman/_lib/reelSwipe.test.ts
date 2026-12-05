import { describe, expect, it } from 'vitest';
import {
  resolveVerticalSwipeNavigation,
  shouldIgnoreWheelForInnerScroll,
} from './reelSwipe';

describe('resolveVerticalSwipeNavigation', () => {
  it('navigates up/down when there is no scrollable inner content', () => {
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 4,
        deltaY: -80,
        isRevealed: false,
        startScroll: null,
        endScroll: null,
        scrolledDuringGesture: false,
      }),
    ).toBe('next');

    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 4,
        deltaY: 80,
        isRevealed: true,
        startScroll: null,
        endScroll: null,
        scrolledDuringGesture: false,
      }),
    ).toBe('prev');
  });

  it('ignores short or mostly-horizontal swipes', () => {
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: -40,
        isRevealed: false,
        startScroll: null,
        endScroll: null,
        scrolledDuringGesture: false,
      }),
    ).toBeNull();

    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 120,
        deltaY: -80,
        isRevealed: false,
        startScroll: null,
        endScroll: null,
        scrolledDuringGesture: false,
      }),
    ).toBeNull();
  });

  it('ignores swipes that scroll inner content to read explanations or share buttons', () => {
    // Swiping up from top of an overflowing revealed card scrolls down — must not navigate.
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: -120,
        isRevealed: true,
        startScroll: { scrollTop: 0, scrollHeight: 800, clientHeight: 560 },
        endScroll: { scrollTop: 120, scrollHeight: 800, clientHeight: 560 },
        scrolledDuringGesture: true,
      }),
    ).toBeNull();

    // Swiping down from middle/bottom of an overflowing card scrolls back up — must not navigate.
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: 110,
        isRevealed: true,
        startScroll: { scrollTop: 240, scrollHeight: 800, clientHeight: 560 },
        endScroll: { scrollTop: 130, scrollHeight: 800, clientHeight: 560 },
        scrolledDuringGesture: true,
      }),
    ).toBeNull();

    // Extra upward flick at the bottom of an overflowing revealed card still stays on the card.
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: -90,
        isRevealed: true,
        startScroll: { scrollTop: 240, scrollHeight: 800, clientHeight: 560 },
        endScroll: { scrollTop: 240, scrollHeight: 800, clientHeight: 560 },
        scrolledDuringGesture: false,
      }),
    ).toBeNull();
  });

  it('ignores inner scrolling on unrevealed large-text cards until at the scroll edge', () => {
    // Scrolling down to reach choice buttons must not skip the card.
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: -100,
        isRevealed: false,
        startScroll: { scrollTop: 0, scrollHeight: 720, clientHeight: 560 },
        endScroll: { scrollTop: 0, scrollHeight: 720, clientHeight: 560 },
        scrolledDuringGesture: false,
      }),
    ).toBeNull();

    // Once already at the bottom edge of an unrevealed card, a fresh swipe up navigates.
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: -90,
        isRevealed: false,
        startScroll: { scrollTop: 160, scrollHeight: 720, clientHeight: 560 },
        endScroll: { scrollTop: 160, scrollHeight: 720, clientHeight: 560 },
        scrolledDuringGesture: false,
      }),
    ).toBe('next');

    // Pulling down from the top edge (even with iOS negative rubber-band overscroll) goes to prev.
    expect(
      resolveVerticalSwipeNavigation({
        deltaX: 0,
        deltaY: 95,
        isRevealed: true,
        startScroll: { scrollTop: 0, scrollHeight: 800, clientHeight: 560 },
        endScroll: { scrollTop: -18, scrollHeight: 800, clientHeight: 560 },
        scrolledDuringGesture: false,
      }),
    ).toBe('prev');
  });
});

describe('shouldIgnoreWheelForInnerScroll', () => {
  it('blocks wheel navigation while the inner container can still scroll in that direction', () => {
    expect(
      shouldIgnoreWheelForInnerScroll(60, {
        scrollTop: 0,
        scrollHeight: 700,
        clientHeight: 500,
      }),
    ).toBe(true);

    expect(
      shouldIgnoreWheelForInnerScroll(-60, {
        scrollTop: 100,
        scrollHeight: 700,
        clientHeight: 500,
      }),
    ).toBe(true);

    expect(
      shouldIgnoreWheelForInnerScroll(-60, {
        scrollTop: 0,
        scrollHeight: 700,
        clientHeight: 500,
      }),
    ).toBe(false);

    expect(shouldIgnoreWheelForInnerScroll(60, null)).toBe(false);
  });
});
