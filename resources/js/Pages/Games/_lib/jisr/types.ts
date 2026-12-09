export type Difficulty = 'easy' | 'medium' | 'hard';

export type Classification = 'optimal' | 'alternative' | 'unrelated';

export type EdgeType = 'land' | 'bridge' | 'sea_short' | 'sea_virtual';

export type Continent = 'ME' | 'EU' | 'AS' | 'AF' | 'NA' | 'SA' | 'OC';

export type MapMode = '2d' | '3d';

export interface JisrEntity {
  id: string;
  idx: number;
  nameAr: string;
  nameEn: string;
  aliasesAr: string[];
  aliasesEn: string[];
  continent: Continent;
  isTerritory: boolean;
  sovereignAr?: string;
  isMicrostate: boolean;
  anchor: [number, number];
  bbox: [number, number, number, number];
}

export interface JisrEdge {
  from: string;
  to: string;
  type: EdgeType;
  distanceKm: number;
}

export interface JisrTargetMeta {
  optimalSov: number;
  optimalAll: number;
  seaSteps: number;
  tolerance: number;
  difficultyScore: number;
  tiers: Difficulty[];
  hardWeight: number;
  /** Compact precomputed classification string indexed by entity.idx ('g' | 'y' | 'r'). */
  cls: string;
}

export interface JisrGraphData {
  version: number;
  worldUrl: string;
  startId: string;
  entities: JisrEntity[];
  edges: JisrEdge[];
  targets: Record<string, JisrTargetMeta>;
}

export interface GuessRecord {
  id: string;
  classification: Classification;
  viaHint: boolean;
  penalty: number;
  step: number;
}

export interface RouteTour {
  path: readonly string[];
  stepIndex: number;
  mode: 'win' | 'surrender';
  active: boolean;
}

export interface RoundState {
  id: string;
  difficulty: Difficulty;
  targetId: string;
  guesses: GuessRecord[];
  hintsUsed: number;
  baseScore: number;
  score: number;
  won: boolean;
  gaveUp: boolean;
  perfectBridge: boolean;
  winningPath: string[] | null;
  revealedPath: string[] | null;
  startedAt: number;
  finishedAt: number | null;
}

export interface CompletedRoundSummary {
  id: string;
  difficulty: Difficulty;
  targetId: string;
  score: number;
  guessesCount: number;
  optimalSteps: number;
  hintsUsed: number;
  perfectBridge: boolean;
  finishedAt: number;
}

export interface JisrStats {
  v: 1;
  updatedAt: number;
  totalPoints: number;
  roundsCompleted: number;
  perfectBridges: number;
  bestScoreByDifficulty: Record<Difficulty, number>;
  completedByDifficulty: Record<Difficulty, number>;
  reachedTargets: string[];
  recentTargets: Record<Difficulty, string[]>;
  recentHistory: CompletedRoundSummary[];
}

export interface JisrPrefs {
  v: 1;
  updatedAt: number;
  mapMode: MapMode;
  difficulty: Difficulty;
  colorBlindMode: boolean;
}
