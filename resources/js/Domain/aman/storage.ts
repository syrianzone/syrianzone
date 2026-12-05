import { AMAN_REEL_IDS, AMAN_TRACK_MAP } from './tracks';
import type { AmanReelsProgress, AmanSavedSimulatorRun, AmanTrackId } from './types';

export const COMFORT_MODE_KEY = 'sz-aman-comfort-v1';
export const CHECKLIST_STORAGE_KEY = 'sz-aman-checklist-v1';
export const SIMULATOR_STORAGE_KEY = 'sz-aman-simulator-run-v1';
export const REELS_STORAGE_KEY = 'sz-aman-reels-v1';

const VALID_REEL_ID_SET = new Set<string>(AMAN_REEL_IDS);

export function readComfortMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(COMFORT_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeComfortMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMFORT_MODE_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore storage quota or privacy mode errors */
  }
}

export function readChecklistState(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key === 'string' && typeof value === 'boolean') {
        out[key] = value;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function writeChecklistState(state: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function saveSimulatorRun(state: AmanSavedSimulatorRun): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIMULATOR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function clearSimulatorRun(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SIMULATOR_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function readReelsProgress(): AmanReelsProgress {
  const fallback: AmanReelsProgress = { answered: {}, activeTrack: 'all' };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(REELS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AmanReelsProgress>;
    const answered: AmanReelsProgress['answered'] = {};

    if (parsed.answered && typeof parsed.answered === 'object' && !Array.isArray(parsed.answered)) {
      for (const [id, entry] of Object.entries(parsed.answered as Record<string, unknown>)) {
        if (!VALID_REEL_ID_SET.has(id) || !entry || typeof entry !== 'object') continue;
        const candidate = entry as { choiceId?: unknown; isSafe?: unknown };
        if (
          (candidate.choiceId === 'a' || candidate.choiceId === 'b') &&
          typeof candidate.isSafe === 'boolean'
        ) {
          answered[id] = {
            choiceId: candidate.choiceId,
            isSafe: candidate.isSafe,
          };
        }
      }
    }

    const activeTrack: AmanTrackId | 'all' =
      parsed.activeTrack === 'all' ||
      (typeof parsed.activeTrack === 'string' && AMAN_TRACK_MAP.has(parsed.activeTrack as AmanTrackId))
        ? (parsed.activeTrack as AmanTrackId | 'all')
        : 'all';

    return { answered, activeTrack };
  } catch {
    return fallback;
  }
}

export function saveReelsProgress(progress: AmanReelsProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REELS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* ignore */
  }
}
