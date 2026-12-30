// Device-local records for the games hub. Guests and logged-in users share the
// same store: /games has no account sync, so nothing here leaves the browser.
// Keys are namespaced `sz-games-*` so the Muslim settings-sync engine (which
// only walks the `sz-muslim-*` family) never touches them.
//
// Two shapes of record live here. A run game keeps a single best number (2048's
// highest score, solitaire's shortest time); a match game keeps a win/loss
// tally (tarneeb). They are separate stores so neither has to know about the
// other, and a new game declares which shape it wants by which map it appears
// in.

const RECORD_PREFIX = 'sz-games-record-';
const MATCH_PREFIX = 'sz-games-stats-';
const SAVE_PREFIX = 'sz-games-save-';
const HEARD_KEY = 'sz-games-heard';

/** Games whose record is one best number. */
export const GAMES_RECORD_KEYS = {
  // The middle level of these two keeps the key from before there were levels.
  '2048': `${RECORD_PREFIX}2048-best`,
  '2048-easy': `${RECORD_PREFIX}2048-easy-best`,
  '2048-hard': `${RECORD_PREFIX}2048-hard-best`,
  solitare: `${RECORD_PREFIX}solitaire-best-time`,
  'solitare-easy': `${RECORD_PREFIX}solitaire-easy-best-time`,
  'solitare-hard': `${RECORD_PREFIX}solitaire-hard-best-time`,
  officials: `${RECORD_PREFIX}officials-best-percent`,
  // One for each of the bus's levels, in their order.
  'microbus-0': `${RECORD_PREFIX}microbus-0-riders`,
  'microbus-1': `${RECORD_PREFIX}microbus-1-riders`,
  'microbus-2': `${RECORD_PREFIX}microbus-2-riders`,
  'kahraba-0': `${RECORD_PREFIX}kahraba-0-jobs`,
  'kahraba-1': `${RECORD_PREFIX}kahraba-1-jobs`,
  'kahraba-2': `${RECORD_PREFIX}kahraba-2-jobs`,
  'siniyeh-shop-easy': `${RECORD_PREFIX}siniyeh-shop-easy`,
  'siniyeh-shop-medium': `${RECORD_PREFIX}siniyeh-shop-medium`,
  'siniyeh-shop-hard': `${RECORD_PREFIX}siniyeh-shop-hard`,
  'siniyeh-classic-easy': `${RECORD_PREFIX}siniyeh-classic-easy`,
  'siniyeh-classic-medium': `${RECORD_PREFIX}siniyeh-classic-medium`,
  'siniyeh-classic-hard': `${RECORD_PREFIX}siniyeh-classic-hard`,
} as const;

/** Games whose record is a win/loss tally. */
export const GAMES_MATCH_KEYS = {
  tarneeb: `${MATCH_PREFIX}tarneeb`,
  trix: `${MATCH_PREFIX}trix`,
  barsis: `${MATCH_PREFIX}barsis`,
  ludo: `${MATCH_PREFIX}ludo`,
  arbaa: `${MATCH_PREFIX}arbaa`,
  chess: `${MATCH_PREFIX}chess`,
  tawla: `${MATCH_PREFIX}tawla`,
} as const;

/** Games that keep the run in progress, so a reload or a closed tab resumes it. */
export const GAMES_SAVE_KEYS = {
  '2048': `${SAVE_PREFIX}2048`,
  '2048-easy': `${SAVE_PREFIX}2048-easy`,
  '2048-hard': `${SAVE_PREFIX}2048-hard`,
  solitare: `${SAVE_PREFIX}solitaire`,
  'solitare-easy': `${SAVE_PREFIX}solitaire-easy`,
  'solitare-hard': `${SAVE_PREFIX}solitaire-hard`,
  'solitare-today': `${SAVE_PREFIX}solitaire-today`,
  // Not a run: the choices and the album of the bus.
  microbus: `${SAVE_PREFIX}microbus`,
  tawla: `${SAVE_PREFIX}tawla`,
  kahraba: `${SAVE_PREFIX}kahraba`,
  siniyeh: `${SAVE_PREFIX}siniyeh`,
} as const;

type GameSlug = keyof typeof GAMES_RECORD_KEYS;
export type SaveSlug = keyof typeof GAMES_SAVE_KEYS;
export type MatchSlug = keyof typeof GAMES_MATCH_KEYS;
export type MatchOutcome = 'win' | 'loss' | 'draw';

