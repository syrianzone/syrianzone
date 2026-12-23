import type { NightsSelection } from './nightsComparison';

/**
 * The three layers of the one stage: brightness, change, recurrence.
 * A `light` stage shows a single month; `change` shows two dates; `recurrence`
 * holds the calendar month fixed across years.
 */
export const NIGHTS_MODES = ['light', 'change', 'recurrence'] as const;
export type NightsMode = typeof NIGHTS_MODES[number];

export type NightsView = NightsSelection['view'];

export function nightsModeOf(view: NightsView): NightsMode {
  if (view === 'recurrence') return 'recurrence';
  if (view === 'change' || view === 'swipe') return 'change';
  return 'light';
}

/** The selection view a mode opens on. Change keeps its last comparison sub-view in the caller. */
export function nightsModeView(mode: NightsMode): NightsView {
  if (mode === 'recurrence') return 'recurrence';
  if (mode === 'change') return 'change';
  return 'single';
}
