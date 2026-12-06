import {
  ENTITY_BY_ID,
  START_ID,
  TARGETS,
  classifyEntity,
  computeConnectivity,
  getSampleOptimalPath,
  getTargetsForDifficulty,
  pickSmartHint,
} from './graph';
import type { Difficulty, GuessRecord, RoundState } from './types';

export interface DifficultyConfig {
  id: Difficulty;
  labelAr: string;
  descriptionAr: string;
  multiplier: 1 | 2 | 4;
  baseScore: number;
  perfectBonus: number;
  yellowPenalty: number;
  redPenalty: number;
  hintPenalty: number;
  hideUndiscovered: boolean;
  hideTargetOnMap: boolean;
}

/**
 * Difficulty scaling: Easy x1 (100), Medium x2 (200), Hard x4 (400).
 * Penalties and perfect-bridge bonus scale proportionally so players grasp the
 * stakes immediately without memorizing unrelated tables.
 */
export const DIFFICULTY_CONFIG: Readonly<Record<Difficulty, DifficultyConfig>> = {
  easy: {
    id: 'easy',
    labelAr: 'سهل',
    descriptionAr: 'خريطة العالم وحدودها ظاهرة، ووجهات قريبة نسبياً من سوريا.',
    multiplier: 1,
    baseScore: 100,
    perfectBonus: 25,
    yellowPenalty: 10,
    redPenalty: 25,
    hintPenalty: 30,
    hideUndiscovered: false,
    hideTargetOnMap: false,
  },
  medium: {
    id: 'medium',
    labelAr: 'متوسط',
    descriptionAr: 'خريطة العالم ظاهرة، مع وجهات متنوعة تشمل معظم أنحاء العالم.',
    multiplier: 2,
    baseScore: 200,
    perfectBonus: 50,
    yellowPenalty: 20,
    redPenalty: 50,
    hintPenalty: 60,
    hideUndiscovered: false,
    hideTargetOnMap: false,
  },
  hard: {
    id: 'hard',
    labelAr: 'صعب',
    descriptionAr: 'تختفي حدود الدول والوجهة قبل اكتشافها، مع أولوية للدول الصغيرة والجزر البعيدة.',
    multiplier: 4,
    baseScore: 400,
    perfectBonus: 100,
    yellowPenalty: 40,
    redPenalty: 100,
    hintPenalty: 120,
    hideUndiscovered: true,
    hideTargetOnMap: true,
  },
};

