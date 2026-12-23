import type { NightsSelection } from './nightsComparison';

/** The three tabs. Recurring light is a study inside the lights tab, not a tab of its own. */
export const NIGHTS_MODES = ['sky', 'light', 'change'] as const;
export type NightsMode = typeof NIGHTS_MODES[number];

export function nightsModeOf(view: NightsSelection['view']): Exclude<NightsMode, 'sky'> {
  return view === 'change' || view === 'swipe' ? 'change' : 'light';
}
