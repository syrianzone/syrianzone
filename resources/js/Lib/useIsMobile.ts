import { useSyncExternalStore } from 'react';
import { useClientHints } from '@/Lib/clientHints';

/**
 * Tailwind's width breakpoints in px: the value is the breakpoint's min-width,
 * i.e. the number `md:` and `max-md:` are generated from.
 */
export const BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
} as const;

export type Breakpoint = keyof typeof BREAKPOINTS;

/** The same question outside a component: the media query as the browser reads it. */
export function matchesMaxWidth(breakpoint: Breakpoint = 'md'): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(`(max-width: ${BREAKPOINTS[breakpoint] - 1}px)`).matches;
}

function subscribeTo(breakpoint: Breakpoint) {
  return (onChange: () => void) => {
    const mq = window.matchMedia(`(max-width: ${BREAKPOINTS[breakpoint] - 1}px)`);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  };
}

const SUBSCRIBERS = Object.fromEntries(
  (Object.keys(BREAKPOINTS) as Breakpoint[]).map((bp) => [bp, subscribeTo(bp)]),
) as Record<Breakpoint, (onChange: () => void) => () => void>;

/**
 * True while the viewport is narrower than `breakpoint` — Tailwind's
 * `max-<bp>` — for picking the mobile container (a bottom sheet instead of a
 * centred dialog) or the layout a narrow screen cannot fit. One hook, so a
 * viewport change is one edit rather than a threshold per surface.
 *
 * The server has no viewport, so the server and the hydrating render use its
 * best guess: narrow on a phone (the user agent, Lib/clientHints.tsx), wide
 * otherwise. The hydrated markup matches what SSR sent, a phone does not flip
 * from the desktop layout to its own, and React re-renders with the real answer
 * immediately after hydration when the guess was wrong (a phone in landscape
 * past `sm`, a narrow desktop window). A later client-only mount reads it at once.
 */
export function useIsMobile(breakpoint: Breakpoint = 'md'): boolean {
  const mobileHint = useClientHints().mobile;
  return useSyncExternalStore(
    SUBSCRIBERS[breakpoint],
    () => matchesMaxWidth(breakpoint),
    () => mobileHint,
  );
}