export const DIFFICULTY_LIST: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export function selectTarget(
  difficulty: Difficulty,
  recentTargets: readonly string[] = [],
  rng: () => number = Math.random,
): string {
  const all = getTargetsForDifficulty(difficulty);
  if (all.length === 0) {
    throw new Error(`No targets configured for difficulty: ${difficulty}`);
  }

  // Keep a sliding anti-repeat window sized to at most 60% of the pool (max 24)
  const windowSize = Math.min(24, Math.floor(all.length * 0.6));
  const recentSet = new Set(recentTargets.slice(0, windowSize));
  const candidates = all.filter((id) => !recentSet.has(id));
  const pool = candidates.length > 0 ? candidates : all;

  // Slightly discourage repeating the exact same continent back-to-back
  const lastTwoContinents = new Set(
    recentTargets
      .slice(0, 2)
      .map((id) => ENTITY_BY_ID.get(id)?.continent)
      .filter(Boolean),
  );

  const weights = pool.map((id) => {
    const meta = TARGETS[id];
    const ent = ENTITY_BY_ID.get(id);
    let w = difficulty === 'hard' ? meta.hardWeight : 1.0;
    if (ent && lastTwoContinents.has(ent.continent)) {
      w *= 0.45;
    }
    return Math.max(0.05, w);
  });

  const total = weights.reduce((acc, w) => acc + w, 0);
  let r = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function createRound(
  difficulty: Difficulty,
  targetId?: string,
  recentTargets: readonly string[] = [],
  rng: () => number = Math.random,
): RoundState {
  const chosenTarget =
    targetId && TARGETS[targetId]
      ? targetId
      : selectTarget(difficulty, recentTargets, rng);
  const cfg = DIFFICULTY_CONFIG[difficulty];
  const now = Date.now();
  return {
    id: `${now.toString(36)}-${Math.floor(rng() * 1e6).toString(36)}`,
    difficulty,
    targetId: chosenTarget,
    guesses: [],
    hintsUsed: 0,
    baseScore: cfg.baseScore,
    score: cfg.baseScore,
    won: false,
    gaveUp: false,
    perfectBridge: false,
    winningPath: null,
    revealedPath: null,
    startedAt: now,
    finishedAt: null,
  };
}

export function isHintAvailable(round: RoundState): boolean {
  return !round.won && !round.gaveUp;
}

/**
 * End the round by surrendering: awards 0 points, does not count as a win, and
 * reveals an optimal path from Syria to the target.
 */
export function applyGiveUp(round: RoundState): RoundState {
  if (round.won || round.gaveUp) return round;
  const revealedPath = getSampleOptimalPath(round.targetId);
  return {
    ...round,
    gaveUp: true,
    won: false,
    perfectBridge: false,
    score: 0,
    revealedPath,
    finishedAt: Date.now(),
  };
}

export interface GuessOutcome {
  round: RoundState;
  accepted: boolean;
  reason?: 'already_won' | 'invalid' | 'start_or_target' | 'duplicate';
  guess?: GuessRecord;
  /** Entity IDs that just transitioned from disconnected -> connected to Syria. */
  newlyConnected: string[];
  /** True when this guess merged at least one previously detached cluster into Syria's network. */
  mergedCluster: boolean;
}

export function applyGuess(
  round: RoundState,
  entityId: string,
  viaHint = false,
): GuessOutcome {
  if (round.won || round.gaveUp) {
    return { round, accepted: false, reason: 'already_won', newlyConnected: [], mergedCluster: false };
  }
  if (!ENTITY_BY_ID.has(entityId)) {
    return { round, accepted: false, reason: 'invalid', newlyConnected: [], mergedCluster: false };
  }
  if (entityId === START_ID || entityId === round.targetId) {
    return { round, accepted: false, reason: 'start_or_target', newlyConnected: [], mergedCluster: false };
  }
  if (round.guesses.some((g) => g.id === entityId)) {
    return { round, accepted: false, reason: 'duplicate', newlyConnected: [], mergedCluster: false };
  }

  const prevIds = round.guesses.map((g) => g.id);
  const prevConn = computeConnectivity(prevIds, round.targetId);

  const cfg = DIFFICULTY_CONFIG[round.difficulty];
  const classification = classifyEntity(round.targetId, entityId);

  let penalty = 0;
  if (viaHint) {
    penalty = cfg.hintPenalty;
  } else if (classification === 'alternative') {
    penalty = cfg.yellowPenalty;
  } else if (classification === 'unrelated') {
    penalty = cfg.redPenalty;
  }

  const nextScore = Math.max(0, round.score - penalty);
  const guess: GuessRecord = {
    id: entityId,
    classification,
    viaHint,
    penalty,
    step: round.guesses.length + 1,
  };
  const nextGuesses = [...round.guesses, guess];
  const nextHintsUsed = round.hintsUsed + (viaHint ? 1 : 0);

  const nextConn = computeConnectivity(
    nextGuesses.map((g) => g.id),
    round.targetId,
  );

  const newlyConnected: string[] = [];
  let mergedCluster = false;
  for (const id of nextConn.connectedToSyria) {
    if (!prevConn.connectedToSyria.has(id)) {
      newlyConnected.push(id);
      if (prevConn.disconnected.has(id)) {
        mergedCluster = true;
      }
    }
  }

  const won = nextConn.reachedTarget;
  const targetMeta = TARGETS[round.targetId];
  const minIntermediateSteps = targetMeta ? targetMeta.optimalSov - 1 : nextGuesses.length;

  // Extra guesses on parallel optimal paths disqualify the bonus too.
  const perfectBridge =
    won &&
    nextHintsUsed === 0 &&
    nextGuesses.every((g) => g.classification === 'optimal') &&
    nextGuesses.length <= minIntermediateSteps;

  const finalScore = perfectBridge ? nextScore + cfg.perfectBonus : nextScore;

  const nextRound: RoundState = {
    ...round,
    guesses: nextGuesses,
    hintsUsed: nextHintsUsed,
    score: finalScore,
    won,
    perfectBridge,
    winningPath: nextConn.winningPath,
    finishedAt: won ? Date.now() : null,
  };

  return {
    round: nextRound,
    accepted: true,
    guess,
    newlyConnected,
    mergedCluster,
  };
}

export function applyHint(round: RoundState): GuessOutcome {
  if (!isHintAvailable(round)) {
    return { round, accepted: false, reason: 'invalid', newlyConnected: [], mergedCluster: false };
  }
  const hintId = pickSmartHint(
    round.targetId,
    round.guesses.map((g) => g.id),
  );
  if (!hintId) {
    return { round, accepted: false, reason: 'invalid', newlyConnected: [], mergedCluster: false };
  }
  return applyGuess(round, hintId, true);
}
