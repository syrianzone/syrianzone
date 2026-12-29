import type { MouseEvent } from 'react';
import { prefersStill } from '../../_lib/cardFlight';
import type { WorldSlug } from './scenes';

/** The page of each game, which is most of what opening it downloads. */
const PAGES: Record<WorldSlug, () => Promise<unknown>> = {
  tarneeb: () => import('../../Tarneeb/Index'),
  trix: () => import('../../Trix/Index'),
  barsis: () => import('../../Barsis/Index'),
  tawla: () => import('../../Tawla/Index'),
  ludo: () => import('../../Ludo/Index'),
  microbus: () => import('../../Microbus/Index'),
  siniyeh: () => import('../../Siniyeh/Index'),
  kahraba: () => import('../../Kahraba/Index'),
  arbaa: () => import('../../Arbaa/Index'),
  chess: () => import('../../Chess/Index'),
  solitare: () => import('../../Solitare/Index'),
  2048: () => import('../../2048/Index'),
};

/** A finger's tap also reads as a hover, a moment too late: it would ask for the page twice. */
const hasMouse = (): boolean => typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;

interface OpensWorld {
  viewTransition: boolean;
  prefetch: boolean;
  onPrefetching: () => void;
  onClick: (event: MouseEvent<Element>) => void;
}

/**
 * A tile grows into the page of its game, as an app opens from its icon. The page has the same name in `world.css`.
 * Its code comes with its data, not after it: when a mouse rests on the tile, or with the tap. Never for a finger
 * that only scrolls past, since many readers pay for every megabyte.
 */
export function openWorld(slug: WorldSlug): OpensWorld {
  // A page that does not come is asked for again, and answered for, by the visit itself.
  const load = (): void => void PAGES[slug]().catch(() => undefined);
  return {
    viewTransition: !prefersStill(),
    prefetch: hasMouse(),
    onPrefetching: load,
    onClick: ({ currentTarget }) => {
      load();
      (currentTarget as HTMLElement).style.setProperty('view-transition-name', 'sz-world');
    },
  };
}