/** 2048 wants the biggest score; solitaire wants the shortest time. */
export type Compare = 'higher' | 'lower';

export interface MatchStats {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  /** Wins in a row up to the last match. */
  streak: number;
}

const EMPTY_STATS: MatchStats = { played: 0, wins: 0, losses: 0, draws: 0, streak: 0 };

/** localStorage, or null where there is none (SSR, private mode that throws). */
function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function read(key: string): number {
  const value = Number(storage()?.getItem(key));
  return Number.isFinite(value) ? value : 0;
}

export function readRecord(slug: GameSlug): number {
  return read(GAMES_RECORD_KEYS[slug]);
}

/**
 * Store `value` when it beats the stored record. Returns the record to display
 * and whether this run set it, so the UI can say so. A `lower` record that
 * nothing has beaten yet reads as 0 — the caller decides what "unset" means.
 */
export function recordResult(
  slug: GameSlug,
  value: number,
  compare: Compare,
): { record: number; improved: boolean } {
  const current = read(GAMES_RECORD_KEYS[slug]);
  const unset = current === 0 && compare === 'lower';
  const improved = unset || (compare === 'higher' ? value > current : value < current);
  if (improved) {
    try {
      storage()?.setItem(GAMES_RECORD_KEYS[slug], String(value));
    } catch {
      // private mode: the run still counts for this session
    }
  }
  return { record: improved ? value : current, improved };
}

/** The win/loss tally for a match game, or an empty tally. */
export function readStats(slug: MatchSlug): MatchStats {
  const raw = storage()?.getItem(GAMES_MATCH_KEYS[slug]);
  if (!raw) return { ...EMPTY_STATS };
  try {
    const parsed = JSON.parse(raw) as Partial<MatchStats>;
    return {
      played: Number(parsed.played) || 0,
      wins: Number(parsed.wins) || 0,
      losses: Number(parsed.losses) || 0,
      draws: Number(parsed.draws) || 0,
      streak: Number(parsed.streak) || 0,
    };
  } catch {
    return { ...EMPTY_STATS };
  }
}

/** Matches won on this device, in every game that keeps a tally. */
export function totalWins(): number {
  return (Object.keys(GAMES_MATCH_KEYS) as MatchSlug[]).reduce((sum, slug) => sum + readStats(slug).wins, 0);
}

export function recordMatch(slug: MatchSlug, result: MatchOutcome): MatchStats {
  const next = readStats(slug);
  next.played += 1;
  next.streak = result === 'win' ? next.streak + 1 : 0;
  if (result === 'win') next.wins += 1;
  else if (result === 'loss') next.losses += 1;
  else next.draws += 1;
  try {
    storage()?.setItem(GAMES_MATCH_KEYS[slug], JSON.stringify({ v: 1, ...next }));
  } catch {
    // private mode: the match still counts for this session
  }
  return next;
}

/**
 * The saved run of a game, parsed but not validated: the game owns its shape
 * and must check it. Null when nothing is saved or the JSON is unreadable.
 */
export function readSave(slug: SaveSlug): unknown {
  const raw = storage()?.getItem(GAMES_SAVE_KEYS[slug]);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function writeSave(slug: SaveSlug, data: unknown): void {
  try {
    storage()?.setItem(GAMES_SAVE_KEYS[slug], JSON.stringify(data));
  } catch {
    // private mode or a full quota: the run just won't survive a reload
  }
}

export function clearSave(slug: SaveSlug): void {
  try {
    storage()?.removeItem(GAMES_SAVE_KEYS[slug]);
  } catch {
    // nothing to clear
  }
}

/** When the computer players last said each line on this device. */
export function readHeard(): Record<string, number> {
  try {
    const lines: unknown = JSON.parse(storage()?.getItem(HEARD_KEY) ?? '{}');
    if (typeof lines !== 'object' || lines === null) return {};
    return Object.fromEntries(Object.entries(lines).filter((line): line is [string, number] => typeof line[1] === 'number'));
  } catch {
    return {};
  }
}

export function writeHeard(lines: Readonly<Record<string, number>>): void {
  try {
    storage()?.setItem(HEARD_KEY, JSON.stringify(lines));
  } catch {
    // private mode: a line may come back on the next visit
  }
}
