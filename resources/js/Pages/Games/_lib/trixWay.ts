import type { TrixOptions } from './trix';

const TEAMS_KEY = 'sz-games-trix-way';
const KIND_KEY = 'sz-games-trix-kind';

/** How تركس was last played against the computer on this device; with a partner and all five contracts until then. */
export function readTrixWay(): Required<TrixOptions> {
  try {
    return { teams: window.localStorage.getItem(TEAMS_KEY) !== 'alone', complex: window.localStorage.getItem(KIND_KEY) === 'complex' };
  } catch {
    return { teams: true, complex: false };
  }
}

export function writeTrixWay({ teams, complex }: Required<TrixOptions>): void {
  try {
    window.localStorage.setItem(TEAMS_KEY, teams ? 'teams' : 'alone');
    window.localStorage.setItem(KIND_KEY, complex ? 'complex' : 'classic');
  } catch {
    // private mode: the choice lasts until the page closes
  }
}
