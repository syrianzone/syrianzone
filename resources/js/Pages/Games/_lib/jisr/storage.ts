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

function isDifficulty(val: unknown): val is Difficulty {
  return val === 'easy' || val === 'medium' || val === 'hard';
}

export function readStats(): JisrStats {
  const raw = getStorage()?.getItem(JISR_STATS_KEY);
  if (!raw) return createEmptyStats();
  try {
    const parsed = JSON.parse(raw) as Partial<JisrStats>;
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
        ? parsed.recentHistory.slice(0, MAX_RECENT_HISTORY)
        : [],
    };
  } catch {
    return createEmptyStats();
  }
}

export function writeStats(stats: JisrStats): void {
  try {
    getStorage()?.setItem(JISR_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Private browsing or full quota: session keeps running in memory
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
  const optimalSteps = targetMeta ? targetMeta.optimalSov - 1 : round.guesses.length;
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
  const raw = getStorage()?.getItem(JISR_PREFS_KEY);
  if (!raw) return createDefaultPrefs();
  try {
    const parsed = JSON.parse(raw) as Partial<JisrPrefs>;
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
  try {
    getStorage()?.setItem(JISR_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Private mode: keep in-memory preference
  }
  return next;
}

export function readSavedRound(): RoundState | null {
  const raw = getStorage()?.getItem(JISR_ROUND_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { v?: number; round?: Partial<RoundState> };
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
    return {
      id: r.id,
      difficulty: r.difficulty,
      targetId: r.targetId,
      guesses: validGuesses,
      hintsUsed: Math.max(0, Number(r.hintsUsed) || 0),
      baseScore: Math.max(0, Number(r.baseScore) || 100),
      score: Math.max(0, Number(r.score) || 0),
      won: Boolean(r.won),
      gaveUp: Boolean(r.gaveUp),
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
  try {
    getStorage()?.setItem(JISR_ROUND_KEY, JSON.stringify({ v: 1, round }));
  } catch {
    // Private mode: session continues without persistence
  }
}

export function readActiveView(): JisrView {
  const raw = getStorage()?.getItem(JISR_VIEW_KEY);
  return raw === 'play' ? 'play' : 'lobby';
}

export function writeActiveView(view: JisrView): void {
  try {
    getStorage()?.setItem(JISR_VIEW_KEY, view);
  } catch {
    // Private mode: keep in-memory view only
  }
}
