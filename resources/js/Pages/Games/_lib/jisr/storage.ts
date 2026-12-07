import { ENTITY_BY_ID, TARGETS } from './graph';
import type {
  CompletedRoundSummary,
  Difficulty,
  JisrPrefs,
  JisrStats,
  RoundState,
} from './types';

// Namespaced under `sz-games-jisr-*` (strictly separate from `sz-muslim-*`
// account settings sync). Versioned JSON schemas (`v: 1`, `updatedAt`) allow
// future account synchronization without refactoring game logic.
export const JISR_ROUND_KEY = 'sz-games-jisr-round';
export const JISR_STATS_KEY = 'sz-games-jisr-stats';
export const JISR_PREFS_KEY = 'sz-games-jisr-prefs';
export const JISR_VIEW_KEY = 'sz-games-jisr-view';

export type JisrView = 'lobby' | 'play';

const MAX_RECENT_HISTORY = 30;
const MAX_RECENT_TARGETS = 30;

// Session-authoritative fallbacks populated only when browser storage is
// unavailable or rejects a write (e.g. private mode or full quota). Cleared as
// soon as a subsequent write persists cleanly so storage remains authoritative.
let inMemoryStats: JisrStats | null = null;
let inMemoryPrefs: JisrPrefs | null = null;
let inMemoryRound: RoundState | null = null;
let inMemoryView: JisrView | null = null;

