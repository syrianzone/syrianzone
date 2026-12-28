const KEY = 'sz-games-trix-way';

/** تركس against the computer: with a partner, alone, or null until the reader has chosen on this device. */
export function readTrixTeams(): boolean | null {
  try {
    const way = window.localStorage.getItem(KEY);
    return way === null ? null : way === 'teams';
  } catch {
    return null;
  }
}

export function writeTrixTeams(teams: boolean): void {
  try {
    window.localStorage.setItem(KEY, teams ? 'teams' : 'alone');
  } catch {
    // private mode: the choice lasts until the page closes
  }
}
