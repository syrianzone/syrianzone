import type { NightsSelection } from './nightsComparison';

/** The four tabs. Recurring light is a study inside the lights tab, not a tab of its own. */
export const NIGHTS_MODES = ['sky', 'light', 'change', 'returned'] as const;
export type NightsMode = typeof NIGHTS_MODES[number];

export function nightsModeOf(view: NightsSelection['view']): 'light' | 'change' {
  return view === 'change' || view === 'swipe' ? 'change' : 'light';
}