export function resetSessionStorageCache(): void {
  inMemoryStats = null;
  inMemoryPrefs = null;
  inMemoryRound = null;
  inMemoryView = null;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createEmptyStats(): JisrStats {
  return {
    v: 1,
    updatedAt: 0,
    totalPoints: 0,
    roundsCompleted: 0,
    perfectBridges: 0,
    bestScoreByDifficulty: { easy: 0, medium: 0, hard: 0 },
    completedByDifficulty: { easy: 0, medium: 0, hard: 0 },
    reachedTargets: [],
    recentTargets: { easy: [], medium: [], hard: [] },
    recentHistory: [],
  };
}

export function createDefaultPrefs(): JisrPrefs {
  return {
    v: 1,
    updatedAt: 0,
    mapMode: '2d',
    difficulty: 'easy',
    colorBlindMode: false,
  };
}

function safeGetItem(key: string): string | null {
  try {
    return getStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function isDifficulty(val: unknown): val is Difficulty {
  return val === 'easy' || val === 'medium' || val === 'hard';
}

function isFiniteNonNeg(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function parseCompletedRoundSummary(entry: unknown): CompletedRoundSummary | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const item = entry as Record<string, unknown>;
  if (typeof item.id !== 'string' || item.id.length === 0) return null;
  if (!isDifficulty(item.difficulty)) return null;
  if (typeof item.targetId !== 'string' || !ENTITY_BY_ID.has(item.targetId)) return null;
  if (
    !isFiniteNonNeg(item.score) ||
    !isFiniteNonNeg(item.guessesCount) ||
    !isFiniteNonNeg(item.optimalSteps) ||
    !isFiniteNonNeg(item.hintsUsed) ||
    !isFiniteNonNeg(item.finishedAt)
  ) {
    return null;
  }
  return {
    id: item.id,
    difficulty: item.difficulty,
    targetId: item.targetId,
    score: item.score,
    guessesCount: item.guessesCount,
    optimalSteps: item.optimalSteps,
    hintsUsed: item.hintsUsed,
    perfectBridge: Boolean(item.perfectBridge),
    finishedAt: item.finishedAt,
  };
}

export function readStats(): JisrStats {
  if (inMemoryStats !== null) return inMemoryStats;
  const raw = safeGetItem(JISR_STATS_KEY);
  if (!raw) return createEmptyStats();
  try {
    const parsedRaw: unknown = JSON.parse(raw);
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return createEmptyStats();
    }
    const parsed = parsedRaw as Partial<JisrStats>;
    const empty = createEmptyStats();
    return {
      v: 1,
      updatedAt: Number(parsed.updatedAt) || 0,
      totalPoints: Math.max(0, Number(parsed.totalPoints) || 0),
      roundsCompleted: Math.max(0, Number(parsed.roundsCompleted) || 0),
      perfectBridges: Math.max(0, Number(parsed.perfectBridges) || 0),
      bestScoreByDifficulty: {
        easy: Math.max(0, Number(parsed.bestScoreByDifficulty?.easy) || 0),
        medium: Math.max(0, Number(parsed.bestScoreByDifficulty?.medium) || 0),
        hard: Math.max(0, Number(parsed.bestScoreByDifficulty?.hard) || 0),
      },
      completedByDifficulty: {
        easy: Math.max(0, Number(parsed.completedByDifficulty?.easy) || 0),
        medium: Math.max(0, Number(parsed.completedByDifficulty?.medium) || 0),
        hard: Math.max(0, Number(parsed.completedByDifficulty?.hard) || 0),
      },
      reachedTargets: Array.isArray(parsed.reachedTargets)
        ? parsed.reachedTargets.filter((id): id is string => typeof id === 'string' && Boolean(TARGETS[id]))
        : empty.reachedTargets,
      recentTargets: {
        easy: Array.isArray(parsed.recentTargets?.easy)
          ? parsed.recentTargets.easy.filter((id): id is string => typeof id === 'string')
          : [],
        medium: Array.isArray(parsed.recentTargets?.medium)
          ? parsed.recentTargets.medium.filter((id): id is string => typeof id === 'string')
          : [],
        hard: Array.isArray(parsed.recentTargets?.hard)
          ? parsed.recentTargets.hard.filter((id): id is string => typeof id === 'string')
          : [],
      },
      recentHistory: Array.isArray(parsed.recentHistory)
        ? parsed.recentHistory
            .map(parseCompletedRoundSummary)
            .filter((item): item is CompletedRoundSummary => item !== null)
            .slice(0, MAX_RECENT_HISTORY)
        : [],
    };
  } catch {
    return createEmptyStats();
  }
}

export function writeStats(stats: JisrStats): void {
  const storage = getStorage();
  if (!storage) {
    inMemoryStats = stats;
    return;
  }
  try {
    storage.setItem(JISR_STATS_KEY, JSON.stringify(stats));
    inMemoryStats = null;
  } catch {
    // Private browsing or full quota: retain session-authoritative copy in memory
    inMemoryStats = stats;
  }
}

/**
 * A win at zero points still counts and unlocks its target.
 */
export function recordCompletedRound(round: RoundState): JisrStats {
  const current = readStats();
  if (!round.won || round.gaveUp) return current;
  // Idempotent guard: never double-count the same round ID
  if (current.recentHistory.some((item) => item.id === round.id)) {
    return current;
  }

  const diff = round.difficulty;
  const targetMeta = TARGETS[round.targetId];
  const optimalSteps = targetMeta ? targetMeta.optimalAll - 1 : round.guesses.length;
  const now = round.finishedAt ?? Date.now();

  const reachedSet = new Set(current.reachedTargets);
  reachedSet.add(round.targetId);

  const prevRecentForDiff = current.recentTargets[diff].filter((id) => id !== round.targetId);
  const nextRecentForDiff = [round.targetId, ...prevRecentForDiff].slice(0, MAX_RECENT_TARGETS);

  const summary: CompletedRoundSummary = {
    id: round.id,
    difficulty: diff,
    targetId: round.targetId,
    score: round.score,
    guessesCount: round.guesses.length,
    optimalSteps,
    hintsUsed: round.hintsUsed,
    perfectBridge: round.perfectBridge,
    finishedAt: now,
  };

  const next: JisrStats = {
    v: 1,
    updatedAt: now,
    totalPoints: current.totalPoints + (round.score > 0 ? round.score : 0),
    roundsCompleted: current.roundsCompleted + 1,
    perfectBridges: current.perfectBridges + (round.perfectBridge ? 1 : 0),
    bestScoreByDifficulty: {
      ...current.bestScoreByDifficulty,
      [diff]: Math.max(current.bestScoreByDifficulty[diff], round.score),
    },
    completedByDifficulty: {
      ...current.completedByDifficulty,
      [diff]: current.completedByDifficulty[diff] + 1,
    },
    reachedTargets: Array.from(reachedSet),
    recentTargets: {
      ...current.recentTargets,
      [diff]: nextRecentForDiff,
    },
    recentHistory: [summary, ...current.recentHistory].slice(0, MAX_RECENT_HISTORY),
  };

  writeStats(next);
  return next;
}

/** Remember a started target even if skipped later, to keep target diversity high. */
export function rememberTargetSeen(difficulty: Difficulty, targetId: string): JisrStats {
  const current = readStats();
  const prev = current.recentTargets[difficulty].filter((id) => id !== targetId);
  const next: JisrStats = {
    ...current,
    updatedAt: Date.now(),
    recentTargets: {
      ...current.recentTargets,
      [difficulty]: [targetId, ...prev].slice(0, MAX_RECENT_TARGETS),
    },
  };
  writeStats(next);
  return next;
}

export function readPrefs(): JisrPrefs {
  if (inMemoryPrefs !== null) return inMemoryPrefs;
  const raw = safeGetItem(JISR_PREFS_KEY);
  if (!raw) return createDefaultPrefs();
  try {
    const parsedRaw: unknown = JSON.parse(raw);
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return createDefaultPrefs();
    }
    const parsed = parsedRaw as Partial<JisrPrefs>;
    return {
      v: 1,
      updatedAt: Number(parsed.updatedAt) || 0,
      mapMode: parsed.mapMode === '3d' ? '3d' : '2d',
      difficulty: isDifficulty(parsed.difficulty) ? parsed.difficulty : 'easy',
      colorBlindMode: Boolean(parsed.colorBlindMode),
    };
  } catch {
    return createDefaultPrefs();
  }
}

export function writePrefs(patch: Partial<Omit<JisrPrefs, 'v' | 'updatedAt'>>): JisrPrefs {
  const next: JisrPrefs = {
    ...readPrefs(),
    ...patch,
    v: 1,
    updatedAt: Date.now(),
  };
  const storage = getStorage();
  if (!storage) {
    inMemoryPrefs = next;
    return next;
  }
  try {
    storage.setItem(JISR_PREFS_KEY, JSON.stringify(next));
    inMemoryPrefs = null;
  } catch {
    // Private browsing or full quota: retain session-authoritative preference
    inMemoryPrefs = next;
  }
  return next;
}

export function readSavedRound(): RoundState | null {
  if (inMemoryRound !== null) return inMemoryRound;
  const raw = safeGetItem(JISR_ROUND_KEY);
  if (!raw) return null;
  try {
    const parsedRaw: unknown = JSON.parse(raw);
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) return null;
    const parsed = parsedRaw as { v?: number; round?: Partial<RoundState> };
    const r = parsed?.round;
    if (!r || typeof r.id !== 'string' || !isDifficulty(r.difficulty)) return null;
    if (typeof r.targetId !== 'string' || !TARGETS[r.targetId]) return null;
    if (!Array.isArray(r.guesses)) return null;
    const validGuesses = r.guesses.filter(
      (g) =>
        g &&
        typeof g.id === 'string' &&
        ENTITY_BY_ID.has(g.id) &&
        (g.classification === 'optimal' ||
          g.classification === 'alternative' ||
          g.classification === 'unrelated'),
    );
    const won = Boolean(r.won);
    const gaveUp = Boolean(r.gaveUp);
    // If completion stats persisted while the terminal round snapshot write failed,
    // never resume the stale in-progress snapshot on reload.
    if (!won && !gaveUp && readStats().recentHistory.some((item) => item.id === r.id)) {
      try {
        getStorage()?.removeItem(JISR_ROUND_KEY);
      } catch {
        // Best-effort cleanup of stale active snapshot
      }
      return null;
    }
    return {
      id: r.id,
      difficulty: r.difficulty,
      targetId: r.targetId,
      guesses: validGuesses,
      hintsUsed: Math.max(0, Number(r.hintsUsed) || 0),
      baseScore: Math.max(0, Number(r.baseScore) || 100),
      score: Math.max(0, Number(r.score) || 0),
      won,
      gaveUp,
      perfectBridge: Boolean(r.perfectBridge),
      winningPath: Array.isArray(r.winningPath) ? r.winningPath : null,
      revealedPath: Array.isArray(r.revealedPath) ? r.revealedPath : null,
      startedAt: Number(r.startedAt) || Date.now(),
      finishedAt: typeof r.finishedAt === 'number' ? r.finishedAt : null,
    };
  } catch {
    return null;
  }
}

export function writeSavedRound(round: RoundState): void {
  const storage = getStorage();
  if (!storage) {
    inMemoryRound = round;
    return;
  }
  try {
    storage.setItem(JISR_ROUND_KEY, JSON.stringify({ v: 1, round }));
    inMemoryRound = null;
  } catch {
    // Private browsing or full quota: retain in-memory round for this session
    inMemoryRound = round;
  }
}

export function readActiveView(): JisrView {
  if (inMemoryView !== null) return inMemoryView;
  const raw = safeGetItem(JISR_VIEW_KEY);
  return raw === 'play' ? 'play' : 'lobby';
}

export function writeActiveView(view: JisrView): void {
  const storage = getStorage();
  if (!storage) {
    inMemoryView = view;
    return;
  }
  try {
    storage.setItem(JISR_VIEW_KEY, view);
    inMemoryView = null;
  } catch {
    // Private browsing or full quota: retain in-memory view only
    inMemoryView = view;
  }
}
