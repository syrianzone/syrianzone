export const REEL_SWIPE_THRESHOLD_PX = 55;
const SCROLL_EPSILON_PX = 2;

export interface ScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export interface VerticalSwipeEvaluation {
  deltaX: number;
  deltaY: number;
  isRevealed: boolean;
  startScroll: ScrollMetrics | null;
  endScroll: ScrollMetrics | null;
  scrolledDuringGesture: boolean;
}

export function clampScrollTop(metrics: ScrollMetrics): number {
  const maxScrollTop = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
  return Math.max(0, Math.min(maxScrollTop, metrics.scrollTop));
}

export function hasVerticalOverflow(metrics: ScrollMetrics): boolean {
  return metrics.scrollHeight > metrics.clientHeight + 1;
}

/**
 * Decides whether a vertical touch gesture should navigate between reels.
 * Returns 'next' (swipe up), 'prev' (swipe down), or null when the gesture
 * was used to scroll inner content or did not cross the swipe threshold.
 */
export function resolveVerticalSwipeNavigation(
  input: VerticalSwipeEvaluation,
): 'next' | 'prev' | null {
  const { deltaX, deltaY, isRevealed, startScroll, endScroll, scrolledDuringGesture } = input;

  if (Math.abs(deltaY) < REEL_SWIPE_THRESHOLD_PX || Math.abs(deltaY) <= Math.abs(deltaX)) {
    return null;
  }

  const direction: 'next' | 'prev' = deltaY < 0 ? 'next' : 'prev';

  if (
    startScroll &&
    endScroll &&
    (hasVerticalOverflow(startScroll) || hasVerticalOverflow(endScroll))
  ) {
    const startClamped = clampScrollTop(startScroll);
    const endClamped = clampScrollTop(endScroll);
    const maxScrollTop = Math.max(0, endScroll.scrollHeight - endScroll.clientHeight);

    if (scrolledDuringGesture || Math.abs(endClamped - startClamped) > 1) {
      return null;
    }

    // Swiping up (next) while the inner container can still scroll down is an inner scroll.
    if (direction === 'next' && startClamped < maxScrollTop - SCROLL_EPSILON_PX) {
      return null;
    }

    // Swiping down (prev) while not at the top is an inner scroll back upward.
    if (direction === 'prev' && startClamped > SCROLL_EPSILON_PX) {
      return null;
    }

    // On revealed cards that overflow, never swipe away forward on an extra upward flick
    // while reading the explanation or reaching share buttons (use the explicit Next CTA).
    if (isRevealed && direction === 'next') {
      return null;
    }
  }

  return direction;
}

/**
 * Decides whether a wheel gesture should let an overflowing card scroll
 * naturally rather than navigating to another reel.
 */
export function shouldIgnoreWheelForInnerScroll(
  deltaY: number,
  scroll: ScrollMetrics | null,
): boolean {
  if (!scroll || !hasVerticalOverflow(scroll)) return false;
  const maxScrollTop = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
  const clamped = clampScrollTop(scroll);
  if (deltaY > 0 && clamped < maxScrollTop - SCROLL_EPSILON_PX) return true;
  if (deltaY < 0 && clamped > SCROLL_EPSILON_PX) return true;
  return false;
}
